import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { loadPosts } from "../lib/posts.mjs";

/** A throwaway repository: posts/ and assets/ with one 37×23 image. */
function makeRepo(posts) {
  const root = mkdtempSync(path.join(tmpdir(), "posts-test-"));
  mkdirSync(path.join(root, "posts"));
  mkdirSync(path.join(root, "assets"));
  copyFileSync(fileURLToPath(new URL("./fixtures/37x23.png", import.meta.url)), path.join(root, "assets", "d.png"));
  for (const [name, text] of Object.entries(posts)) writeFileSync(path.join(root, "posts", name), text);
  return root;
}

const load = (root, extra = {}) => loadPosts({ dir: path.join(root, "posts"), rootDir: root, assetUrl: "/profile/assets/", ...extra });

test("every way of writing an assets/ image path becomes the served URL, with its size", async () => {
  const root = makeRepo({
    "2026-11-a.md": `---\ntitle: A\ndate: 2026-11-01\n---\n\n![one](../assets/d.png)\n\n![two](../../assets/d.png)\n\n![three](assets/d.png)\n\n![four](https://example.com/x.png)\n`,
  });
  const [post] = await load(root);
  const imgs = [...post.html.matchAll(/<img [^>]+>/g)].map((m) => m[0]);
  for (const img of imgs.slice(0, 3)) assert.match(img, /src="\/profile\/assets\/d\.png" width="37" height="23"/);
  assert.match(imgs[3], /src="https:\/\/example\.com\/x\.png" alt/); // external images are left alone
});

test("drafts are skipped unless asked for; posts come newest first", async () => {
  const root = makeRepo({
    "old.md": "---\ntitle: Old\ndate: 2026-01-01\n---\nx",
    "new.md": "---\ntitle: New\ndate: 2026-06-01\n---\nx",
    "draft.md": "---\ntitle: Draft\ndate: 2026-07-01\ndraft: true\n---\nx",
  });
  assert.deepEqual((await load(root)).map((p) => p.title), ["New", "Old"]);
  assert.deepEqual((await load(root, { includeDrafts: true })).map((p) => p.title), ["Draft", "New", "Old"]);
});

test("front matter becomes post fields: slug from the file name, series, prs, tags, LinkedIn permalink", async () => {
  const root = makeRepo({
    "2026-11-epp.md": [
      "---",
      "title: EPP",
      "date: 2026-11-02",
      'series: "Inside the EPP"',
      "series_part: 2",
      "prs: https://github.com/llm-d/llm-d-router/pull/1, not-a-url",
      'tags: "vllm, LLM-Serving, bad_tag!"',
      "linkedin: https://www.linkedin.com/posts/x_y-share-7488609697684717568-CeRT/?utm_source=share",
      "---",
      "body text",
    ].join("\r\n"), // written on Windows
  });
  const [post] = await load(root);
  assert.equal(post.slug, "epp"); // the date prefix is not part of the address
  assert.equal(post.url, "articles/epp/");
  assert.equal(post.file, "2026-11-epp");
  assert.deepEqual(post.tags, ["vllm", "llm-serving"]); // lowercased; an invalid tag is dropped
  assert.equal(post.series, "Inside the EPP");
  assert.equal(post.seriesPart, 2);
  assert.deepEqual(post.prs, ["https://github.com/llm-d/llm-d-router/pull/1"]);
  assert.equal(post.linkedin, "https://www.linkedin.com/feed/update/urn:li:share:7488609697684717568/");
});

test("a file without a title is skipped", async () => {
  const root = makeRepo({ "a.md": "---\ntitle: A\ndate: 2026-01-01\n---\nx", "b.md": "---\ndate: 2026-01-01\n---\nno title" });
  const posts = await load(root);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].title, "A");
});

test("slug: from the front matter wins; references are the links under ## References", async () => {
  const root = makeRepo({
    "2026-10-old_name.md": [
      "---",
      "title: T",
      "date: 2026-10-01",
      "slug: vllm-kv-cache-sizing",
      "---",
      "Intro [not a reference](https://example.com/a).",
      "",
      "## References",
      "",
      "- [The paper](https://arxiv.org/abs/1) — someone",
      "- [The docs](https://docs.example.com/x) — someone else",
      "",
      "## After",
      "- [also not](https://example.com/b)",
    ].join("\n"),
  });
  const [post] = await load(root);
  assert.equal(post.url, "articles/vllm-kv-cache-sizing/");
  assert.deepEqual(post.references, [
    { title: "The paper", url: "https://arxiv.org/abs/1" },
    { title: "The docs", url: "https://docs.example.com/x" },
  ]);
});

test("kind: note marks a short post; anything else is an article", async () => {
  const root = makeRepo({
    "a.md": "---\ntitle: A\ndate: 2026-03-01\nkind: note\n---\nx",
    "b.md": "---\ntitle: B\ndate: 2026-02-01\n---\nx",
    "c.md": "---\ntitle: C\ndate: 2026-01-01\nkind: essay\n---\nx",
  });
  assert.deepEqual((await load(root)).map((p) => p.kind), ["note", "article", "article"]);
});
