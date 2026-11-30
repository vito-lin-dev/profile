/**
 * The articles index, one page per tag, and each article page: series,
 * related pull requests, contents, tags and related articles.
 */

import { escapeHtml } from "../lib/markdown.mjs";
import { humanDate } from "../lib/posts.mjs";
import { icon } from "../lib/icons.mjs";
import { relatedPosts } from "../lib/related.mjs";
import { site, PULLS_BY_URL, ROOT_PATH, TAGS, tagName, linkOf } from "./context.mjs";
import { page, postSchema, breadcrumbSchema, ogImageOf } from "./layout.mjs";
import { archiveList, diffStat, readingMinutes, tagList, tagUrl, thumbnail, plural } from "./components.mjs";

/** Every tag in use, most-used first, as [slug, count]. */
export function tagCounts(posts) {
  const counts = new Map();
  for (const post of posts) for (const tag of post.tags) counts.set(tag, (counts.get(tag) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || tagName(a[0]).localeCompare(tagName(b[0])));
}

/** The row of topics at the top of the articles index. */
function topicRow(posts, current = "") {
  // On a tag page that tag comes first, so it is in view on a phone, where
  // the row scrolls sideways.
  const items = tagCounts(posts)
    .sort((a, b) => (b[0] === current) - (a[0] === current))
    .map(([tag, n]) => {
      const here = tag === current ? ' aria-current="page"' : "";
      return `<li><a href="${tagUrl(tag)}"${here}>${escapeHtml(tagName(tag))} <span class="Counter">${n}</span></a></li>`;
    })
    .join("");
  return items ? `<nav class="topics" aria-label="Topics"><ul>${items}</ul></nav>` : "";
}

export function articlesIndexPage(posts) {
  const investigations = posts.filter((x) => x.kind === "investigation");
  const notes = posts.filter((x) => x.kind === "note");

  // Notes are many and short, so they are grouped by year inside their panel.
  const notesByYear = [...new Set(notes.map((x) => String(x.date).slice(0, 4)))]
    .map((year) => `    <p class="label year">${year}</p>\n${archiveList(notes.filter((x) => String(x.date).startsWith(year)))}`)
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
    <h1>Articles</h1>
    <p class="intro">Investigations into LLM serving, GPU platforms and the systems underneath, and notes on the papers behind them.</p>
    ${topicRow(posts)}
  </div>

${sections.join("\n\n") || `  <p class="empty">No articles yet.</p>`}`;

  return page({
    title: `Articles on LLM serving, vLLM and CUDA — ${site.name}`,
    description: `Articles by ${site.name} (${site.handle}) on ${site.focus}: vLLM memory, KV cache, CUDA kernels and GPU architecture, and notes on the papers behind them.`,
    canonical: linkOf("articles/"),
    narrow: true,
    current: "articles",
    schema: breadcrumbSchema([["Articles", "articles/"]]),
    body,
  });
}

/** All articles with one tag. */
export function tagPage(tag, posts) {
  const tagged = posts.filter((x) => x.tags.includes(tag));
  const name = tagName(tag);
  const about = TAGS[tag]?.description || "";
  const body = `  <div class="page-head">
    <p class="label"><a href="${ROOT_PATH}articles/">Articles</a> / Topic</p>
    <h1>${escapeHtml(name)}</h1>
    ${about ? `<p class="intro">${escapeHtml(about)}</p>` : ""}
    ${topicRow(posts, tag)}
  </div>

  <section class="panel">
    <div class="panel-head"><h2>${escapeHtml(plural(tagged.length, "article"))} on ${escapeHtml(name)}</h2></div>
${archiveList(tagged)}
  </section>`;

  return page({
    title: `${name} articles — ${site.name}`,
    description: about ? `${about} Articles by ${site.name} (${site.handle}).` : `Articles by ${site.name} (${site.handle}) tagged ${name}.`,
    canonical: linkOf(`articles/tags/${tag}/`),
    narrow: true,
    current: "articles",
    schema: breadcrumbSchema([["Articles", "articles/"], [name, `articles/tags/${tag}/`]]),
    body,
  });
}

/** Two more articles to read, chosen by shared tags. */
function relatedArticles(post, posts) {
  const picks = relatedPosts(post, posts, 2);
  if (!picks.length) return "";
  const cards = picks
    .map(
      (x) => `<li class="related-card">
          ${thumbnail(x)}
          <a class="title" href="${ROOT_PATH}${x.url}">${escapeHtml(x.title)}</a>
          <p class="meta">${humanDate(x.date)} · ${readingMinutes(x)} min read</p>
        </li>`,
    )
    .join("\n        ");
  return `<section class="related" aria-labelledby="related-heading">
        <h2 id="related-heading">Related articles</h2>
        <ul>
        ${cards}
        </ul>
      </section>`;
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
      ${tagList(post)}
      ${seriesBox(post, parts)}
      ${relatedPulls(post)}
      ${toc ? `<details class="toc-inline"><summary>Contents</summary>${toc}</details>` : ""}
      <div class="prose">
${post.html}
      </div>
      ${seriesPager(post, parts)}
      ${relatedArticles(post, posts)}
      <footer class="post-foot">
        <p>Written by <a href="${ROOT_PATH}about/">${escapeHtml(site.name)}</a>. Corrections are welcome on <a href="${site.linkedin}">LinkedIn</a> or <a href="${site.github}">GitHub</a>.</p>
        <p><a href="${ROOT_PATH}articles/">${icon("arrowLeft")}All articles</a></p>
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
    current: "articles",
    schema: [postSchema(post), breadcrumbSchema([["Articles", "articles/"], [post.title, post.url]])],
    body,
  });
}
