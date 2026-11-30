import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFrontMatter, setFrontMatter } from "../lib/front-matter.mjs";

const POST = `---
title: "vLLM's CUDA graph estimate isn't 2150% off. Tracing the log."
date: 2026-10-25
draft: true
kind: note
linkedin:
---

Body text.
`;

test("parses quoted, bare, boolean and empty values", () => {
  const { meta, body } = parseFrontMatter(POST);
  assert.equal(meta.title, "vLLM's CUDA graph estimate isn't 2150% off. Tracing the log.");
  assert.equal(meta.date, "2026-10-25");
  assert.equal(meta.draft, true);
  assert.equal(meta.kind, "note");
  assert.equal(meta.linkedin, "");
  assert.equal(body.trim(), "Body text.");
});

test("double-quoted values follow JSON string rules", () => {
  const { meta } = parseFrontMatter('---\ntitle: "say \\"hi\\""\n---\n');
  assert.equal(meta.title, 'say "hi"');
});

test("Windows line endings parse the same", () => {
  assert.deepEqual(parseFrontMatter(POST.replace(/\n/g, "\r\n")).meta, parseFrontMatter(POST).meta);
});

test("a file without front matter is all body", () => {
  assert.deepEqual(parseFrontMatter("just text"), { meta: {}, body: "just text" });
});

test("setFrontMatter replaces in place, appends new keys, removes null, keeps the body", () => {
  const out = setFrontMatter(POST, { linkedin: "https://www.linkedin.com/feed/update/urn:li:share:1/", series_part: 2, draft: null });
  const { meta, body } = parseFrontMatter(out);
  assert.equal(meta.linkedin, "https://www.linkedin.com/feed/update/urn:li:share:1/");
  assert.equal(meta.series_part, "2");
  assert.equal("draft" in meta, false);
  assert.equal(body.trim(), "Body text.");
  // The replaced key stays where it was: after kind, before the appended key.
  assert.match(out, /kind: note\nlinkedin: https:\/\/\S+\nseries_part: 2\n---/);
});

test("setFrontMatter quotes only what YAML would misread", () => {
  const out = setFrontMatter("body", { kind: "note", date: "2026-11-30", title: "Hello: world", flag: true, empty: "" });
  assert.match(out, /^kind: note$/m);
  assert.match(out, /^date: 2026-11-30$/m);
  assert.match(out, /^title: "Hello: world"$/m);
  assert.match(out, /^flag: true$/m);
  assert.match(out, /^empty: ""$/m);
});

test("a value round-trips through set and parse", () => {
  for (const title of ["Why a cold vLLM boot gets 256 MiB less KV cache", 'Quotes "inside"', "colon: and # hash", "true"]) {
    assert.equal(parseFrontMatter(setFrontMatter("", { title })).meta.title, title);
  }
});
