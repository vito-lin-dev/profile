/** The writing index and each post page: series, related PRs, contents. */

import { escapeHtml } from "../lib/markdown.mjs";
import { humanDate } from "../lib/posts.mjs";
import { icon } from "../lib/icons.mjs";
import { site, PULLS_BY_URL, ROOT_PATH, linkOf } from "./context.mjs";
import { page, postSchema, ogImageOf } from "./layout.mjs";
import { archiveList, diffStat, readingMinutes } from "./components.mjs";

export function writingIndexPage(posts) {
  const investigations = posts.filter((x) => x.kind === "investigation");
  const notes = posts.filter((x) => x.kind === "note");

  // Notes are many and short, so they are grouped by year inside their panel.
  const notesByYear = [...new Set(notes.map((x) => String(x.date).slice(0, 4)))]
    .map((year) => `    <p class="label year">${year}</p>\n${archiveList(notes.filter((x) => String(x.date).startsWith(year)), { summaries: false })}`)
    .join("\n");

  const panel = (title, count, note, inner) => `  <section class="panel">
    <div class="panel-head"><h2>${title} <span class="Counter">${count}</span></h2><span class="panel-note">${note}</span></div>
${inner}
  </section>`;

  const sections = [
    investigations.length ? panel("Investigations", investigations.length, "Problems I traced to the root, with measurements and the upstream fix.", archiveList(investigations)) : "",
    notes.length ? panel("Notes", notes.length, "Paper notes and what I learned along the way.", notesByYear) : "",
  ].filter(Boolean);

  const body = `  <div class="page-head">
    <h1>Writing</h1>
    <p class="intro">Investigations into LLM serving, GPU platforms and the systems underneath, and notes on the papers behind them.</p>
  </div>

${sections.join("\n\n") || `  <p class="empty">No posts yet.</p>`}`;

  return page({
    title: `Writing — ${site.name}`,
    description: `Paper notes and essays by ${site.name} (${site.handle}) on ${site.focus}.`,
    canonical: linkOf("writing/"),
    narrow: true,
    current: "writing",
    body,
  });
}

/** The posts of one series, in reading order. */
function seriesOf(post, posts) {
  if (!post.series) return [];
  return posts.filter((x) => x.series === post.series).sort((a, b) => a.seriesPart - b.seriesPart);
}

/** Contents box shown at the top of every post in a series. */
function seriesBox(post, parts) {
  if (!parts.length) return "";
  const items = parts
    .map((x) =>
      x === post
        ? `<li aria-current="page">${escapeHtml(x.title)}</li>`
        : `<li><a href="${ROOT_PATH}${x.url}">${escapeHtml(x.title)}</a></li>`,
    )
    .join("");
  return `<nav class="series" aria-label="Series">
        <p class="label">Series · ${escapeHtml(post.series)} · part ${post.seriesPart} of ${parts.length}</p>
        <ol>${items}</ol>
      </nav>`;
}

/** Previous / next links at the end of a series post. */
function seriesPager(post, parts) {
  const i = parts.indexOf(post);
  if (i < 0) return "";
  const prev = parts[i - 1];
  const next = parts[i + 1];
  if (!prev && !next) return "";
  return `<nav class="series-pager" aria-label="Series navigation">
        ${prev ? `<a class="prev" href="${ROOT_PATH}${prev.url}"><span>Previous</span>${escapeHtml(prev.title)}</a>` : ""}
        ${next ? `<a class="next" href="${ROOT_PATH}${next.url}"><span>Next</span>${escapeHtml(next.title)}</a>` : ""}
      </nav>`;
}

/**
 * "Pull requests in this post": each PR the post lists in `prs:`, with its
 * live status and size from data/github.json. Other people's PRs show their
 * author, so it is always clear which work is mine.
 */
function relatedPulls(post) {
  if (!post.prs.length) return "";
  const rows = post.prs.map((url) => {
    const pr = PULLS_BY_URL.get(url);
    const [, repo, number] = url.match(/github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/);
    if (!pr) {
      // fetch-github.mjs has not run since the URL was added; CI fills this in.
      return `<li><span class="state">${icon("pullRequest")}</span><div class="body"><a class="title" href="${url}" rel="noopener">${escapeHtml(repo)}#${number}</a></div></li>`;
    }
    const state = pr.state === "merged" ? "merged" : pr.state === "open" ? "open" : "closed";
    const stateIcon = { merged: icon("merge", "Merged"), open: icon("pullRequest", "Open"), closed: icon("pullRequestClosed", "Closed") }[state];
    const who = pr.mine ? "mine" : pr.author ? `by ${escapeHtml(pr.author)}` : "";
    const meta = [`<span>${escapeHtml(repo.split("/")[1])}#${number}</span>`, `<span>${state === "open" && pr.draft ? "draft" : state}</span>`];
    if (who) meta.push(`<span>${who}</span>`);
    const diff = diffStat(pr.additions || 0, pr.deletions || 0);
    if (diff) meta.push(diff);
    return `<li><span class="state ${state}">${stateIcon}</span><div class="body"><a class="title" href="${url}" rel="noopener">${escapeHtml(pr.title)}</a><div class="meta">${meta.join("")}</div></div></li>`;
  });
  return `<aside class="related-prs" aria-label="Pull requests in this post">
        <p class="label">Pull requests in this post</p>
        <ul class="pr-list compact">${rows.join("")}</ul>
      </aside>`;
}

/** Contents built from the post's h2 headings. Short posts get none. */
function tableOfContents(post) {
  const headings = [...post.html.matchAll(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g)];
  if (headings.length < 3) return "";
  return `<ol>${headings.map((m) => `<li><a href="#${m[1]}">${m[2]}</a></li>`).join("")}</ol>`;
}

export function postPage(post, posts) {
  const meta = [`<time datetime="${post.date}">${humanDate(post.date)}</time>`, `<span>${readingMinutes(post)} min read</span>`];
  if (post.updated) meta.push(`<span>updated <time datetime="${post.updated}">${humanDate(post.updated)}</time></span>`);
  if (post.linkedin) meta.push(`<a href="${post.linkedin}" rel="noopener">Discussion on LinkedIn</a>`);
  const parts = seriesOf(post, posts);
  const toc = tableOfContents(post);

  const article = `<article class="article">
      <h1>${escapeHtml(post.title)}</h1>
      <p class="meta">${meta.join("")}</p>
      ${seriesBox(post, parts)}
      ${relatedPulls(post)}
      ${toc ? `<details class="toc-inline"><summary>Contents</summary>${toc}</details>` : ""}
      <div class="prose">
${post.html}
      </div>
      ${seriesPager(post, parts)}
      <footer class="post-foot">
        <p>Written by <a href="${ROOT_PATH}about/">${escapeHtml(site.name)}</a>. Corrections are welcome on <a href="${site.linkedin}">LinkedIn</a> or <a href="${site.github}">GitHub</a>.</p>
        <p><a href="${ROOT_PATH}writing/">${icon("arrowLeft")}All writing</a></p>
      </footer>
    </article>`;

  const body = `  <div class="post-grid${toc ? " has-toc" : ""}">
    ${toc ? `<nav class="toc-side" aria-label="Contents"><p class="label">Contents</p>${toc}</nav>` : ""}
    ${article}
  </div>`;

  return page({
    title: `${post.title} — ${site.name}`,
    description: post.summary || `${post.title} by ${site.name}.`,
    canonical: linkOf(post.url),
    ogtype: "article",
    ogimage: ogImageOf(post),
    current: "writing",
    schema: postSchema(post),
    body,
  });
}
