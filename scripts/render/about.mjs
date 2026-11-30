/**
 * The About page: a short introduction, the repositories I contribute to,
 * and the stack I run.
 */

import { escapeHtml, inline } from "../lib/markdown.mjs";
import { icon } from "../lib/icons.mjs";
import { site, contributions, ROOT_PATH, linkOf } from "./context.mjs";
import { page, personSchema } from "./layout.mjs";
import { repoRow } from "./components.mjs";

export function aboutPage() {
  const about = site.about || {};

  // Every repository with a merged or open pull request, from data/github.json.
  const repos = contributions.map(repoRow).join("\n");

  const stack = (about.stack || [])
    .map((x) => `      <div><dt>${escapeHtml(x.name)}</dt><dd>${escapeHtml(x.note)}</dd></div>`)
    .join("\n");

  const body = `  <div class="page-head">
    <h1>About</h1>
    ${(about.intro || []).map((t) => `<p class="intro">${inline(escapeHtml(t))}</p>`).join("\n    ")}
  </div>

  <section class="panel" aria-labelledby="repos-heading">
    <div class="panel-head">
      <h2 id="repos-heading">Repositories I contribute to</h2>
      <a class="more" href="${ROOT_PATH}oss/">Pull requests ${icon("arrowRight")}</a>
    </div>
    <ul class="repo-list">
${repos}
    </ul>
  </section>

  <section class="panel" aria-labelledby="stack-heading">
    <div class="panel-head"><h2 id="stack-heading">The stack I run</h2></div>
    <dl class="stack">
${stack}
    </dl>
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
