import { test } from "node:test";
import assert from "node:assert/strict";
import { legacyPostFiles, redirectPage } from "../lib/legacy.mjs";

test("only /writing/<post>/ URLs count as old post addresses", () => {
  const text = [
    "# comment",
    "https://example.github.io/profile/",
    "https://example.github.io/profile/writing/",
    "https://example.github.io/profile/writing/2026-10-vllm_cold_start_kv_cache/",
    "https://example.github.io/profile/about/",
  ].join("\n");
  assert.deepEqual([...legacyPostFiles(text)], ["2026-10-vllm_cold_start_kv_cache"]);
});

test("a redirect page: absolute canonical, path-only refresh and script", () => {
  const html = redirectPage("/profile/articles/x/", "https://example.github.io/profile/articles/x/", "X & Y");
  assert.match(html, /<link rel="canonical" href="https:\/\/example.github.io\/profile\/articles\/x\/">/);
  assert.match(html, /<meta http-equiv="refresh" content="0; url=\/profile\/articles\/x\/">/);
  assert.match(html, /location.replace\("\/profile\/articles\/x\/" \+ location.hash\)/);
  assert.match(html, /<title>Moved: X &amp; Y<\/title>/);
});
