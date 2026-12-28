/**
 * The articles index and one list per tag (both paged), and each article
 * page: series, related pull requests, contents, tags and related articles.
 */

import { escapeHtml } from "../lib/markdown.mjs";
import { humanDate } from "../lib/posts.mjs";
import { icon } from "../lib/icons.mjs";
import { relatedPosts } from "../lib/related.mjs";
import { paginate, pagePath, pageWindow } from "../lib/paginate.mjs";
import { site, PULLS_BY_URL, ROOT_PATH, TAGS, tagName, linkOf } from "./context.mjs";
import { page, postSchema, breadcrumbSchema, ogImageOf } from "./layout.mjs";
import { archiveList, diffStat, readingLabel, tagList, tagUrl, thumbnail, plural } from "./components.mjs";

/** Every tag in use, most-used first, as [slug, count]. */
export function tagCounts(posts) {
  const counts = new Map();
  for (const post of posts) for (const tag of post.tags) counts.set(tag, (counts.get(tag) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || tagName(a[0]).localeCompare(tagName(b[0])));
}

/** How many topics show before "more topics". */
const TOPICS_SHOWN = 6;

/**
 * The topics at the top of the articles index and tag pages: first the ones
 * pinned in data/profile.json (`topics`, in that order: what the site is
 * about, not what happens to have the most posts), then the rest most-used
 * first, behind a "more topics" disclosure (a <details>, so it works without
 * JavaScript).
 */
function topicRow(posts, current = "") {
  const pinned = site.topics || [];
  const rank = (tag) => (pinned.includes(tag) ? pinned.indexOf(tag) : pinned.length);
  // On a tag page that tag comes first, so it is in view on a phone, where
  // the row scrolls sideways.
  const items = tagCounts(posts)
    .sort((a, b) => rank(a[0]) - rank(b[0]))
    .sort((a, b) => (b[0] === current) - (a[0] === current))
    .map(([tag, n]) => {
      const here = tag === current ? ' aria-current="page"' : "";
      return `<li><a href="${tagUrl(tag)}"${here}>${escapeHtml(tagName(tag))} <span class="Counter">${n}</span></a></li>`;
    });
  if (!items.length) return "";
  const shown = items.slice(0, TOPICS_SHOWN).join("");
  const rest = items.slice(TOPICS_SHOWN);
  const more = rest.length
    ? `<details class="topics-more"><summary><span class="when-closed">${plural(rest.length, "more topic")}</span><span class="when-open">Fewer topics</span></summary><ul>${rest.join("")}</ul></details>`
    : "";
  return `<nav class="topics" aria-label="Topics"><ul>${shown}</ul>${more}</nav>`;
}

/** How many articles one list page shows. */
export const PAGE_SIZE = 10;

/**
 * Previous / next and the page numbers under a list. A wide screen shows the
 * numbers (with gaps once there are many pages); a phone shows "Page 2 of 3"
 * instead. Nothing for a single page.
 */
function pager(current, basePath) {
  if (current.total < 2) return "";
  const href = (n) => `${ROOT_PATH}${pagePath(basePath, n)}`;
  const numbers = pageWindow(current.number, current.total)
    .map((n) => {
      if (n === null) return `<li class="gap" aria-hidden="true">&hellip;</li>`;
      if (n === current.number) return `<li><span aria-current="page">${n}</span></li>`;
      return `<li><a href="${href(n)}" aria-label="Page ${n}">${n}</a></li>`;
    })
    .join("");
  const prev = current.number > 1 ? `<a class="step" href="${href(current.number - 1)}" rel="prev">${icon("arrowLeft")}Newer</a>` : `<span class="step off">${icon("arrowLeft")}Newer</span>`;
  const next = current.number < current.total ? `<a class="step" href="${href(current.number + 1)}" rel="next">Older${icon("arrowRight")}</a>` : `<span class="step off">Older${icon("arrowRight")}</span>`;
  return `<nav class="pager" aria-label="Pages">${prev}<ol>${numbers}</ol><span class="pager-status">Page ${current.number} of ${current.total}</span>${next}</nav>`;
}

/** " — page 2" for titles and descriptions of later pages, so each page is distinct to a search engine. */
const pageSuffix = (current) => (current.number > 1 ? ` — page ${current.number}` : "");

/**
 * The articles index. Articles (the long pieces) come first, all of them, on
 * the first page; under them the notes (`kind: note`), newest first,
 * PAGE_SIZE to a page. Later pages hold notes only.
 * Returns one { path, html } per page: articles/, articles/page/2/, …
 */
export function articlesIndexPages(posts) {
  const articles = posts.filter((x) => x.kind !== "note");
  const notes = posts.filter((x) => x.kind === "note");

  return paginate(notes, PAGE_SIZE, "articles/").map((current) => {
    const articlesPanel =
      current.number === 1
        ? `  <section class="panel" aria-labelledby="long-heading">
    <div class="panel-head"><h2 id="long-heading">Articles <span class="Counter">${articles.length}</span></h2><span class="panel-note">Traced, measured, with the evidence</span></div>
${articles.length ? archiveList(articles) : `    <p class="empty">No articles yet.</p>`}
  </section>`
        : "";
    const notesPanel = notes.length
      ? `  <section class="panel" aria-labelledby="notes-heading">
    <div class="panel-head"><h2 id="notes-heading">Notes <span class="Counter">${notes.length}</span></h2><span class="panel-note">${current.total > 1 ? `Page ${current.number} of ${current.total} · ` : ""}One idea each, a few minutes</span></div>
${archiveList(current.items)}
  </section>`
      : "";

    const body = `  <div class="page-head">
    <h1>Articles</h1>
    <p class="intro">LLM serving, GPU platforms and the systems underneath: what I traced, measured and fixed, and the papers behind it.</p>
    ${topicRow(posts)}
  </div>

${articlesPanel}

${notesPanel}
  ${pager(current, "articles/")}`;

    const html = page({
      title: `Articles on LLM serving, vLLM and CUDA${pageSuffix(current)} — ${site.name}`,
      description: `Articles by ${site.name} (${site.handle}) on ${site.focus}: vLLM memory, KV cache, CUDA kernels and GPU architecture, and notes on the papers behind them.${current.number > 1 ? ` Page ${current.number} of ${current.total}.` : ""}`,
      canonical: linkOf(current.path),
      narrow: true,
      current: "articles",
      schema: breadcrumbSchema([["Articles", "articles/"]]),
      body,
    });
    return { path: current.path, html };
  });
}

/** All articles with one tag, paged like the index. Returns one { path, html } per page. */
export function tagPages(tag, posts) {
  const tagged = posts.filter((x) => x.tags.includes(tag));
  const name = tagName(tag);
  const about = TAGS[tag]?.description || "";
  const basePath = `articles/tags/${tag}/`;

  return paginate(tagged, PAGE_SIZE, basePath).map((current) => {
    const body = `  <div class="page-head">
    <p class="label"><a href="${ROOT_PATH}articles/">Articles</a> / Topic</p>
    <h1>${escapeHtml(name)}</h1>
    ${about ? `<p class="intro">${escapeHtml(about)}</p>` : ""}
    ${topicRow(posts, tag)}
  </div>

  <section class="panel">
    <div class="panel-head"><h2>${escapeHtml(plural(tagged.length, "article"))} on ${escapeHtml(name)}</h2></div>
${archiveList(current.items)}
  </section>
  ${pager(current, basePath)}`;

    const html = page({
      title: `${name} articles${pageSuffix(current)} — ${site.name}`,
      description: `${about ? `${about} Articles by ${site.name} (${site.handle}).` : `Articles by ${site.name} (${site.handle}) tagged ${name}.`}${current.number > 1 ? ` Page ${current.number} of ${current.total}.` : ""}`,
      canonical: linkOf(current.path),
      narrow: true,
      current: "articles",
      schema: breadcrumbSchema([["Articles", "articles/"], [name, basePath]]),
      body,
    });
    return { path: current.path, html };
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
          <p class="meta">${humanDate(x.date)}${readingLabel(x) ? ` · ${readingLabel(x)}` : ""}</p>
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

/**
 * Contents box shown at the top of every post in a series: the parts as a
 * list. A phone shows one line instead (the label, then "Part 1" / "Part 3"
 * links to the neighbours), so the article starts on the first screen.
 */
function seriesBox(post, parts) {
  if (!parts.length) return "";
  const items = parts
    .map((x) =>
      x === post
        ? `<li aria-current="page">${escapeHtml(x.title)}</li>`
        : `<li><a href="${ROOT_PATH}${x.url}">${escapeHtml(x.title)}</a></li>`,
    )
    .join("");
  const i = parts.indexOf(post);
  const step = (x, arrow) => (x ? `<a href="${ROOT_PATH}${x.url}" title="${escapeHtml(x.title)}">${arrow === "prev" ? icon("arrowLeft") : ""}Part ${x.seriesPart}${arrow === "next" ? icon("arrowRight") : ""}</a>` : "");
  const steps = [step(parts[i - 1], "prev"), step(parts[i + 1], "next")].filter(Boolean).join("");
  return `<nav class="series" aria-label="Series">
        <p class="label">Series · ${escapeHtml(post.series)} · part ${post.seriesPart} of ${parts.length}</p>
        <ol>${items}</ol>
        ${steps ? `<p class="series-steps">${steps}</p>` : ""}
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

/**
 * A "#" link after every h2 and h3, shown on hover: a reader who wants to
 * cite one section can copy its address. Added here, not in markdown(), so
 * the contents list and the RSS feed keep the plain headings.
 */
function withHeadingAnchors(html) {
  return html.replace(/<h([23]) id="([^"]+)">([\s\S]*?)<\/h\1>/g, (_, level, id, inner) => {
    const text = inner.replace(/<[^>]+>/g, "");
    return `<h${level} id="${id}">${inner}<a class="anchor" href="#${id}" aria-label="Link to the section: ${text}">#</a></h${level}>`;
  });
}

/**
 * The post's HTML with the "Pull requests in this post" box placed after the
 * introduction (everything before the first h2), so a reader, on a phone
 * above all, meets the opening paragraph before a list of pull requests.
 * A post that starts with a heading, or has none, keeps the box on top.
 */
function proseWithPulls(post) {
  const pulls = relatedPulls(post);
  const html = withHeadingAnchors(post.html);
  const cut = html.indexOf("<h2 ");
  if (!pulls || cut <= 0) {
    return `${pulls}
      <div class="prose">
${html}
      </div>`;
  }
  return `<div class="prose">
${html.slice(0, cut).trimEnd()}
      </div>
      ${pulls}
      <div class="prose cont">
${html.slice(cut)}
      </div>`;
}

/**
 * Marks the section being read in the side contents. Runs only where that
 * list is shown (wide screens); without JavaScript the list is plain links.
 */
const TOC_SCRIPT = `<script>
  (function () {
    var links = document.querySelectorAll(".toc-side a");
    if (!links.length || !("IntersectionObserver" in window)) return;
    var heads = [];
    links.forEach(function (a) {
      var h = document.getElementById(decodeURIComponent(a.hash.slice(1)));
      if (h) heads.push([h, a]);
    });
    // The section being read is the last heading that has passed this line.
    var LINE = 120;
    function mark() {
      var current = null;
      heads.forEach(function (pair) { if (pair[0].getBoundingClientRect().top <= LINE + 1) current = pair[1]; });
      links.forEach(function (a) {
        if (a === current) a.setAttribute("aria-current", "true");
        else a.removeAttribute("aria-current");
      });
    }
    var observer = new IntersectionObserver(mark, { rootMargin: "-" + LINE + "px 0px 0px 0px", threshold: [0, 1] });
    heads.forEach(function (pair) { observer.observe(pair[0]); });
    mark();
  })();
</script>`;

export function postPage(post, posts) {
  const meta = [`<time datetime="${post.date}">${humanDate(post.date)}</time>`];
  if (readingLabel(post)) meta.push(`<span>${readingLabel(post)}</span>`);
  if (post.updated) meta.push(`<span>updated <time datetime="${post.updated}">${humanDate(post.updated)}</time></span>`);
  if (post.linkedin) meta.push(`<a href="${post.linkedin}" rel="noopener">Discussion on LinkedIn</a>`);
  const parts = seriesOf(post, posts);
  const toc = tableOfContents(post);

  const article = `<article class="article">
      <h1>${escapeHtml(post.title)}</h1>
      <p class="meta">${meta.join("")}</p>
      ${tagList(post)}
      ${seriesBox(post, parts)}
      ${toc ? `<details class="toc-inline"><summary>Contents</summary>${toc}</details>` : ""}
      ${proseWithPulls(post)}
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
  </div>${toc ? `\n  ${TOC_SCRIPT}` : ""}`;

  // Open Graph's article dates, next to the same dates in the JSON-LD.
  const published = `${post.date}T00:00:00+08:00`;
  const modified = `${post.updated || post.date}T00:00:00+08:00`;

  return page({
    // seo_title and seo_description are shorter versions for search results,
    // which cut a title at about 60 characters and a description at about 155.
    title: `${post.seoTitle || post.title} — ${site.name}`,
    description: post.seoDescription || post.summary || `${post.title} by ${site.name}.`,
    canonical: linkOf(post.url),
    head: `<meta property="article:published_time" content="${published}">\n<meta property="article:modified_time" content="${modified}">`,
    ogtype: "article",
    ogimage: ogImageOf(post),
    current: "articles",
    schema: [postSchema(post), breadcrumbSchema([["Articles", "articles/"], [post.title, post.url]])],
    body,
  });
}
