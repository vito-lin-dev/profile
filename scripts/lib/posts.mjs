/**
 * Loading posts/*.md: front matter, normalized fields and rendered HTML.
 */

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { markdown } from "./markdown.mjs";
import { parseFrontMatter } from "./front-matter.mjs";
import { parseLinkedInUrl } from "./linkedin.mjs";
import { prUrlsOf } from "./contributions.mjs";
import { imageSize } from "./image-size.mjs";

/**
 * Image paths a post may use for files in assets/. Any of them works, so you
 * can write whichever your editor previews correctly:
 *   ../assets/x.webp      relative to posts/ (VS Code's Markdown preview shows it)
 *   ../../assets/x.webp   relative to the published page /articles/<slug>/
 *   assets/x.webp or /assets/x.webp
 */
const ASSET_SRC = /^(?:\.\.\/\.\.\/|\.\.\/|\/)?assets\/(.+)$/;

/**
 * Points every <img> at assets/ through the site's base path and adds its
 * width and height, so the browser reserves the space before it loads.
 * Also returns the post's images as paths in the repository (assets/x.webp),
 * in order; the first one becomes the post's thumbnail.
 */
async function resolveImages(html, { rootDir, assetUrl, file }) {
  const images = [];
  const tags = [...html.matchAll(/<img src="([^"]+)"/g)];
  for (const [tag, src] of tags) {
    const m = src.match(ASSET_SRC);
    if (!m) continue; // an external image: leave it alone
    const local = path.join(rootDir, "assets", decodeURIComponent(m[1]));
    let size = null;
    try {
      size = imageSize(await readFile(local));
    } catch {
      console.warn(`posts/${file}: image not found: assets/${m[1]}`);
    }
    if (size) images.push(`assets/${decodeURIComponent(m[1])}`);
    const dims = size ? ` width="${size.width}" height="${size.height}"` : "";
    html = html.replace(tag, `<img src="${assetUrl}${m[1]}"${dims}`);
  }
  return { html, images };
}

/** A tag is a lowercase slug: "cuda", "llm-serving". */
const TAG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The `tags:` front matter as a list of slugs; anything else is reported and dropped. */
function postTags(value, file) {
  const items = String(value || "").split(/[\s,]+/).filter(Boolean).map((x) => x.toLowerCase());
  for (const bad of items.filter((x) => !TAG.test(x))) console.warn(`posts/${file}: tag "${bad}" is not a lowercase slug, ignored`);
  return [...new Set(items.filter((x) => TAG.test(x)))];
}

/**
 * The URL slug: `slug:` from the front matter, or else the file name without
 * its date prefix (posts/2026-11-kv-cache-sizing.md → kv-cache-sizing).
 * The slug is the post's address, so it should hold the words people search for.
 */
export function slugOf(meta, file) {
  if (meta.slug) return String(meta.slug);
  return file.replace(/\.md$/, "").replace(/^\d{4}-\d{2}-/, "");
}

/**
 * Links listed under a "## References" heading, as { title, url }. They are
 * the sources a post builds on, and go into its structured data as citations.
 */
export function referencesOf(body) {
  const section = body.split(/^## References\s*$/m)[1];
  if (!section) return [];
  const until = section.split(/^## /m)[0];
  return [...until.matchAll(/^\s*[-*] \[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/gm)].map((m) => ({ title: m[1], url: m[2] }));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function humanDate(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return String(iso);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** The `prs:` front matter as a list of URLs; anything else is reported and dropped. */
function postPrs(value, file) {
  const { urls, invalid } = prUrlsOf(value);
  invalid.forEach((x) => console.warn(`posts/${file}: "${x}" in prs is not a GitHub pull request URL`));
  return urls;
}

/**
 * Reads every posts/*.md into a post object, newest first. Drafts are skipped
 * unless includeDrafts is set. rootDir is the repository (for assets/), and
 * assetUrl is where assets/ is served, e.g. "/profile/assets/".
 */
export async function loadPosts({ dir, includeDrafts = false, rootDir = path.dirname(dir), assetUrl = "/assets/" }) {
  let files = [];
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith(".md"));
  } catch {
    return [];
  }

  const posts = [];
  for (const file of files) {
    const raw = await readFile(path.join(dir, file), "utf8");
    const { meta, body } = parseFrontMatter(raw);
    if (meta.draft && !includeDrafts) continue;
    if (!meta.title) {
      console.warn(`skipped posts/${file}: no title in front matter`);
      continue;
    }
    const slug = slugOf(meta, file);
    const { html, images } = await resolveImages(markdown(body), { rootDir, assetUrl, file });

    // Any LinkedIn URL shape is accepted and normalized to the feed/update permalink.
    let linkedin = "";
    if (meta.linkedin) {
      const parsed = parseLinkedInUrl(meta.linkedin);
      if (parsed) linkedin = parsed.permalink;
      else console.warn(`posts/${file}: linkedin is not a LinkedIn post URL, ignored`);
    }

    posts.push({
      slug,
      title: meta.title,
      date: meta.date || "1970-01-01",
      updated: meta.updated || "",
      summary: meta.summary || "",
      // Shorter versions for the <title> and the meta description only; the
      // page itself, the lists and the feed keep title and summary.
      seoTitle: meta.seo_title || "",
      seoDescription: meta.seo_description || "",
      linkedin,
      series: meta.series || "",
      seriesPart: Number(meta.series_part) || 0,
      // "note" for a short post (one idea, a minute or two); anything else is
      // an article. Lists show the two apart, and the counts in the header
      // and on the homepage are articles only.
      kind: meta.kind === "note" ? "note" : "article",
      featured: meta.featured === true,
      prs: postPrs(meta.prs, file),
      draft: Boolean(meta.draft),
      tags: postTags(meta.tags, file),
      // The file name without .md. Posts published before the move to
      // /articles/ lived at /writing/<file name>/; build.mjs redirects those.
      file: file.replace(/\.md$/, ""),
      url: `articles/${slug}/`,
      html,
      image: images[0] || "",
      references: referencesOf(body),
      words: body.split(/\s+/).filter(Boolean).length,
    });
  }
  return posts.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
