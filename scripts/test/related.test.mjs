import { test } from "node:test";
import assert from "node:assert/strict";
import { relatedPosts } from "../lib/related.mjs";

const post = (slug, tags, date = "2026-01-01", draft = false) => ({ slug, tags, date, draft });

test("posts sharing more tags come first, newer first on a tie", () => {
  const me = post("me", ["vllm", "kv-cache", "llm-serving"]);
  const all = [me, post("one", ["vllm"], "2026-05-01"), post("two", ["vllm", "kv-cache"]), post("newer-one", ["llm-serving"], "2026-09-01")];
  assert.deepEqual(relatedPosts(me, all).map((x) => x.slug), ["two", "newer-one"]);
});

test("with no shared tags the fill is stable and never includes the post itself or drafts", () => {
  const me = post("me", []);
  const all = [me, post("a", ["x"]), post("b", ["y"]), post("c", ["z"]), post("d", ["w"], "2026-01-01", true)];
  const first = relatedPosts(me, all).map((x) => x.slug);
  assert.equal(first.length, 2);
  assert.ok(!first.includes("me") && !first.includes("d"));
  assert.deepEqual(relatedPosts(me, all).map((x) => x.slug), first);
});
