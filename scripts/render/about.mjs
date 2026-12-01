/**
 * The About page: one paragraph of introduction and the stack I run, as a
 * row of names, each with its logo. Both come from data/profile.json, under
 * "about"; the logos are in assets/stack/.
 */

import { escapeHtml, inline } from "../lib/markdown.mjs";
import { site, ROOT_PATH, linkOf } from "./context.mjs";
import { page, personSchema } from "./layout.mjs";

export function aboutPage() {
  const about = site.about || {};

  const stack = (about.stack || [])
    .map((item) => {
      const logo = item.logo ? `<img src="${ROOT_PATH}assets/stack/${item.logo}" alt="" width="16" height="16">` : "";
      return `      <li>${escapeHtml(item.name)}${logo}</li>`;
    })
    .join("\n");

  const body = `  <div class="page-head">
    <h1>About</h1>
    ${(about.intro || []).map((t) => `<p class="intro">${inline(escapeHtml(t))}</p>`).join("\n    ")}
  </div>

  <section class="panel" aria-labelledby="stack-heading">
    <div class="panel-head"><h2 id="stack-heading">The stack I run</h2></div>
    <ul class="stack">
${stack}
    </ul>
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
