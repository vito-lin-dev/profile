/**
 * Small pieces several pages reuse: number formatting, project logos, diff
 * sizes, project cards, totals, and post lists.
 */

import { escapeHtml } from "../lib/markdown.mjs";
import { humanDate } from "../lib/posts.mjs";
import { icon } from "../lib/icons.mjs";
import { AVATARS, DATA_DATE, ROOT_PATH, tagName } from "./context.mjs";

export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const fmt = (n) => Number(n || 0).toLocaleString("en-US");
/** 97815 → "97.8k" */
export const compact = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "")}k` : String(n));
export const readingMinutes = (post) => Math.max(1, Math.round(post.words / 220));
/**
 * "9 min read", or "" for a post of three minutes or less: on a short note
 * "1 min read" says nothing a reader needs and makes the list look thin.
 */
export const readingLabel = (post) => (readingMinutes(post) > 3 ? `${readingMinutes(post)} min read` : "");

/** The org logo saved by fetch-github.mjs, or a letter badge when there is none. */
export function avatar(owner, size = "") {
  const file = `${owner.toLowerCase()}.png`;
  const cls = `avatar${size ? ` ${size}` : ""}`;
  if (AVATARS.has(file)) {
    return `<img class="${cls}" src="${ROOT_PATH}assets/avatars/${file}" alt="" width="96" height="96" loading="lazy">`;
  }
  return `<span class="${cls} letter" aria-hidden="true">${escapeHtml(owner.slice(0, 1).toUpperCase())}</span>`;
}

/** `+1,234 −56 ■■■■□` — lines added and removed, with GitHub's five-square bar. */
export function diffStat(additions, deletions) {
  if (!additions && !deletions) return "";
  const total = additions + deletions;
  const green = Math.round((additions / total) * 5);
  const red = Math.min(5 - green, Math.round((deletions / total) * 5));
  const squares = [...Array(5)].map((_, i) => `<i class="${i < green ? "a" : i < green + red ? "d" : ""}"></i>`).join("");
  return `<span class="diff" title="${fmt(additions)} lines added, ${fmt(deletions)} removed"><span class="add${additions ? "" : " zero"}">+${fmt(additions)}</span><span class="del${deletions ? "" : " zero"}">&minus;${fmt(deletions)}</span><span class="diffbar" aria-hidden="true">${squares}</span></span>`;
}

export function stateBadges(project) {
  const parts = [];
  if (project.merged.length) parts.push(`<span class="badge merged" title="My pull requests that were merged">${icon("merge")}${project.merged.length} merged</span>`);
  if (project.inReview.length) parts.push(`<span class="badge open" title="My pull requests that are open, not drafts">${icon("pullRequest")}${project.inReview.length} open</span>`);
  if (project.reviewed.length) parts.push(`<span class="badge reviewed" title="Other people's pull requests I reviewed">${icon("eye")}${plural(project.reviewed.length, "review")}<span class="given"> given</span></span>`);
  return parts.join("");
}

export const projectUrl = (project) => `${ROOT_PATH}oss/${project.anchor}/`;

/**
 * `owner/name` with the owner in its own span and a line-break opportunity
 * after the slash: a narrow column breaks the name there instead of in the
 * middle of a word, and a phone can show the name alone next to the logo.
 */
export function repoName(repo) {
  const [owner, name] = repo.split("/");
  return `<span class="owner">${escapeHtml(owner)}/</span><wbr><span class="name">${escapeHtml(name)}</span>`;
}

/**
 * One project as a clickable card. The homepage shows the short version
 * (what the project is); /oss/ adds what I work on there.
 */
export function projectCard(project, { detail = true } = {}) {
  return `        <a class="card" href="${projectUrl(project)}">
          <span class="card-top">${avatar(project.owner)}<span><span class="card-title">${repoName(project.repo)}</span>${project.what ? `<span class="card-sub">${escapeHtml(project.what)}</span>` : ""}</span></span>
          ${detail && project.mine ? `<p class="card-text">${escapeHtml(project.mine)}</p>` : ""}
          <span class="card-foot">
            <span class="card-row">${stateBadges(project)}</span>
            <span class="card-row">${diffStat(project.additions, project.deletions)}${project.stars ? `<span class="stars" title="GitHub stars">&#9733; ${compact(project.stars)}</span>` : ""}</span>
          </span>
        </a>`;
}

/**
 * The organisations that have merged my work, one logo and name each (two
 * projects under one organisation show once), as a single link to /oss/. The
 * homepage puts it under the totals, so the numbers come with names. An
 * organisation where I only have open pull requests is left out: a logo here
 * says "they merged something of mine", and the project page must agree.
 */
export function orgRow(projects) {
  const seen = new Set();
  const orgs = projects
    .filter((x) => x.merged.length)
    .filter((x) => !seen.has(x.owner.toLowerCase()) && seen.add(x.owner.toLowerCase()));
  if (!orgs.length) return "";
  const items = orgs.map((x) => `<li>${avatar(x.owner)}<span>${escapeHtml(x.owner)}</span></li>`).join("");
  return `<a class="orgs" href="${ROOT_PATH}oss/"><span class="orgs-label">Merged upstream in</span><ul>${items}</ul></a>`;
}

/**
 * "Updated 23 Dec 2026" under the totals: the day fetch-github.mjs last wrote
 * data/github.json, so a reader knows how fresh the numbers are.
 */
export function dataNote() {
  if (!DATA_DATE) return "";
  return `<p class="data-note">Counted from GitHub. Updated <time datetime="${DATA_DATE}">${humanDate(DATA_DATE)}</time>.</p>`;
}

/**
 * Totals for a set of projects, as a row of figures. `files` adds the files
 * changed; `count: false` leaves out the number of projects. `reviewed` is
 * the number of other people's pull requests I reviewed: by default the
 * projects' own, or pass the site-wide number. The row's class says how
 * many figures it has (three … six); the stylesheet lays each count out so
 * that no figure is left alone on a row.
 */
export function statsRow(projects, { files = false, count = true, reviewed = null } = {}) {
  const sum = (key) => projects.reduce((n, x) => n + (Array.isArray(x[key]) ? x[key].length : x[key] || 0), 0);
  const cells = [
    `<div class="stat merged" title="My pull requests that were merged"><dt>Merged</dt><dd>${icon("merge")}${sum("merged")}</dd></div>`,
    `<div class="stat open" title="My pull requests that are open, not drafts"><dt>Open</dt><dd>${icon("pullRequest")}${sum("inReview")}</dd></div>`,
  ];
  const reviewedCount = reviewed ?? sum("reviewed");
  if (reviewedCount) cells.push(`<div class="stat reviewed" title="Other people's pull requests I reviewed"><dt>Reviews given</dt><dd>${icon("eye")}${reviewedCount}</dd></div>`);
  // Diff sizes come from fetch-github.mjs; leave the cell out until they exist.
  if (sum("additions") || sum("deletions")) {
    cells.push(`<div class="stat"><dt>Lines merged</dt><dd><span class="add">+${fmt(sum("additions"))}</span><span class="slash">/</span><wbr><span class="del">&minus;${fmt(sum("deletions"))}</span></dd></div>`);
  }
  if (files && sum("files")) cells.push(`<div class="stat"><dt>Files changed</dt><dd>${fmt(sum("files"))}</dd></div>`);
  if (count && projects.length > 1) cells.push(`<div class="stat"><dt>Projects</dt><dd>${projects.length}</dd></div>`);
  const howMany = ["", "one", "two", "three", "four", "five", "six"][cells.length];
  return `<dl class="stats ${howMany}">${cells.join("")}</dl>`;
}

/**
 * `25 Oct 2026 · vLLM memory accounting, part 2 · 10 min read`
 * Everything after the date is in `.meta-more`, which a phone leaves out.
 * A short post shows the date alone (see readingLabel).
 */
export function postMetaLine(post) {
  const more = [];
  if (post.series) more.push(`${escapeHtml(post.series)}, part ${post.seriesPart}`);
  if (readingLabel(post)) more.push(readingLabel(post));
  return `${humanDate(post.date)}${more.length ? `<span class="meta-more"> · ${more.join(" · ")}</span>` : ""}`;
}

export function postCard(post) {
  return `        <a class="post-card" href="${ROOT_PATH}${post.url}">
          <div class="post-card-text">
            <h3>${escapeHtml(post.title)}${post.draft ? " (draft)" : ""}</h3>
            ${post.summary ? `<p>${escapeHtml(post.summary)}</p>` : ""}
            <p class="meta">${postMetaLine(post)}</p>
          </div>
          ${thumbnail(post)}
        </a>`;
}

export const tagUrl = (slug) => `${ROOT_PATH}articles/tags/${slug}/`;

/** A post's tags as small links to their tag pages. */
export function tagList(post) {
  if (!post.tags.length) return "";
  return `<ul class="tags" aria-label="Tags">${post.tags.map((t) => `<li><a href="${tagUrl(t)}">${escapeHtml(tagName(t))}</a></li>`).join("")}</ul>`;
}

/**
 * The thumbnail og-images.mjs renders for every post (og/thumb/<slug>.webp,
 * 640×360):
 * the post's first image, or a card with its main tag. Decorative: the title
 * next to it already says what the post is.
 */
export function thumbnail(post) {
  return `<img class="thumb" src="${ROOT_PATH}og/thumb/${post.slug}.webp" alt="" width="640" height="360" loading="lazy" decoding="async">`;
}

/**
 * Posts as rows: title, summary, date and tags, with the thumbnail on the
 * right. The title link stretches over the whole row (see .entry in the
 * stylesheet), so the row is one big click target while the tag links
 * inside it still work on their own.
 */
export function archiveList(posts) {
  const items = posts
    .map(
      (post) => `      <li class="entry">
        <div class="entry-text">
          <a class="title" href="${ROOT_PATH}${post.url}">${escapeHtml(post.title)}${post.draft ? " (draft)" : ""}</a>
          ${post.summary ? `<p class="sum">${escapeHtml(post.summary)}</p>` : ""}
          <p class="meta">${postMetaLine(post)}</p>
          ${tagList(post)}
        </div>
        ${thumbnail(post)}
      </li>`,
    )
    .join("\n");
  return `    <ul class="archive">\n${items}\n    </ul>`;
}
