import { test } from "node:test";
import assert from "node:assert/strict";
import { absolutizeUrls, cdata } from "../lib/feed-html.mjs";

const PAGE = "https://example.github.io/profile/writing/a-post/";

test("root-relative images become absolute", () => {
  assert.equal(
    absolutizeUrls('<img src="/profile/assets/x.webp" alt="">', PAGE),
    '<img src="https://example.github.io/profile/assets/x.webp" alt="">',
  );
});

test("fragment and relative links resolve against the post", () => {
  assert.equal(absolutizeUrls('<a href="#intro">', PAGE), `<a href="${PAGE}#intro">`);
  assert.equal(
    absolutizeUrls('<a href="../other/">', PAGE),
    '<a href="https://example.github.io/profile/writing/other/">',
  );
});

test("absolute and mailto links are unchanged", () => {
  const html = '<a href="https://github.com/x">a</a><a href="mailto:a@b.c">b</a>';
  assert.equal(absolutizeUrls(html, PAGE), html);
});

test("cdata survives a literal ]]>", () => {
  assert.equal(cdata("a]]>b"), "<![CDATA[a]]]]><![CDATA[>b]]>");
});
