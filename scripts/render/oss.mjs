/** /oss/ and one page per project: every merged and in-review pull request. */

import { escapeHtml } from "../lib/markdown.mjs";
import { humanDate } from "../lib/posts.mjs";
import { icon } from "../lib/icons.mjs";
import { site, contributions, ROOT_PATH, linkOf } from "./context.mjs";
import { page } from "./layout.mjs";
import { avatar, compact, diffStat, plural, projectCard, statsRow } from "./components.mjs";

export function ossPage() {
  const groups = [
    ["Current", "", contributions.filter((x) => x.status === "active")],
    ["Earlier", "", contributions.filter((x) => x.status === "past")],
    ["Other contributions", "", contributions.filter((x) => x.status === "other")],
  ].filter(([, , list]) => list.length);

  const body = `  <div class="page-head">
    <h1>Open source</h1>
    <p class="intro">Pull requests I have opened on projects I don't maintain. Pick a project to see each pull request, its size and its status. Updated from GitHub every few hours; closed pull requests that were not merged are left out.</p>
  </div>

  <section class="panel" aria-label="Totals">
    ${statsRow(contributions, { files: true })}
  </section>

${groups
  .map(
    ([label, note, list]) => `  <section class="panel">
    <div class="panel-head"><h2>${label} <span class="Counter">${list.length}</span></h2>${note ? `<span class="panel-note">${note}</span>` : ""}</div>
    <div class="card-grid">
${list.map((x) => projectCard(x)).join("\n")}
    </div>
  </section>`,
  )
  .join("\n\n")}`;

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
  const stateIcon = state === "merged" ? icon("merge", "Merged") : icon("pullRequest", "In review");
  return `      <li>
        <span class="state ${state}">${stateIcon}</span>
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
      <h1>${escapeHtml(project.repo)}</h1>
      ${project.what ? `<p class="sub">${escapeHtml(project.what)}</p>` : ""}
    </div>
  </div>
  <p class="project-links"><a href="${project.url}" rel="noopener">${icon("github")}Repository${project.stars ? ` <span class="stars">&#9733; ${compact(project.stars)}</span>` : ""}</a><a href="${pullsOnGitHub}" rel="noopener">My pull requests on GitHub ${icon("external")}</a></p>

  <section class="panel">
    ${project.mine ? `<div class="panel-head"><h2>What I work on</h2></div>\n    <p class="mine">${escapeHtml(project.mine)}</p>` : ""}
    ${statsRow([project], { files: true })}
  </section>

${list("Merged", project.merged, "merged")}

${list("In review", project.inReview, "open")}`;

  return page({
    title: `${project.repo} contributions — ${site.name} (${site.handle})`,
    description: `${plural(project.merged.length, "merged pull request")}${project.inReview.length ? ` and ${project.inReview.length} in review` : ""} by ${site.name} to ${project.repo}.${project.mine ? ` ${project.mine}` : ""}`,
    canonical: linkOf(`oss/${project.anchor}/`),
    narrow: true,
    current: "oss",
    body,
  });
}
