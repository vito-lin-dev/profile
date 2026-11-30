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
 *   ../../assets/x.webp   relative to the published page /writing/<slug>/
 *   assets/x.webp or /assets/x.webp
 */
const ASSET_SRC = /^(?:\.\.\/\.\.\/|\.\.\/|\/)?assets\/(.+)$/;

/**
 * Points every <img> at assets/ through the site's base path and adds its
 * width and height, so the browser reserves the space before it loads.
 */
async function resolveImages(html, { rootDir, assetUrl, file }) {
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
    const dims = size ? ` width="${size.width}" height="${size.height}"` : "";
    html = html.replace(tag, `<img src="${assetUrl}${m[1]}"${dims}`);
  }
  return html;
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
    const slug = meta.slug || file.replace(/\.md$/, "");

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
      linkedin,
      series: meta.series || "",
      seriesPart: Number(meta.series_part) || 0,
      featured: meta.featured === true,
      // Original investigations are the default; paper and learning notes say kind: note.
      kind: meta.kind === "note" ? "note" : "investigation",
      prs: postPrs(meta.prs, file),
      area: meta.area || "",
      draft: Boolean(meta.draft),
      url: `writing/${slug}/`,
      html: await resolveImages(markdown(body), { rootDir, assetUrl, file }),
      words: body.split(/\s+/).filter(Boolean).length,
    });
  }
  return posts.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
