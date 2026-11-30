/** The About page: what I work on, with evidence from merged PRs and posts. */

import { escapeHtml, inline } from "../lib/markdown.mjs";
import { icon } from "../lib/icons.mjs";
import { site, contributions, ROOT_PATH, linkOf } from "./context.mjs";
import { page, personSchema } from "./layout.mjs";
import { projectUrl, plural } from "./components.mjs";

/** How many items of each kind of evidence an area shows before deferring to /oss/ and /articles/. */
const EVIDENCE_LIMITS = { merged: 3, posts: 2, review: 1 };

/**
 * Evidence for one area of the About page, strongest first: merged pull
 * requests in the area's repos, then posts tagged `area: <id>`, then pull
 * requests still in review. All of it comes from data, so a new merge or a
 * new tagged post shows up here without editing the page.
 */
function areaEvidence(area, posts) {
  const repos = new Set((area.repos || []).map((r) => r.toLowerCase()));
  const projects = contributions.filter((x) => repos.has(x.repo.toLowerCase()));
  const byDate = (key) => (a, b) => String(b[key]).localeCompare(String(a[key]));
  const merged = projects.flatMap((x) => x.merged).sort(byDate("merged_at"));
  const review = projects.flatMap((x) => x.inReview).sort(byDate("created_at"));
  const tagged = posts.filter((x) => x.area === area.id);

  const pr = (state, x) =>
    `<li><span class="kind ${state}">${state === "merged" ? icon("merge", "Merged") : icon("pullRequest", "In review")}</span><span><a href="${x.url}" rel="noopener">${escapeHtml(x.title)}</a> <span class="num">${escapeHtml(x.repo.split("/")[1])}#${x.number}</span></span></li>`;
  const post = (x) => `<li><span class="kind">${icon("book", "Post")}</span><span><a href="${ROOT_PATH}${x.url}">${escapeHtml(x.title)}</a></span></li>`;

  const items = [
    ...merged.slice(0, EVIDENCE_LIMITS.merged).map((x) => pr("merged", x)),
    ...tagged.slice(0, EVIDENCE_LIMITS.posts).map(post),
    ...review.slice(0, EVIDENCE_LIMITS.review).map((x) => pr("open", x)),
  ];

  const more = [];
  if (projects.length && (merged.length > EVIDENCE_LIMITS.merged || review.length > EVIDENCE_LIMITS.review)) {
    more.push(...projects.slice(0, 2).map((x) => `<a href="${projectUrl(x)}">all ${escapeHtml(x.repo.split("/")[1])} pull requests</a>`));
  }
  if (tagged.length > EVIDENCE_LIMITS.posts) more.push(`<a href="${ROOT_PATH}articles/">${plural(tagged.length - EVIDENCE_LIMITS.posts, "more article")}</a>`);
  if (more.length) items.push(`<li><span class="kind">${icon("arrowRight")}</span><span class="see">See ${more.join(", ")}.</span></li>`);

  return items.length ? `<ul class="evidence">\n          ${items.join("\n          ")}\n        </ul>` : "";
}

export function aboutPage(posts) {
  const about = site.about || {};
  const areas = (about.areas || [])
    .map(
      (area) => `      <div class="area" id="${area.id}">
        <h3>${escapeHtml(area.title)}</h3>
        <p class="knows">${escapeHtml(area.knows)}</p>
        ${areaEvidence(area, posts)}
      </div>`,
    )
    .join("\n");

  const body = `  <div class="page-head">
    <h1>About</h1>
    ${(about.intro || []).map((t) => `<p class="intro">${inline(escapeHtml(t))}</p>`).join("\n    ")}
  </div>

  <section class="panel">
    <div class="panel-head"><h2>What I work on</h2></div>
    <div class="areas">
${areas}
    </div>
  </section>`;

  return page({
    title: `About — ${site.name} (${site.handle})`,
    description: site.description,
    canonical: linkOf("about/"),
    narrow: true,
    current: "about",
    schema: personSchema(),
    body,
  });
}
