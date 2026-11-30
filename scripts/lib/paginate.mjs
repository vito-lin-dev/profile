/**
 * Splits a long list into pages, so a page never lists a hundred articles.
 *
 *   paginate(posts, 10, "articles/")
 *   → [{ number: 1, total: 2, items: [...10], path: "articles/" },
 *      { number: 2, total: 2, items: [...8],  path: "articles/page/2/" }]
 *
 * The first page keeps the plain address; later pages add page/<n>/. An
 * empty list still gives one (empty) page, so the address always exists.
 */
export function paginate(items, size, basePath) {
  const total = Math.max(1, Math.ceil(items.length / size));
  return Array.from({ length: total }, (_, i) => ({
    number: i + 1,
    total,
    items: items.slice(i * size, (i + 1) * size),
    path: pagePath(basePath, i + 1),
  }));
}

export const pagePath = (basePath, number) => (number === 1 ? basePath : `${basePath}page/${number}/`);

/**
 * Which page numbers the pager shows: the first, the last, and the current
 * page with one neighbour on each side. `null` marks a gap ("…").
 *
 *   pageWindow(5, 10) → [1, null, 4, 5, 6, null, 10]
 *   pageWindow(1, 3)  → [1, 2, 3]
 *
 * A gap that would hide a single number shows that number instead.
 */
export function pageWindow(current, total) {
  const wanted = new Set([1, total, current - 1, current, current + 1]);
  const shown = [...wanted].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const out = [];
  for (const n of shown) {
    const previous = out[out.length - 1];
    if (previous !== undefined && n - previous === 2) out.push(n - 1);
    else if (previous !== undefined && n - previous > 2) out.push(null);
    out.push(n);
  }
  return out;
}
