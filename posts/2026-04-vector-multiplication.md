---
title: "CUDA matrix multiplication: optimizing with shared memory and tiling"
seo_title: "CUDA matrix multiplication with shared-memory tiling"
date: 2026-04-02
summary: "The difference between a slow and a fast matmul kernel isn't thread count — it's memory access pattern. How tiling turns a memory-bound problem into a compute-efficient one."
linkedin: https://www.linkedin.com/feed/update/urn:li:activity:7445287852264910848/
slug: cuda-matrix-multiplication-shared-memory-tiling
tags: "cuda, gemm, gpu-optimization, gpu-memory"
kind: note
---

Matrix multiplication seems simple, but it's one of the hardest things to optimize. The difference between a "slow" and a "fast" kernel isn't the number of threads — it's how those threads access memory. One optimization method is **tiling**.

Tiling means loading small chunks of the matrix into shared memory (on-chip) and reusing them multiple times, instead of the naive approach of reading from global memory for every single operation.

## Naive approach is inefficient

Each thread repeatedly fetches data from global memory, leading to redundant data loads and huge latency. The GPU ends up waiting for data instead of calculating.

## Tiling reduces global memory access

Divide matrices into small tiles (sub-matrices). Each thread block focuses on one tile at a time — load once, reuse many times.

## Shared memory enables data reuse

Each block collaboratively loads a tile into shared memory (on-chip). Once the data is in shared memory, it's reused dozens of times at extremely high efficiency.

## Key insight

Tiling transforms memory-bound problems into compute-efficient ones. True CUDA performance doesn't just come from parallelism — it comes from data locality and minimizing global memory traffic.

Source code: [github.com](https://github.com/vito-lin-dev/cuda_practice/blob/c02461ac138991013db307f3a4095378163bdfe0/LeetGPU/Matrix_Multiplication.cu)

![Shared-memory tiling for CUDA matrix multiplication](../../assets/matrix_multiplication.webp)

## References

- [How to Optimize a CUDA Matmul Kernel for cuBLAS-like Performance](https://siboehm.com/articles/22/CUDA-MMM) — Simon Boehm, a kernel-by-kernel worklog from naive to tiled
- [CUDA C++ Best Practices Guide: Memory Optimizations](https://docs.nvidia.com/cuda/cuda-c-best-practices-guide/index.html#memory-optimizations) — NVIDIA
