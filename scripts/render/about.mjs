/**
 * The About page: one paragraph of introduction, three pieces of work to
 * start with, what I can talk about, the stack I work with (a row of names,
 * each with its logo, linked to the work behind it) and how to reach me.
 * All of it comes from data/profile.json, under "about"; the logos are in
 * assets/stack/.
 */

import { escapeHtml, inline } from "../lib/markdown.mjs";
import { site, ROOT_PATH, linkOf } from "./context.mjs";
import { page, personSchema } from "./layout.mjs";

const panel = (id, title, content) => `  <section class="panel" aria-labelledby="${id}">
    <div class="panel-head"><h2 id="${id}">${title}</h2></div>
${content}
  </section>`;

export function aboutPage() {
  const about = site.about || {};

  const work = (about.work || [])
    .map(
      (item) => `      <li><a class="title" href="${ROOT_PATH}${item.link}">${escapeHtml(item.title)}</a>${item.note ? `<p>${escapeHtml(item.note)}</p>` : ""}</li>`,
    )
    .join("\n");

  const ask = (about.ask || []).map((text) => `      <li>${inline(escapeHtml(text))}</li>`).join("\n");

  const stack = (about.stack || [])
    .map((item) => {
      const logo = item.logo ? `<img src="${ROOT_PATH}assets/stack/${item.logo}" alt="" width="16" height="16">` : "";
      const label = `${escapeHtml(item.name)}${logo}`;
      return `      <li>${item.link ? `<a class="pill" href="${ROOT_PATH}${item.link}">${label}</a>` : `<span class="pill">${label}</span>`}</li>`;
    })
    .join("\n");

  const sections = [
    work ? panel("work-heading", "Start here", `    <ul class="work">\n${work}\n    </ul>`) : "",
    ask ? panel("ask-heading", "Ask me about", `    <ul class="ask">\n${ask}\n    </ul>`) : "",
    stack ? panel("stack-heading", "The stack I work with", `    <ul class="stack">\n${stack}\n    </ul>`) : "",
    about.contact ? panel("contact-heading", "Contact", `    <p class="contact">${inline(escapeHtml(about.contact))}</p>`) : "",
  ].filter(Boolean);

  const body = `  <div class="page-head">
    <h1>About</h1>
    ${(about.intro || []).map((t) => `<p class="intro">${inline(escapeHtml(t))}</p>`).join("\n    ")}
  </div>

${sections.join("\n\n")}`;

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
