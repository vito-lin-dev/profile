---
title: "Paper notes: Trading More Storage for Less Computation"
date: 2026-07-25
summary: "Notes on Mooncake's FAST '25 paper: disaggregated prefill/decode, a cluster-wide KVCache pool, and prefix hashing that skips prefill on a cache hit."
linkedin: https://www.linkedin.com/feed/update/urn:li:share:7486628452058726400/
area: serving
kind: note
slug: mooncake-kvcache-disaggregated-serving
tags: "paper-notes, llm-serving, kv-cache"
---

I recently studied Mooncake's FAST '25 paper, **"Trading More Storage for Less Computation."** The whole idea is *"trade cheap storage for expensive computation"*.

## The problem

The KVCache stored in GPU HBM is so huge and expensive. Many systems keep KVCache local in each GPU, which makes it hard to reuse across requests.

## Mooncake's solution

Mooncake's solution has three parts:

1. **Disaggregate prefill and decode.** The two stages in inference have opposite resource requirements — prefill is compute-bound, decode is memory-bound.
2. **Build a global KVCache pool** across the cluster's machines' CPU DRAM and SSD, connected by high-bandwidth RDMA NICs (which don't need the OS to move the data).
3. **Prefix-hash every KV block** by its token prefix. Once there's a cache hit, prefill is skipped entirely.

## The results

Evaluated on two SLOs — TTFT for prefill latency, TBT for decode smoothness — Mooncake shows up to **2.36×** higher cache hit rate and **48%** less prefill compute versus local caching, and **59%–498%** higher effective request capacity versus vLLM (including vLLM's own prefix-caching and chunked-prefill). In production, Mooncake lets Kimi handle **~75%** more requests under the same SLOs. They also chart how the P/D ratio influences SLOs — performance is best in the **7P9D** to **10P6D** range.

## What's next

The paper really inspired me, and it makes me want to dig into the Mooncake codebase. I might start reading the repo right now.

![trading_more_storage_for_less_computation](../../assets/trading_more_storage_for_less_computation.webp)

## References

- [Mooncake: Trading More Storage for Less Computation — A KVCache-centric Architecture for Serving LLM Chatbot](https://www.usenix.org/conference/fast25/presentation/qin) — Qin et al., USENIX FAST '25
- [Mooncake: A KVCache-centric Disaggregated Architecture for LLM Serving](https://arxiv.org/abs/2407.00079) — the arXiv version
- [kvcache-ai/Mooncake](https://github.com/kvcache-ai/Mooncake) — the code on GitHub
