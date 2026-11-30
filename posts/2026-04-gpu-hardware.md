---
title: "What GPU hardware really taught me"
date: 2026-04-13
summary: "SMs, warps, and SIMT execution — why GPU performance is about latency hiding and occupancy rather than raw thread count, and why memory, not compute, is usually the real bottleneck."
linkedin: https://www.linkedin.com/feed/update/urn:li:activity:7449426276358049792/
area: systems
kind: note
slug: gpu-architecture-sm-warp-occupancy
tags: "gpu-architecture, gpu-optimization, cuda"
---

When I started learning CUDA, I always thought more threads lead to more performance. I was completely wrong.

GPU is not only about latency — it's more about throughput. A CPU tries to finish one task faster; a GPU tries to finish millions of tasks together.

## SM — the real compute engine

Kernels run on SMs (Streaming Multiprocessors). Each SM is composed of CUDA cores, Tensor Cores, registers, and shared memory. A GPU is many SMs running in parallel.

## Warp — the real unit of execution

32 threads make one warp, executed in SIMT. The GPU does not execute threads independently — all 32 threads in the same warp run the same instruction.

Branch divergence happens when a warp splits, and execution is serialized via thread masking:

```
Example
if (condition) { ... }
else { ... }
```

## Latency hiding, more than latency reduction

A CPU reduces latency; a GPU hides it. When one warp waits on a memory access, the SM switches to another warp instantly. Performance depends on having enough active warps to hide latency — this is **occupancy**.

## Memory is the real bottleneck

The hierarchy, fastest to slowest: **register → shared memory (on-chip) → L2 cache → global memory (very slow)**. Most CUDA kernels are memory-bound.

## Modern GPUs are specialized hardware

A GPU is no longer just CUDA cores.

- **Tensor Core** — one instruction performs matrix multiply-accumulate on small tiles.
- **TMA (Tensor Memory Accelerator)** — moves data from global to shared memory asynchronously.

## The real skill: hardware-aware thinking

- Minimize divergence
- Maximize data reuse
- Coalesce memory access
- Balance resources

## Key insight

A GPU is a throughput machine, a latency-hiding system, and a memory-optimized architecture.

![GPU Hardware](../../assets/gpu_hardware.webp)

## References

- [NVIDIA Hopper Architecture In-Depth](https://developer.nvidia.com/blog/nvidia-hopper-architecture-in-depth/) — NVIDIA Technical Blog, on SMs, Tensor Cores and TMA
- [GPU Performance Background User's Guide](https://docs.nvidia.com/deeplearning/performance/dl-performance-gpu-background/index.html) — NVIDIA, on SMs, waves and memory-bound work
- [CUDA C++ Best Practices Guide: Occupancy](https://docs.nvidia.com/cuda/cuda-c-best-practices-guide/index.html#occupancy) — NVIDIA
