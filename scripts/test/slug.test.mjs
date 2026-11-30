import { test } from "node:test";
import assert from "node:assert/strict";
import { keywordSlug } from "../lib/slug.mjs";

test("keywords only, lowercase, hyphenated", () => {
  assert.equal(keywordSlug("Why a cold vLLM boot gets 256 MiB less KV cache"), "cold-vllm-boot-256-mib-less-kv-cache");
  assert.equal(keywordSlug("vLLM's CUDA graph estimate isn't 2150% off."), "vllms-cuda-graph-estimate-2150-off");
});

test("at most eight words, and never empty", () => {
  assert.equal(keywordSlug("one two three four five six seven eight nine").split("-").length, 8);
  assert.equal(keywordSlug("How to do it"), "how-to-do-it");
});
