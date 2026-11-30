/** The homepage: introduction, open-source summary, selected articles. */

import { escapeHtml } from "../lib/markdown.mjs";
import { icon } from "../lib/icons.mjs";
import { site, contributions, ROOT_PATH, SITE_URL } from "./context.mjs";
import { page, personSchema } from "./layout.mjs";
import { plural, projectCard, projectUrl, statsRow, postCard } from "./components.mjs";

export function homePage(posts) {
  const featured = posts.filter((x) => x.featured);
  const selected = (featured.length ? featured : posts).slice(0, 3);
  const active = contributions.filter((x) => x.status === "active");
  const rest = contributions.filter((x) => x.status !== "active");

  const also = rest.length
    ? `<p class="also">Also: ${rest.map((x) => `<a href="${projectUrl(x)}">${escapeHtml(x.repo)}</a>`).join(", ")}.</p>`
    : "";

  const body = `  <section class="hero">
    <p class="label">${escapeHtml(site.role)} · ${escapeHtml(site.locality)}</p>
    <h1>${escapeHtml(site.name)} <span class="handle">(${escapeHtml(site.handle)})</span></h1>
    <p class="lede">${escapeHtml(site.lede)}</p>
  </section>

  <section class="panel" aria-labelledby="oss-heading">
    <div class="panel-head">
      <h2 id="oss-heading">Open source</h2>
      <a class="more" href="${ROOT_PATH}oss/">All contributions ${icon("arrowRight")}</a>
    </div>
    ${statsRow(contributions)}
    <div class="card-grid">
${active.map((x) => projectCard(x, { detail: false })).join("\n")}
    </div>
    ${also}
  </section>

  <section class="panel" aria-labelledby="articles-heading">
    <div class="panel-head">
      <h2 id="articles-heading">Selected articles</h2>
      <a class="more" href="${ROOT_PATH}articles/">All ${plural(posts.length, "article")} ${icon("arrowRight")}</a>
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
