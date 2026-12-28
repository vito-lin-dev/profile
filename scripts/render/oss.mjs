/**
 * /oss/ (every project in one list, busiest first) and one page per project:
 * every merged and open pull request.
 */

import { escapeHtml } from "../lib/markdown.mjs";
import { humanDate } from "../lib/posts.mjs";
import { icon } from "../lib/icons.mjs";
import { site, contributions, reviews, ROOT_PATH, linkOf } from "./context.mjs";
import { page } from "./layout.mjs";
import { avatar, compact, dataNote, diffStat, plural, projectCard, statsRow } from "./components.mjs";

export function ossPage() {
  const body = `  <div class="page-head">
    <h1>Open source</h1>
  </div>

  <section class="panel" aria-label="Totals">
    ${statsRow(contributions, { files: true, reviewed: reviews.length })}
    ${dataNote()}
  </section>

  <section class="panel" aria-label="${plural(contributions.length, "project")}">
    <div class="card-grid">
${contributions.map((x) => projectCard(x)).join("\n")}
    </div>
  </section>`;

  return page({
    title: `Open source — ${site.name} (${site.handle})`,
    description: `Upstream pull requests by ${site.name} (${site.handle}) to ${contributions.slice(0, 3).map((x) => x.repo).join(", ")} and other projects.`,
    canonical: linkOf("oss/"),
    current: "oss",
    body,
  });
}

function pullRow(pull, state) {
  const date = state === "merged" ? pull.merged_at : pull.created_at;
  const meta = [
    `<span>#${pull.number}</span>`,
    `<span>${state === "merged" ? "merged" : "opened"} ${humanDate(String(date).slice(0, 10))}</span>`,
  ];
  if (pull.changed_files) meta.push(`<span class="files">${icon("fileDiff")}${plural(pull.changed_files, "file")}</span>`);
  const diff = diffStat(pull.additions || 0, pull.deletions || 0);
  if (diff) meta.push(diff);
  if (pull.merged_via === "commit" && pull.merge_commit) {
    meta.push(`<a href="${pull.merge_commit}" rel="noopener">merged by commit</a>`);
  }
  const stateIcon = state === "merged" ? icon("merge", "Merged") : icon("pullRequest", "Open");
  return `      <li>
        <span class="state ${state}">${stateIcon}</span>
        <div class="body">
          <a class="title" href="${pull.url}" rel="noopener">${escapeHtml(pull.title)}</a>
          <div class="meta">${meta.join("")}</div>
        </div>
      </li>`;
}

/** Someone else's pull request I reviewed: its state, title, author and date. */
function reviewRow(pull) {
  const stateIcon = { merged: icon("merge", "Merged"), open: icon("pullRequest", "Open"), closed: icon("pullRequestClosed", "Closed") }[pull.state];
  const meta = [
    `<span>#${pull.number}</span>`,
    pull.author ? `<span>by ${escapeHtml(pull.author)}</span>` : "",
    `<span>opened ${humanDate(String(pull.created_at).slice(0, 10))}</span>`,
  ];
  return `      <li>
        <span class="state ${pull.state}">${stateIcon}</span>
        <div class="body">
          <a class="title" href="${pull.url}" rel="noopener">${escapeHtml(pull.title)}</a>
          <div class="meta">${meta.join("")}</div>
        </div>
      </li>`;
}

export function projectPage(project) {
  const pullsOnGitHub = `https://github.com/${project.repo}/pulls?q=is%3Apr+author%3A${site.handle}`;
  const list = (title, pulls, state) =>
    pulls.length
      ? `  <section class="panel">
    <div class="panel-head"><h2>${title} <span class="Counter">${pulls.length}</span></h2></div>
    <ul class="pr-list">
${pulls.map((x) => pullRow(x, state)).join("\n")}
    </ul>
  </section>`
      : "";

  const body = `  <p class="breadcrumb"><a href="${ROOT_PATH}oss/">${icon("arrowLeft")}Open source</a></p>
  <div class="project-head">
    ${avatar(project.owner, "lg")}
    <div>
      <h1><span>${escapeHtml(project.owner)}/</span><wbr><span>${escapeHtml(project.repo.split("/")[1])}</span></h1>
      ${project.what ? `<p class="sub">${escapeHtml(project.what)}</p>` : ""}
    </div>
  </div>
  <p class="project-links"><a href="${project.url}" rel="noopener">${icon("github")}Repository${project.stars ? ` <span class="stars">&#9733; ${compact(project.stars)}</span>` : ""}</a><a href="${pullsOnGitHub}" rel="noopener">My pull requests on GitHub ${icon("external")}</a></p>

  <section class="panel">
    ${project.mine ? `<div class="panel-head"><h2>What I work on</h2></div>\n    <p class="mine">${escapeHtml(project.mine)}</p>` : ""}
    ${statsRow([project], { files: true })}
  </section>

${list("Merged", project.merged, "merged")}

${list("Open", project.inReview, "open")}

${
  project.reviewed.length
    ? `  <section class="panel">
    <div class="panel-head"><h2>Pull requests I reviewed <span class="Counter">${project.reviewed.length}</span></h2></div>
    <ul class="pr-list">
${project.reviewed.map(reviewRow).join("\n")}
    </ul>
  </section>`
    : ""
}`;

  return page({
    title: `${project.repo} contributions — ${site.name} (${site.handle})`,
    description: `${plural(project.merged.length, "merged pull request")}${project.inReview.length ? ` and ${project.inReview.length} open` : ""} by ${site.name} to ${project.repo}.${project.mine ? ` ${project.mine}` : ""}`,
    canonical: linkOf(`oss/${project.anchor}/`),
    // Nothing merged yet: the page exists for readers who follow the card on
    // /oss/, but it is too thin to ask a search engine to index.
    noindex: !project.merged.length,
    narrow: true,
    current: "oss",
    body,
  });
}
