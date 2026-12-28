---
title: "CUDA's execution model: threads, warps, and how the GPU schedules them"
seo_title: "CUDA's execution model: threads, warps and blocks"
date: 2026-03-25
summary: "The thread/block/grid hierarchy, why GPUs schedule warps instead of individual threads, and why launch configuration is a performance decision, not just boilerplate."
linkedin: https://www.linkedin.com/feed/update/urn:li:activity:7442587335290126337/
slug: cuda-execution-model-threads-warps-blocks
tags: "cuda, gpu-architecture"
kind: note
---

Most people think CUDA is just about parallel computation. It's not. Here's the CUDA execution model, and how the GPU orchestrates thousands of threads.

## The hierarchy defines everything

- **Thread** — the smallest unit of execution.
- **Block** — a group of threads, scheduled on an SM.
- **Grid** — a group of blocks, per kernel launch.

## GPUs don't execute threads individually

Threads are grouped into warps (32 threads); threads in a warp run together, executed on SMs using SIMT (Single Instruction, Multiple Threads).

## Indexing is where things get tricky

A thread index is only unique within a block. The global index is:

```c
idx = blockIdx.x * blockDim.x + threadIdx.x;
```

## Launch configuration is a performance decision

```c
dim3 grid_size(x, y, z);
dim3 block_size(x, y, z);
KernelName<<<grid_size, block_size>>>(...);
```

This defines how your workload maps to hardware.

## Key insight

CUDA is not just about parallelism. It's about execution structure.

![The CUDA execution model: threads, warps, blocks, and grids](../../assets/cuda_execution_model.webp)

## References

- [CUDA C++ Programming Guide](https://docs.nvidia.com/cuda/cuda-c-programming-guide/) — NVIDIA, the reference for the programming model
- [CUDA C++ Best Practices Guide: Occupancy](https://docs.nvidia.com/cuda/cuda-c-best-practices-guide/index.html#occupancy) — NVIDIA, on choosing the launch configuration
