/**
 * Text outside the website: the HTML for each post's social card (screenshot by
 * scripts/og-images.mjs) and the starting draft for its LinkedIn post.
 */

import { escapeHtml } from "../lib/markdown.mjs";
import { humanDate } from "../lib/posts.mjs";
import { pathToFileURL } from "node:url";
import { existsSync } from "node:fs";
import { site, linkOf, p, tagName } from "./context.mjs";

/** The HTML that og-images.mjs screenshots. Self-contained: no fonts or files to load. */
export function ogCard(post) {
  const series = post.series ? `${escapeHtml(post.series)} · Part ${post.seriesPart}` : "";
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
  body { box-sizing: border-box; padding: 72px 84px; background: #0e1116; color: #e6e9ee;
         font-family: -apple-system, "Segoe UI", "Helvetica Neue", "Liberation Sans", Arial, sans-serif;
         display: flex; flex-direction: column; border-top: 10px solid #8ab4f8; }
  .top { font-family: ui-monospace, "SF Mono", Menlo, "DejaVu Sans Mono", monospace; font-size: 24px; color: #a7b0bd; letter-spacing: .04em; }
  h1 { margin: auto 0; font-size: ${post.title.length > 60 ? 56 : 66}px; line-height: 1.14; letter-spacing: -.02em; font-weight: 700; }
  .bottom { display: flex; justify-content: space-between; font-size: 26px; color: #a7b0bd; }
  .bottom b { color: #e6e9ee; }
</style></head><body>
  <div class="top">${series || "vito-lin-dev.github.io/profile"}</div>
  <h1>${escapeHtml(post.title)}</h1>
  <div class="bottom"><span><b>${escapeHtml(site.name)}</b> · ${escapeHtml(site.role)}</span><span>${humanDate(post.date)}</span></div>
</body></html>
`;
}

/**
 * Accent colours for thumbnails without an image, by the post's first tag:
 * GitHub's palette, so they sit well next to the rest of the site.
 */
const THUMB_ACCENT = {
  cuda: "#3fb950",
  "gpu-architecture": "#3fb950",
  "gpu-optimization": "#3fb950",
  "gpu-memory": "#3fb950",
  gemm: "#3fb950",
  compilers: "#d29922",
  rust: "#f0883e",
  vllm: "#ab7df8",
  "llm-serving": "#ab7df8",
  "kv-cache": "#ab7df8",
  "paper-notes": "#4493f8",
  "llm-training": "#f78166",
  pytorch: "#f78166",
  learning: "#4493f8",
};

/**
 * A drawing made for the post: assets/thumbs/<slug>.svg, 320×180. It shows
 * what the article is about (a memory budget, a pipeline, a grid of SMs), so
 * it says more than the title repeated next to it.
 */
const thumbOf = (post) => p("assets", "thumbs", `${post.slug}.svg`);

/**
 * The HTML og-images.mjs screenshots at 320×180 for the article lists, in
 * order of preference: the post's own drawing (assets/thumbs/<slug>.svg),
 * its first image, or its main topic on a dark card.
 */
export function thumbCard(post) {
  const head = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: 320px; height: 180px; overflow: hidden; }
  body { box-sizing: border-box; font-family: -apple-system, "Segoe UI", "Helvetica Neue", "Liberation Sans", Arial, sans-serif; }
  .image { display: flex; align-items: center; justify-content: center; height: 100%; padding: 8px; box-sizing: border-box; background: #fff; }
  .image img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .drawing { display: block; width: 320px; height: 180px; }
  .topic { height: 100%; padding: 22px 24px; box-sizing: border-box; background: #151b23; color: #e6edf3;
           display: flex; flex-direction: column; justify-content: space-between; border-left: 6px solid var(--accent); }
  .topic b { font-size: 48px; line-height: 1.05; letter-spacing: -.02em; }
  .topic span { font: 600 19px/1.3 -apple-system, "Segoe UI", "Helvetica Neue", "Liberation Sans", Arial, sans-serif; color: #9198a1; }
</style></head><body>`;
  if (existsSync(thumbOf(post))) {
    return `${head}<img class="drawing" src="${pathToFileURL(thumbOf(post)).href}" alt=""></body></html>\n`;
  }
  if (post.image) {
    return `${head}<div class="image"><img src="${pathToFileURL(p(post.image)).href}" alt=""></div></body></html>\n`;
  }
  const main = post.tags[0];
  const label = main ? tagName(main) : post.kind === "note" ? "Notes" : "Investigation";
  const sub = post.series ? `${post.series} · part ${post.seriesPart}` : post.kind === "note" ? "notes" : "investigation";
  return `${head}<div class="topic" style="--accent: ${THUMB_ACCENT[main] || "#4493f8"}"><span>${escapeHtml(sub)}</span><b>${escapeHtml(label)}</b></div></body></html>\n`;
}

/**
 * A starting point for the LinkedIn post, written for every published post that
 * has no `linkedin:` yet. Edit it before posting: the feed rewards a post that
 * stands on its own without the click.
 */
export function linkedinDraft(post) {
  const lines = [post.title, "", post.summary || "(write the summary in the post's front matter)", ""];
  if (post.series) lines.push(`Part ${post.seriesPart} of my series "${post.series}".`, "");
  lines.push(`Full write-up: ${linkOf(post.url)}`);
  return lines.join("\n") + "\n";
}
