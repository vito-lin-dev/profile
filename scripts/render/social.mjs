/**
 * Text outside the website: the HTML for each post's social card (screenshot by
 * scripts/og-images.mjs) and the starting draft for its LinkedIn post.
 */

import { escapeHtml } from "../lib/markdown.mjs";
import { humanDate } from "../lib/posts.mjs";
import { site, linkOf } from "./context.mjs";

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
