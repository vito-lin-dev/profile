import { test } from "node:test";
import assert from "node:assert/strict";
import { paginate, pagePath, pageWindow } from "../lib/paginate.mjs";

test("the first page keeps the plain address, later pages add page/<n>/", () => {
  const pages = paginate([1, 2, 3, 4, 5], 2, "articles/");
  assert.deepEqual(pages.map((p) => p.path), ["articles/", "articles/page/2/", "articles/page/3/"]);
  assert.deepEqual(pages.map((p) => p.items), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(pages.map((p) => [p.number, p.total]), [[1, 3], [2, 3], [3, 3]]);
});

test("a list that fits, or is empty, is one page", () => {
  assert.equal(paginate([1, 2], 10, "x/").length, 1);
  assert.deepEqual(paginate([], 10, "x/"), [{ number: 1, total: 1, items: [], path: "x/" }]);
  assert.equal(pagePath("articles/tags/cuda/", 3), "articles/tags/cuda/page/3/");
});

test("the pager shows the first, last and current page with its neighbours", () => {
  assert.deepEqual(pageWindow(1, 1), [1]);
  assert.deepEqual(pageWindow(1, 3), [1, 2, 3]);
  assert.deepEqual(pageWindow(1, 10), [1, 2, null, 10]);
  assert.deepEqual(pageWindow(5, 10), [1, null, 4, 5, 6, null, 10]);
  assert.deepEqual(pageWindow(10, 10), [1, null, 9, 10]);
});

test("a gap of one page shows that page, not an ellipsis", () => {
  assert.deepEqual(pageWindow(3, 10), [1, 2, 3, 4, null, 10]);
  assert.deepEqual(pageWindow(8, 10), [1, null, 7, 8, 9, 10]);
  assert.deepEqual(pageWindow(4, 7), [1, 2, 3, 4, 5, 6, 7]);
});
