/**
 * Builds the site. Uses only Node's standard library — no npm packages,
 * no node_modules, nothing to keep up to date.
 *
 *   node scripts/build.mjs            build published posts
 *   node scripts/build.mjs --drafts   include posts marked draft: true
 *
 * Reads:  posts/*.md, data/profile.json, data/github.json, data/projects.json,
 *         templates/base.html
 * Writes: _site/ — the complete deployable site. Nothing is written outside it,
 *         so a local build never dirties the git working tree.
 */

import { readFile, writeFile, readdir, mkdir, rm, cp } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { buildContributions } from "./lib/contributions.mjs";
import { parseFrontMatter } from "./lib/front-matter.mjs";
import { parseLinkedInUrl } from "./lib/linkedin.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const p = (...s) => path.join(ROOT, ...s);

/** Everything the build produces lands here, and CI uploads this directory as-is. */
const OUT = p("_site");
const out = (...s) => path.join(OUT, ...s);

/**
 * Hand-written files copied verbatim into _site. If you add a file that must be
 * served from the site root, add it here — this list is the deploy list.
 * The Search Console verification file must stay: removing it unverifies the site.
 */
const STATIC_ENTRIES = ["assets", ".nojekyll", "google6271d8b080d938f5.html"];
const INCLUDE_DRAFTS = process.argv.includes("--drafts");

/* ============================ markdown ============================ */

const escapeHtml = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Inline formatting. Input is already HTML-escaped. */
function inline(text) {
  return text
    .replace(/`([^`]+)`/g, (_, c) => `<code>${c}</code>`)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => `<img src="${src}" alt="${alt}" loading="lazy">`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
      const external = /^https?:\/\//.test(href);
      return `<a href="${href}"${external ? ' rel="noopener"' : ""}>${label}</a>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, "<em>$1</em>")
    .replace(/ -- /g, " &mdash; ");
}

/* ---------- tables (GFM pipe syntax) ---------- */

/** The second row of a table: `| :--- | :---: | ---: |`. It must contain a pipe. */
const TABLE_DELIMITER = /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?$/;

function isTable(lines) {
  return lines.length >= 2 && lines.every((l) => l.includes("|")) && TABLE_DELIMITER.test(lines[1].trim());
}

/** `| a | b \| c |` → ["a", "b | c"]. A literal pipe inside a cell is written \|. */
function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replace(/\\\|/g, "|"));
}

function alignmentOf(delimiter) {
  const left = delimiter.startsWith(":");
  const right = delimiter.endsWith(":");
  if (left && right) return "center";
  if (right) return "right";
  if (left) return "left";
  return "";
}

/**
 * Header row, delimiter row, body rows. Alignment comes only from the
 * delimiter row: write ---: for a numeric column, and the stylesheet
 * right-aligns it with tabular figures. The table sits in a scroll
 * container so a wide one never widens the page.
 */
function table(lines) {
  const header = splitRow(lines[0]);
  const aligns = splitRow(lines[1]).map(alignmentOf);
  // GFM rule: every body row has exactly as many cells as the header.
  const rows = lines.slice(2).map((line) => {
    const cells = splitRow(line);
    return header.map((_, i) => cells[i] ?? "");
  });

  const classes = aligns.map((align) => (align === "center" || align === "right" ? `align-${align}` : ""));

  const cell = (tag, text, i) => {
    const cls = classes[i] ? ` class="${classes[i]}"` : "";
    return `<${tag}${cls}>${inline(escapeHtml(text))}</${tag}>`;
  };
  const head = `<tr>${header.map((text, i) => cell("th", text, i)).join("")}</tr>`;
  const body = rows.map((row) => `<tr>${row.map((text, i) => cell("td", text, i)).join("")}</tr>`).join("\n");

  return `<div class="table-wrap" tabindex="0"><table>\n<thead>${head}</thead>\n<tbody>\n${body}\n</tbody>\n</table></div>`;
}

/**
 * A deliberately small Markdown subset: headings (##, ###), paragraphs,
 * bullet and numbered lists, blockquotes, fenced code, rules, images,
 * GFM pipe tables, bold, italic, inline code and links. Raw HTML blocks
 * pass through. Lists do not nest — that limit keeps this readable and
 * predictable.
 */
function markdown(src) {
  const fences = [];

  // Anchor ids for headings, so the contents list and shared links can point
  // at a section. A repeated heading gets -2, -3, … to keep ids unique.
  const usedIds = new Map();
  const headingId = (text) => {
    const base =
      text
        .replace(/`([^`]*)`/g, "$1")
        .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "section";
    const n = (usedIds.get(base) || 0) + 1;
    usedIds.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  };
  let text = src.replace(/\r\n?/g, "\n");
  // A "blank" line that carries invisible trailing whitespace (common after
  // copy-pasting from a browser or word processor) would otherwise defeat the
  // \n{2,} paragraph split below, silently merging separate paragraphs into
  // one. Normalize any whitespace-only line to truly empty first.
  text = text.replace(/^[ \t]+$/gm, "");

  // Pull fenced code out first so nothing else touches it.
  text = text.replace(/```([\w-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const cls = lang ? ` class="language-${lang}"` : "";
    fences.push(`<pre><code${cls}>${escapeHtml(code.replace(/\n$/, ""))}</code></pre>`);
    return `\u0000FENCE${fences.length - 1}\u0000`;
  });

  // HTML comments are notes to self (TODOs, image placeholders). Drop them so
  // they never ship in the page source. Fenced code is already set aside, so
  // a comment shown inside a code sample survives.
  text = text.replace(/<!--[\s\S]*?-->/g, "");

  const html = text
    .split(/\n{2,}/)
    .map((raw) => {
      const block = raw.trim();
      if (!block) return "";

      if (/^\u0000FENCE\d+\u0000$/.test(block)) return block;
      if (/^(---|\*\*\*)$/.test(block)) return "<hr>";
      if (block.startsWith("<")) return block; // raw HTML escape hatch

      const heading = block.match(/^(#{2,4})\s+(.*)$/s);
      if (heading) {
        const level = heading[1].length;
        const text = heading[2].trim();
        return `<h${level} id="${headingId(text)}">${inline(escapeHtml(text))}</h${level}>`;
      }

      const lines = block.split("\n");

      if (isTable(lines)) return table(lines);

      if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
        const items = lines.map((l) => `<li>${inline(escapeHtml(l.replace(/^\s*[-*]\s+/, "")))}</li>`);
        return `<ul>${items.join("")}</ul>`;
      }

      if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) {
        const items = lines.map((l) => `<li>${inline(escapeHtml(l.replace(/^\s*\d+[.)]\s+/, "")))}</li>`);
        return `<ol>${items.join("")}</ol>`;
      }

      if (lines.every((l) => /^\s*>\s?/.test(l))) {
        const inner = lines.map((l) => l.replace(/^\s*>\s?/, "")).join(" ");
        return `<blockquote><p>${inline(escapeHtml(inner))}</p></blockquote>`;
      }

      return `<p>${inline(escapeHtml(lines.join("\n")))}</p>`;
    })
    .filter(Boolean)
    .join("\n");

  return html.replace(/\u0000FENCE(\d+)\u0000/g, (_, i) => fences[Number(i)]);
}

/* ============================ posts ============================ */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function humanDate(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return String(iso);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

async function loadPosts() {
  let files = [];
  try {
    files = (await readdir(p("posts"))).filter((f) => f.endsWith(".md"));
  } catch {
    return [];
  }

  const posts = [];
  for (const file of files) {
    const raw = await readFile(p("posts", file), "utf8");
    const { meta, body } = parseFrontMatter(raw);
    if (meta.draft && !INCLUDE_DRAFTS) continue;
    if (!meta.title) {
      console.warn(`skipped posts/${file}: no title in front matter`);
      continue;
    }
    const slug = meta.slug || file.replace(/\.md$/, "");

    // Any LinkedIn URL shape is accepted and normalized to the feed/update permalink.
    let linkedin = "";
    if (meta.linkedin) {
      const parsed = parseLinkedInUrl(meta.linkedin);
      if (parsed) linkedin = parsed.permalink;
      else console.warn(`posts/${file}: linkedin is not a LinkedIn post URL, ignored`);
    }

    posts.push({
      slug,
      title: meta.title,
      date: meta.date || "1970-01-01",
      updated: meta.updated || "",
      summary: meta.summary || "",
      linkedin,
      series: meta.series || "",
      seriesPart: Number(meta.series_part) || 0,
      featured: meta.featured === true,
      area: meta.area || "",
      draft: Boolean(meta.draft),
      url: `writing/${slug}/`,
      html: markdown(body),
      words: body.split(/\s+/).filter(Boolean).length,
    });
  }
  return posts.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

/* ============================ rendering ============================ */

const site = JSON.parse(await readFile(p("data", "profile.json"), "utf8"));
const base = await readFile(p("templates", "base.html"), "utf8");

let gh = { repos: [], upstream_repos: [], pulls: [] };
try {
  gh = JSON.parse(await readFile(p("data", "github.json"), "utf8"));
} catch {
  console.warn("data/github.json missing — run node scripts/fetch-github.mjs");
}

const projectConfig = JSON.parse(await readFile(p("data", "projects.json"), "utf8"));
const contributions = buildContributions(gh, projectConfig);

const ROOT_PATH = site.baseurl || "/";
const SITE_URL = String(site.siteurl || "").replace(/\/$/, "");
const linkOf = (rel) => `${SITE_URL}/${rel}`.replace(/([^:])\/{2,}/g, "$1/");

/* ---------- structured data (schema.org JSON-LD) ---------- */

/** One stable id for "the person this site is about", so every page points at the same entity. */
const PERSON_ID = `${SITE_URL}/#person`;

/**
 * Tells search engines who this site belongs to. `alternateName` ties the
 * handle to the name, and `sameAs` lists the other profiles that are the
 * same person — together they keep this Vito Lin apart from namesakes.
 */
function personSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    "@id": PERSON_ID,
    name: site.name,
    alternateName: site.handle,
    url: `${SITE_URL}/`,
    jobTitle: site.role,
    description: site.description,
    address: {
      "@type": "PostalAddress",
      addressLocality: site.locality,
      addressCountry: site.country,
    },
    knowsAbout: site.knowsAbout || [],
    sameAs: [site.github, site.linkedin],
  };
}

/** Marks a post as written by the person above. */
function postSchema(post) {
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.summary || post.title,
    datePublished: `${post.date}T00:00:00+08:00`,
    dateModified: `${post.updated || post.date}T00:00:00+08:00`,
    image: linkOf(ogImageOf(post)),
    url: linkOf(post.url),
    mainEntityOfPage: linkOf(post.url),
    author: { "@type": "Person", "@id": PERSON_ID, name: site.name, url: `${SITE_URL}/` },
  };
}

/* ---------- social cards ---------- */

/** Each post gets its own 1200×630 card, rendered by scripts/og-images.mjs. */
const ogImageOf = (post) => `og/${post.slug}.png`;
const OG_CARD_DIR = p(".cache", "og-cards");

/** The HTML that og-images.mjs screenshots. Self-contained: no fonts or files to load. */
function ogCard(post) {
  const series = post.series ? `${escapeHtml(post.series)} · Part ${post.seriesPart}` : "";
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
  body { box-sizing: border-box; padding: 72px 80px; background: #FBFBFA; color: #18181A;
         font-family: -apple-system, "Segoe UI", "Helvetica Neue", "Liberation Sans", Arial, sans-serif;
         display: flex; flex-direction: column; border-left: 14px solid #1F5FBF; }
  .top { font-family: ui-monospace, "SF Mono", Menlo, "DejaVu Sans Mono", monospace; font-size: 24px; color: #5E5E66; letter-spacing: .02em; }
  h1 { margin: auto 0; font-size: ${post.title.length > 60 ? 54 : 64}px; line-height: 1.12; letter-spacing: -.02em; font-weight: 700; }
  .bottom { display: flex; justify-content: space-between; font-size: 26px; color: #5E5E66; }
  .bottom b { color: #18181A; }
</style></head><body>
  <div class="top">${series || "vito-lin-dev.github.io/profile"}</div>
  <h1>${escapeHtml(post.title)}</h1>
  <div class="bottom"><span><b>${escapeHtml(site.name)}</b> · ${escapeHtml(site.role)}</span><span>${humanDate(post.date)}</span></div>
</body></html>
`;
}

/* ---------- LinkedIn drafts ---------- */

/** Drafts are written here, outside _site/, so they are never deployed. */
const LINKEDIN_DRAFT_DIR = p("_linkedin");

/**
 * A starting point for the LinkedIn post, written for every published post that
 * has no `linkedin:` yet. Edit it before posting: the feed rewards a post that
 * stands on its own without the click.
 */
function linkedinDraft(post) {
  const lines = [post.title, "", post.summary || "(write the summary in the post's front matter)", ""];
  if (post.series) lines.push(`Part ${post.seriesPart} of my series "${post.series}".`, "");
  lines.push(`Full write-up: ${linkOf(post.url)}`);
  return lines.join("\n") + "\n";
}

/** Wraps a schema object in its <script> tag. `<` is escaped so the JSON can never close the tag early. */
function jsonLdTag(schema) {
  if (!schema) return "";
  const json = JSON.stringify(schema, null, 2).replace(/</g, "\\u003c");
  return `<script type="application/ld+json">\n${json}\n</script>`;
}

function page({ title, description, body, canonical, ogtype = "website", current = "", schema = null, ogimage = "assets/og-image.png" }) {
  return base
    .replace(/\{\{lang\}\}/g, site.lang || "en")
    .replace(/\{\{title\}\}/g, escapeHtml(title))
    .replace(/\{\{ogtitle\}\}/g, escapeHtml(title))
    .replace(/\{\{description\}\}/g, escapeHtml(description))
    .replace(/\{\{canonical\}\}/g, canonical)
    .replace(/\{\{ogtype\}\}/g, ogtype)
    .replace(/\{\{ogimage\}\}/g, linkOf(ogimage))
    // A post's own card is a wide image; the site-wide fallback is not.
    .replace(/\{\{twittercard\}\}/g, ogimage.startsWith("og/") ? "summary_large_image" : "summary")
    .replace(/\{\{sitename\}\}/g, escapeHtml(site.name))
    .replace(/\{\{name\}\}/g, escapeHtml(site.name))
    .replace(/\{\{root\}\}/g, ROOT_PATH)
    .replace(/\{\{github\}\}/g, site.github)
    .replace(/\{\{linkedin\}\}/g, site.linkedin)
    .replace(/\{\{sourceurl\}\}/g, site.sourceurl || site.github)
    .replace(/\{\{year\}\}/g, String(new Date().getFullYear()))
    .replace(/\{\{navwriting\}\}/g, current === "writing" ? ' aria-current="page"' : "")
    .replace(/\{\{navabout\}\}/g, current === "about" ? ' aria-current="page"' : "")
    .replace(/\{\{navoss\}\}/g, current === "oss" ? ' aria-current="page"' : "")
    // A function replacer, so a "$" inside the JSON is never read as a replacement pattern.
    .replace(/\{\{jsonld\}\}/g, () => jsonLdTag(schema))
    .replace(/\{\{body\}\}/g, body);
}

/** `2026 · 08` — the year-month prefix used in short lists. */
const yearMonth = (iso) => `${String(iso).slice(0, 4)} · ${String(iso).slice(5, 7)}`;
const readingMinutes = (post) => Math.max(1, Math.round(post.words / 220));

function entryList(posts) {
  if (!posts.length) {
    return `    <p class="empty">No posts yet.</p>`;
  }
  const items = posts
    .map(
      (post) => `      <li><a href="${ROOT_PATH}${post.url}"><span class="when">${yearMonth(post.date)}</span><span>${escapeHtml(post.title)}${post.draft ? " (draft)" : ""}</span></a></li>`,
    )
    .join("\n");
  return `    <ul class="post-list">\n${items}\n    </ul>`;
}

/** `25 Oct 2026 · vLLM memory accounting, part 2` */
function postMetaLine(post) {
  const parts = [humanDate(post.date)];
  if (post.series) parts.push(`${escapeHtml(post.series)}, part ${post.seriesPart}`);
  parts.push(`${readingMinutes(post)} min`);
  return parts.join(" · ");
}

/** Title, summary and date: for lists where each post has to earn the click. */
function summaryList(posts, className) {
  const items = posts
    .map(
      (post) => `      <li>
        <a class="title" href="${ROOT_PATH}${post.url}">${escapeHtml(post.title)}${post.draft ? " (draft)" : ""}</a>
        ${post.summary ? `<p class="sum">${escapeHtml(post.summary)}</p>` : ""}
        <p class="meta">${postMetaLine(post)}</p>
      </li>`,
    )
    .join("\n");
  return `    <ul class="${className}">\n${items}\n    </ul>`;
}

/* ---------- open source ---------- */

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const monthOf = (iso) => String(iso || "").slice(0, 7);

/**
 * GitHub's PR search for one project. Falls back to the project's section on
 * /oss/ when some merges happened outside the merge button, because GitHub's
 * is:merged filter cannot see those.
 */
function pullsLink(project, state) {
  if (state === "merged" && !project.githubFilterWorks) return `${ROOT_PATH}oss/#${project.anchor}`;
  const filter = state === "merged" ? "is%3Amerged" : "is%3Aopen+draft%3Afalse";
  return `https://github.com/${project.repo}/pulls?q=is%3Apr+author%3A${site.handle}+${filter}`;
}

function countsLine(project) {
  const parts = [`<a href="${pullsLink(project, "merged")}">${project.merged.length} merged</a>`];
  if (project.inReview.length) parts.push(`<a href="${pullsLink(project, "open")}">${project.inReview.length} in review</a>`);
  return parts.join(" · ");
}

/** "vllm-project/vllm (1 merged), …" — one line for projects that are not featured. */
function projectNames(projects) {
  return projects
    .map((x) => `<a href="${ROOT_PATH}oss/#${x.anchor}">${escapeHtml(x.repo)}</a> (${x.merged.length ? `${x.merged.length} merged` : `${x.inReview.length} in review`})`)
    .join(", ");
}

/** Homepage table of active projects, plus one line each for the rest. */
function homeOpenSource() {
  const active = contributions.filter((x) => x.status === "active");
  const past = contributions.filter((x) => x.status === "past");
  const other = contributions.filter((x) => x.status === "other");

  const countCell = (project, state, list, label) =>
    list.length
      ? `<td class="num" data-label=" ${label}"><a href="${pullsLink(project, state)}">${list.length}</a></td>`
      : `<td class="num zero" data-label=" ${label}">–</td>`;

  const rows = active
    .map(
      (x) => `        <tr>
          <td><a href="${x.url}" rel="noopener">${escapeHtml(x.repo.split("/")[1])}</a><span class="sub">${escapeHtml(x.what)}</span></td>
          <td>${escapeHtml(x.mine)}</td>
          ${countCell(x, "merged", x.merged, "merged")}
          ${countCell(x, "open", x.inReview, "in review")}
        </tr>`,
    )
    .join("\n");

  const extra = [];
  if (other.length) extra.push(`Also contributed to ${projectNames(other)}.`);
  if (past.length) extra.push(`Earlier: ${projectNames(past)}.`);

  return `    <table class="oss-table">
      <thead><tr><th>Project</th><th>What I work on</th><th class="num">Merged</th><th class="num">In review</th></tr></thead>
      <tbody>
${rows}
      </tbody>
    </table>
    <p class="more">${extra.join(" ")} <a href="${ROOT_PATH}oss/">All pull requests &rarr;</a></p>`;
}

function pullItem(pull, date) {
  const via =
    pull.merged_via === "commit" && pull.merge_commit
      ? ` <span class="via">merged by <a href="${pull.merge_commit}" rel="noopener">commit</a></span>`
      : "";
  return `          <li><span class="when">${monthOf(date)}</span><span><a href="${pull.url}" rel="noopener">${escapeHtml(pull.title)}</a> <span class="num">#${pull.number}</span>${via}</span></li>`;
}

function ossSection(project) {
  const list = (label, pulls, dateOf) =>
    pulls.length
      ? `        <h4 class="label">${label}</h4>\n        <ul class="pr-list">\n${pulls.map((x) => pullItem(x, dateOf(x))).join("\n")}\n        </ul>`
      : "";
  return `      <section class="oss-project" id="${project.anchor}">
        <h3><a href="${project.url}" rel="noopener">${escapeHtml(project.repo)}</a></h3>
        ${project.what ? `<p class="oss-what">${escapeHtml(project.what)}</p>` : ""}
        ${project.mine ? `<p class="oss-mine">${escapeHtml(project.mine)}</p>` : ""}
        <p class="oss-count">${countsLine(project)}</p>
${list("Merged", project.merged, (x) => x.merged_at)}
${list("In review", project.inReview, (x) => x.created_at)}
      </section>`;
}

/* ---------- pages ---------- */

function homePage(posts) {
  const featured = posts.filter((x) => x.featured);
  const selected = featured.length ? featured : posts.slice(0, 3);

  const body = `    <div class="home-grid">
    <aside class="id-card">
      <h1 class="page-title">${escapeHtml(site.name)} <span class="handle">(${escapeHtml(site.handle)})</span></h1>
      <p class="role">${escapeHtml(site.role)} · ${escapeHtml(site.locality)}</p>
      <p class="lede">${escapeHtml(site.lede)}</p>
      <ul class="id-links">
        <li><a href="${site.github}" rel="me">github/${escapeHtml(site.handle)}</a></li>
        <li><a href="${site.linkedin}" rel="me">linkedin/${escapeHtml(site.handle)}</a></li>
        <li><a href="${ROOT_PATH}feed.xml">rss</a></li>
      </ul>
    </aside>

    <div class="home-main">
    <section>
    <h2 class="label"><a href="${ROOT_PATH}oss/">Upstream work</a></h2>
${homeOpenSource()}
    </section>

    <section>
    <h2 class="label">Selected writing</h2>
${summaryList(selected, "featured")}
    </section>

    <section>
    <h2 class="label"><a href="${ROOT_PATH}writing/">Recent</a></h2>
${entryList(posts.slice(0, 6))}
    <p class="more"><a href="${ROOT_PATH}writing/">All ${plural(posts.length, "post")} &rarr;</a></p>
    </section>
    </div>
    </div>`;

  return page({
    title: `${site.name} (${site.handle}) — ${site.role}`,
    description: site.description,
    canonical: `${SITE_URL}/`,
    ogtype: "profile",
    schema: personSchema(),
    body,
  });
}

function writingIndexPage(posts) {
  const years = [...new Set(posts.map((x) => String(x.date).slice(0, 4)))];
  const sections = years
    .map((year) => `    <h2 class="label year">${year}</h2>\n${summaryList(posts.filter((x) => String(x.date).startsWith(year)), "archive")}`)
    .join("\n");

  const body = `    <div class="narrow">
    <h1 class="page-title">Writing</h1>
    <p class="intro">Investigations into LLM serving, GPU platforms and the systems underneath, plus notes on the papers behind them.</p>
${sections || entryList(posts)}
    </div>`;

  return page({
    title: `Writing — ${site.name}`,
    description: `Paper notes and essays by ${site.name} (${site.handle}) on ${site.focus}.`,
    canonical: linkOf("writing/"),
    current: "writing",
    body,
  });
}

function seriesOf(post, posts) {
  if (!post.series) return [];
  return posts.filter((x) => x.series === post.series).sort((a, b) => a.seriesPart - b.seriesPart);
}

/** Contents box shown at the top of every post in a series. */
function seriesBox(post, parts) {
  if (!parts.length) return "";
  const items = parts
    .map((x) =>
      x === post
        ? `<li aria-current="page">${escapeHtml(x.title)}</li>`
        : `<li><a href="${ROOT_PATH}${x.url}">${escapeHtml(x.title)}</a></li>`,
    )
    .join("");
  return `<nav class="series" aria-label="Series">
        <p class="series-name">Series · ${escapeHtml(post.series)} · part ${post.seriesPart} of ${parts.length}</p>
        <ol>${items}</ol>
      </nav>`;
}

/** Previous / next links at the end of a series post. */
function seriesPager(post, parts) {
  const i = parts.indexOf(post);
  if (i < 0) return "";
  const prev = parts[i - 1];
  const next = parts[i + 1];
  if (!prev && !next) return "";
  return `<nav class="series-pager" aria-label="Series navigation">
        ${prev ? `<a class="prev" href="${ROOT_PATH}${prev.url}"><span>Previous</span>${escapeHtml(prev.title)}</a>` : "<span></span>"}
        ${next ? `<a class="next" href="${ROOT_PATH}${next.url}"><span>Next</span>${escapeHtml(next.title)}</a>` : "<span></span>"}
      </nav>`;
}

/** Contents built from the post's h2 headings. Short posts get none. */
function tableOfContents(post) {
  const headings = [...post.html.matchAll(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g)];
  if (headings.length < 3) return "";
  return `<ol>${headings.map((m) => `<li><a href="#${m[1]}">${m[2]}</a></li>`).join("")}</ol>`;
}

function postPage(post, posts) {
  const meta = [`<time datetime="${post.date}">${humanDate(post.date)}</time>`, `${readingMinutes(post)} min read`];
  if (post.updated) meta.push(`updated <time datetime="${post.updated}">${humanDate(post.updated)}</time>`);
  if (post.linkedin) meta.push(`<a href="${post.linkedin}" rel="noopener">Discussion on LinkedIn</a>`);
  const parts = seriesOf(post, posts);
  const toc = tableOfContents(post);

  const article = `<article class="article">
      <h1>${escapeHtml(post.title)}</h1>
      <p class="meta">${meta.join(" · ")}</p>
      ${seriesBox(post, parts)}
      ${toc ? `<details class="toc-inline"><summary>Contents</summary>${toc}</details>` : ""}
      <div class="prose">
${post.html}
      </div>
      ${seriesPager(post, parts)}
      <footer class="post-foot">
        <p>Written by <a href="${ROOT_PATH}about/">${escapeHtml(site.name)}</a>. Corrections welcome on <a href="${site.linkedin}">LinkedIn</a> or <a href="${site.github}">GitHub</a>.</p>
        <p><a href="${ROOT_PATH}writing/">&larr; All writing</a></p>
      </footer>
    </article>`;

  const body = `    <div class="post-grid${toc ? " has-toc" : ""}">
      ${toc ? `<nav class="toc-side" aria-label="Contents"><p class="label">Contents</p>${toc}</nav>` : ""}
      ${article}
    </div>`;

  return page({
    title: `${post.title} — ${site.name}`,
    description: post.summary || `${post.title} by ${site.name}.`,
    canonical: linkOf(post.url),
    ogtype: "article",
    ogimage: ogImageOf(post),
    current: "writing",
    schema: postSchema(post),
    body,
  });
}

function ossPage() {
  const groups = [
    ["Current", contributions.filter((x) => x.status === "active")],
    ["Earlier", contributions.filter((x) => x.status === "past")],
    ["Other contributions", contributions.filter((x) => x.status === "other")],
  ].filter(([, list]) => list.length);

  const totalMerged = contributions.reduce((n, x) => n + x.merged.length, 0);
  const totalReview = contributions.reduce((n, x) => n + x.inReview.length, 0);

  const body = `    <div class="narrow">
    <h1 class="page-title">Open source</h1>
    <p class="intro">Pull requests I have opened on projects I don't maintain: ${plural(totalMerged, "merged pull request")} and ${totalReview} in review across ${plural(contributions.length, "project")}. Updated daily from GitHub. Closed pull requests that were not merged are left out.</p>
${groups.map(([label, list]) => `    <section class="group">\n      <h2 class="label">${label}</h2>\n${list.map(ossSection).join("\n")}\n    </section>`).join("\n")}
    </div>`;

  return page({
    title: `Open source — ${site.name} (${site.handle})`,
    description: `Upstream pull requests by ${site.name} (${site.handle}) to ${contributions.slice(0, 3).map((x) => x.repo).join(", ")} and other projects.`,
    canonical: linkOf("oss/"),
    current: "oss",
    body,
  });
}

/* ---------- about ---------- */

/** How many items of each kind of evidence an area shows before deferring to /oss/ and /writing/. */
const EVIDENCE_LIMITS = { merged: 5, posts: 4, review: 2 };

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

  const pr = (kind, x) =>
    `<li><span class="kind">${kind}</span><span><a href="${x.url}" rel="noopener">${escapeHtml(x.title)}</a> <span class="num">${escapeHtml(x.repo.split("/")[1])}#${x.number}</span></span></li>`;
  const post = (x) => `<li><span class="kind">post</span><span><a href="${ROOT_PATH}${x.url}">${escapeHtml(x.title)}</a></span></li>`;

  const items = [
    ...merged.slice(0, EVIDENCE_LIMITS.merged).map((x) => pr("merged", x)),
    ...tagged.slice(0, EVIDENCE_LIMITS.posts).map(post),
    ...review.slice(0, EVIDENCE_LIMITS.review).map((x) => pr("review", x)),
  ];

  const more = [];
  if (merged.length > EVIDENCE_LIMITS.merged || review.length > EVIDENCE_LIMITS.review) {
    more.push(`<a href="${ROOT_PATH}oss/">all pull requests</a>`);
  }
  if (tagged.length > EVIDENCE_LIMITS.posts) more.push(`<a href="${ROOT_PATH}writing/">${tagged.length - EVIDENCE_LIMITS.posts} more posts</a>`);
  if (more.length) items.push(`<li><span class="kind"></span><span>See ${more.join(" and ")}.</span></li>`);

  return items.length ? `<ul class="evidence">\n          ${items.join("\n          ")}\n        </ul>` : "";
}

function aboutPage(posts) {
  const about = site.about || {};
  const areas = (about.areas || [])
    .map(
      (area) => `      <section class="area" id="${area.id}">
        <h3>${escapeHtml(area.title)}</h3>
        <p class="knows">${escapeHtml(area.knows)}</p>
        ${areaEvidence(area, posts)}
      </section>`,
    )
    .join("\n");

  const totalMerged = contributions.reduce((n, x) => n + x.merged.length, 0);
  const totalReview = contributions.reduce((n, x) => n + x.inReview.length, 0);
  const upstream = contributions
    .filter((x) => x.merged.length)
    .map((x) => `      <li><a href="${ROOT_PATH}oss/#${x.anchor}">${escapeHtml(x.repo)}</a><span class="sep">—</span>${x.merged.length} merged${x.inReview.length ? `, ${x.inReview.length} in review` : ""}</li>`)
    .join("\n");

  const links = (site.links || [])
    .map((l) => `      <li><a href="${l.url}" rel="me noopener">${escapeHtml(l.label)}</a><span class="sep">—</span>${escapeHtml(l.note || "")}</li>`)
    .join("\n");

  const body = `    <div class="narrow">
    <h1 class="page-title">About</h1>
    <div class="prose">
      ${(about.intro || []).map((t) => `<p>${inline(escapeHtml(t))}</p>`).join("\n      ")}
    </div>

    <section>
    <h2 class="label">What I work on</h2>
    <div class="about-areas">
${areas}
    </div>
    </section>

    <section>
    <h2 class="label"><a href="${ROOT_PATH}oss/">Upstream contributions</a></h2>
    <p class="intro">${plural(totalMerged, "merged pull request")} and ${totalReview} in review across ${plural(contributions.length, "project")}.</p>
    <ul class="plain-list">
${upstream}
    </ul>
    </section>

    <section>
    <h2 class="label">Elsewhere</h2>
    <ul class="plain-list">
${links}
    </ul>
    </section>
    </div>`;

  return page({
    title: `About — ${site.name} (${site.handle})`,
    description: site.description,
    canonical: linkOf("about/"),
    current: "about",
    schema: personSchema(),
    body,
  });
}

function notFoundPage() {
  const body = `    <div class="narrow">
    <h1 class="page-title">That page isn't here.</h1>
    <p class="intro">The link may be out of date. <a href="${ROOT_PATH}writing/">Browse the writing</a> or start from the <a href="${ROOT_PATH}">homepage</a>.</p>
    </div>`;
  return page({ title: `Not found — ${site.name}`, description: "Page not found.", canonical: linkOf("404.html"), body });
}

function feed(posts) {
  const items = posts
    .slice(0, 20)
    .map(
      (post) => `    <item>
      <title>${escapeHtml(post.title)}</title>
      <link>${linkOf(post.url)}</link>
      <guid isPermaLink="true">${linkOf(post.url)}</guid>
      <pubDate>${new Date(`${post.date}T09:00:00Z`).toUTCString()}</pubDate>
      <description>${escapeHtml(post.summary || post.title)}</description>
    </item>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeHtml(site.name)}</title>
    <link>${SITE_URL}/</link>
    <atom:link href="${linkOf("feed.xml")}" rel="self" type="application/rss+xml"/>
    <description>${escapeHtml(site.description)}</description>
    <language>${site.lang || "en"}</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>
`;
}

/* ============================ write it out ============================ */

const posts = await loadPosts();

await rm(OUT, { recursive: true, force: true });
await mkdir(out("writing"), { recursive: true });
await mkdir(out("about"), { recursive: true });
await mkdir(out("oss"), { recursive: true });

for (const entry of STATIC_ENTRIES) {
  await cp(p(entry), out(entry), { recursive: true });
}

await writeFile(out("index.html"), homePage(posts));
await writeFile(out("writing", "index.html"), writingIndexPage(posts));
await writeFile(out("about", "index.html"), aboutPage(posts));
await writeFile(out("oss", "index.html"), ossPage());
await writeFile(out("404.html"), notFoundPage());
await writeFile(out("feed.xml"), feed(posts));

await rm(OG_CARD_DIR, { recursive: true, force: true });
await mkdir(OG_CARD_DIR, { recursive: true });
await rm(LINKEDIN_DRAFT_DIR, { recursive: true, force: true });
const pendingLinkedIn = [];

for (const post of posts) {
  await mkdir(out("writing", post.slug), { recursive: true });
  await writeFile(out("writing", post.slug, "index.html"), postPage(post, posts));
  await writeFile(path.join(OG_CARD_DIR, `${post.slug}.html`), ogCard(post));

  if (!post.linkedin && !post.draft) {
    await mkdir(LINKEDIN_DRAFT_DIR, { recursive: true });
    await writeFile(path.join(LINKEDIN_DRAFT_DIR, `${post.slug}.txt`), linkedinDraft(post));
    pendingLinkedIn.push(post.slug);
  }
}

// <lastmod> tells crawlers which pages changed. Posts use their own date;
// the home and writing pages change whenever the newest post does.
const newestPostDate = posts.length ? posts[0].date : "";
const sitemapEntries = [
  { url: `${SITE_URL}/`, lastmod: newestPostDate },
  { url: linkOf("writing/"), lastmod: newestPostDate },
  { url: linkOf("about/"), lastmod: "" },
  // The open-source page changes whenever a pull request is merged or opened.
  { url: linkOf("oss/"), lastmod: contributions.map((x) => x.latest).sort().at(-1)?.slice(0, 10) || "" },
  ...posts.map((post) => ({ url: linkOf(post.url), lastmod: post.updated || post.date })),
];
const sitemap = sitemapEntries
  .map(({ url, lastmod }) => {
    const lastmodTag = lastmod ? `<lastmod>${lastmod}</lastmod>` : "";
    return `  <url><loc>${url}</loc>${lastmodTag}</url>`;
  })
  .join("\n");
await writeFile(
  out("sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap}\n</urlset>\n`,
);

console.log(
  `Built ${posts.length} post${posts.length === 1 ? "" : "s"}${INCLUDE_DRAFTS ? " (drafts included)" : ""}, ` +
    `${contributions.length} upstream projects, ` +
    `${contributions.reduce((n, x) => n + x.merged.length, 0)} merged and ` +
    `${contributions.reduce((n, x) => n + x.inReview.length, 0)} in-review pull requests.`,
);
if (pendingLinkedIn.length) {
  console.log(`LinkedIn drafts for posts not yet shared: ${pendingLinkedIn.map((slug) => `_linkedin/${slug}.txt`).join(", ")}`);
}
console.log("Social cards: run node scripts/og-images.mjs to render them into _site/og/.");
