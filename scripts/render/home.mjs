/**
 * The homepage: introduction, the totals of my open-source work with the
 * logos of the organisations behind them (the projects themselves are on
 * /oss/, one click away), featured articles.
 */

import { escapeHtml } from "../lib/markdown.mjs";
import { icon } from "../lib/icons.mjs";
import { site, contributions, reviews, ROOT_PATH, SITE_URL } from "./context.mjs";
import { page, personSchema } from "./layout.mjs";
import { dataNote, orgRow, plural, statsRow, postCard } from "./components.mjs";

export function homePage(posts) {
  const featured = posts.filter((x) => x.featured);
  const articles = posts.filter((x) => x.kind !== "note");
  const notes = posts.length - articles.length;
  const selected = (featured.length ? featured : posts).slice(0, 3);

  const body = `  <section class="hero">
    <p class="label">${escapeHtml(site.role)} · ${escapeHtml(site.locality)}</p>
    <h1>${escapeHtml(site.name)} <span class="handle">(${escapeHtml(site.handle)})</span></h1>
    <p class="lede">${escapeHtml(site.lede)}</p>
  </section>

  <section class="panel" aria-labelledby="oss-heading">
    <div class="panel-head">
      <h2 id="oss-heading">Open source</h2>
      <a class="more" href="${ROOT_PATH}oss/">All ${plural(contributions.length, "project")} ${icon("arrowRight")}</a>
    </div>
    ${statsRow(contributions, { count: false, reviewed: reviews.length })}
    ${orgRow(contributions)}
    ${dataNote()}
  </section>

  <section class="panel" aria-labelledby="articles-heading">
    <div class="panel-head">
      <h2 id="articles-heading">Articles</h2>
      <a class="more" href="${ROOT_PATH}articles/">${plural(articles.length, "article")}${notes ? `, ${plural(notes, "note")}` : ""} ${icon("arrowRight")}</a>
    </div>
    <div class="post-cards">
${selected.map(postCard).join("\n")}
    </div>
  </section>`;

  return page({
    title: `${site.name} (${site.handle}) — ${site.role}`,
    description: site.description,
    canonical: `${SITE_URL}/`,
    ogtype: "profile",
    schema: personSchema(),
    body,
  });
}
