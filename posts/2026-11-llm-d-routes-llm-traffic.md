---
title: "How llm-d routes LLM traffic"
date: 2026-11-11
summary: "How llm-d's Endpoint Picker plugs into Envoy through ext-proc and picks a Pod by queue depth, KV-cache use and prefix cache; what flow control, priority and fairness add once the GPUs are full; and why the default standalone sidecar mode is the one to avoid for production traffic."
seo_description: "How llm-d's Endpoint Picker picks a Pod via Envoy ext-proc, what flow control and priority add, and why to avoid the default sidecar mode in production."
linkedin: https://www.linkedin.com/pulse/how-llm-d-routes-llm-traffic-vito-lin-qcczc
slug: llm-d-endpoint-picker-routing-flow-control
tags: "llm-d, inference-routing, llm-serving, kv-cache, kubernetes"
featured: true
updated: 2026-12-28
---

On an on-prem Kubernetes cluster, Envoy Gateway fronts every production model service: embedding, reranking, vision, speech, and LLMs on several replicas. The LLM replicas needed smarter routing, one that reuses more of the KV cache across a large GPU cluster, so I studied llm-d and deployed its Endpoint Picker (EPP) into production.

This article covers the concepts as I understand them: Envoy, the EPP, intelligent routing, flow control, priority, and the standalone vs Gateway choice.

## Envoy: the proxy that carries every request

In llm-d, the proxy is the role that accepts client requests and forwards them to model Pods. Envoy fills that role here; other Gateway API implementations, such as NGINX, can too.

llm-d doesn't build its own proxy. It plugs into Envoy through ext-proc (External Processing): Envoy pauses each request, sends it to an external gRPC service, and follows its answer. One request maps to one gRPC stream that stays open until the response ends, which matters when the EPP restarts mid-stream.

![The request path in llm-d: a client sends a request to Envoy; Envoy asks the EPP over ext-proc which Pod to use; the EPP, which scrapes metrics from the model Pods, answers with one Pod address; Envoy forwards the request to that Pod.](../assets/llm-d-request-path.svg)

The benefit is reuse: connection handling, TLS, timeouts and access logs stay with a proven proxy. llm-d adds only the LLM-specific decision.

## The EPP: it decides, it doesn't forward

The EPP (Endpoint Picker) makes llm-d's routing decisions. When Envoy asks where a request should go, the EPP answers with one Pod address, and Envoy forwards it. The EPP reads each request through ext-proc but never sends traffic to the model servers; its only direct link to them is scraping their metrics.

A request passes through four parts:

1. **Request handling** parses it into an internal structure.
2. **Flow control** decides whether it may go now or must wait.
3. **Scheduling** filters, scores and picks a Pod.
4. **The data layer** runs in the background, watching Pods and scraping each model server's metrics.

The EPP learns its Pods from an InferencePool: a Service-like selector plus a reference to the EPP.

## Intelligent routing: looking at the GPU, not the request count

Round-robin treats every request as equal. LLM requests are not: a prompt with a very long context can cost a hundred times more than a one-line question, so spreading request counts evenly does not spread load evenly.

The EPP scores each Pod on its actual state. The v1.0.0 default profile combines three scorers:

- **Queue depth (weight 2):** requests waiting.
- **KV-cache utilization (weight 2):** GPU memory left for new requests.
- **Prefix cache (weight 3):** which Pod recently served the same prompt prefix and can reuse cached work.

This matters most when replicas are uneven. If one of three replicas sits on a node shared with other workloads, round-robin still sends it a third of the traffic; the EPP sees its queue grow and sends less.

Two behaviors from the startup logs:

- **Stale metrics count as saturated.** An endpoint whose metrics are older than 200 ms is filtered out, so a healthy Pod with broken scraping gets no traffic rather than traffic based on outdated numbers.
- **The prefix index lives in EPP memory.** It is empty after every restart, and two EPP replicas would each hold only part of it.

## Flow control: deciding when, not just where

Routing decides where a request goes. Flow control decides when it may go, and in what order, which only matters once the GPUs are full.

Without flow control, a request goes straight into a vLLM Pod's queue, and the EPP can no longer move it to another Pod. With flow control, requests wait in queues inside the EPP and are dispatched only when a Pod has capacity. llm-d calls this avoiding "scheduling regret."

A saturation detector decides when the pool is full. The default uses queue depth and KV-cache use per endpoint. The docs warn that it averages endpoints equally, so in a mixed pool one small saturated replica can trigger back-pressure for all.

Two limits:

- **It trades TTFT for TPOT.** When demand exceeds capacity, someone still waits. Flow control makes them wait before the first token, so running requests keep a steady generation speed.
- **It disappears under fail-open.** If the EPP is down and Envoy fails open, requests bypass the EPP and its queues.

In v1.0.0, flow control is experimental and off by default.

## Priority and fairness: who goes first

Once requests queue at the EPP, two questions follow: which goes first, and can one caller hog the GPUs?

llm-d uses two levels of queuing: priority bands, and a queue per caller within each band.

- **Priority is strict.** The highest band is always served first, so interactive chat can sit above batch jobs.
- **Fairness works within a band.** The EPP takes turns across callers, so a noisy neighbor cannot starve the rest.
- **Ordering works within a caller.** First come, first served by default.

Callers are identified by a fairness ID header; priority comes from an InferenceObjective. Requests without them share one bucket at priority 0.

The trust boundary matters. Letting clients declare their own tenant or priority is an abuse vector, so those headers should be stripped at the edge and re-injected by a trusted gateway based on each caller's API key. With a single shared API key, the gateway cannot tell callers apart, and anyone could claim top priority. Per-caller keys come first; priorities come after.

## Standalone vs Gateway mode: where the failure lands

llm-d can bring its own proxy or use an existing gateway. Since v0.7, standalone is the default, officially positioned for testing, batch inference and RL post-training.

- **Standalone** deploys its own Envoy. By default it runs as a sidecar inside the EPP Pod; with `router.proxy.mode` set to `service`, it runs as a separate Deployment. No Gateway API needed.
- **Gateway mode** keeps the existing gateway as the proxy and runs the EPP as its own service.

The first question is what happens when the EPP goes away:

- **Standalone, sidecar mode (the default):** the proxy shares the EPP's Pod. An EPP upgrade restarts the proxy too; in-flight streams are cut, and fail-open cannot help once the Pod is gone. The llm-d operations docs say this directly.
- **Standalone service mode or gateway mode:** the proxy keeps running. If the EPP disappears, fail-open sends requests to the model servers without EPP scoring, service continues.

So the default sidecar mode is the one to avoid for production traffic. Between service mode and Gateway mode, the deciding factor is what already exists. On a cluster that already runs a gateway, standalone service mode adds a second Envoy layer behind it, with two layers of authentication, TLS and routing rules. Gateway mode reuses the gateway that is already there.

One trap: the InferencePool CRD defaults `failureMode` to `FailClose`, the opposite behavior. The llm-d chart sets `FailOpen`; a hand-written manifest would not. Set it explicitly.

Gateway mode has a price: it changes the controller every service depends on, so build it in steps. Run the EPP with no traffic first. Then make the gateway change, rehearsed on a throwaway cluster. Then add a canary route for test requests, and only then move clients over.

## References

- [Endpoint Picker (EPP)](https://llm-d.ai/docs/architecture/core/router/epp) — llm-d documentation, the request flow through request handling, flow control and scheduling
- [Request Scheduler](https://llm-d.ai/docs/architecture/core/router/epp/scheduling) — llm-d documentation, the filter, score and pick cycle
- [Flow Control](https://llm-d.ai/docs/architecture/core/router/epp/flow-control) — llm-d documentation, queuing at the EPP, priority, fairness and "scheduling regret"
- [llm-d v0.7: From Feature Introduction to Production Hardening](https://llm-d.ai/blog/llm-d-v0.7-from-feature-introduction-to-production-hardening) — llm-d blog, on standalone mode and the llm-d Router
- [InferencePool](https://gateway-api-inference-extension.sigs.k8s.io/api-types/inferencepool/) — Kubernetes Gateway API Inference Extension
- [API Reference](https://gateway-api-inference-extension.sigs.k8s.io/reference/spec/) — Kubernetes Gateway API Inference Extension, `EndpointPickerFailureMode` (`FailOpen` and `FailClose`)
- [External Processing](https://www.envoyproxy.io/docs/envoy/latest/configuration/http/http_filters/ext_proc_filter) — Envoy documentation, the ext-proc filter
