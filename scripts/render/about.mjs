/**
 * The About page: one paragraph of introduction and the stack I run, as a
 * row of names. Both come from data/profile.json, under "about".
 */

import { escapeHtml, inline } from "../lib/markdown.mjs";
import { site, linkOf } from "./context.mjs";
import { page, personSchema } from "./layout.mjs";

export function aboutPage() {
  const about = site.about || {};

  const stack = (about.stack || []).map((name) => `      <li>${escapeHtml(name)}</li>`).join("\n");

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
