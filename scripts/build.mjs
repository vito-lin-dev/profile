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
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { buildContributions, prUrlsOf } from "./lib/contributions.mjs";
import { parseFrontMatter } from "./lib/front-matter.mjs";
import { parseLinkedInUrl } from "./lib/linkedin.mjs";
import { icon } from "./lib/icons.mjs";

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

/** The `prs:` front matter as a list of URLs; anything else is reported and dropped. */
function postPrs(value, file) {
  const { urls, invalid } = prUrlsOf(value);
  invalid.forEach((x) => console.warn(`posts/${file}: "${x}" in prs is not a GitHub pull request URL`));
  return urls;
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
      // Original investigations are the default; paper and learning notes say kind: note.
      kind: meta.kind === "note" ? "note" : "investigation",
      prs: postPrs(meta.prs, file),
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

/** Every pull request we have data for, by URL: mine, plus others' that posts discuss. */
const PULLS_BY_URL = new Map([
  ...(gh.pulls || []).map((x) => [x.url, { ...x, mine: true }]),
  ...(gh.referenced_pulls || []).map((x) => [x.url, { ...x, mine: false }]),
]);

/** Org logos downloaded by fetch-github.mjs; projects without one get a letter badge. */
const AVATARS = new Set(await readdir(p("data", "avatars")).catch(() => []));

/**
 * Changes whenever style.css changes. The stylesheet URL carries it
 * (style.css?v=…), so browsers fetch the new design instead of pairing new
 * HTML with a cached old stylesheet.
 */
const CSS_VERSION = createHash("sha256").update(await readFile(p("assets", "style.css"))).digest("hex").slice(0, 10);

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
  body { box-sizing: border-box; padding: 72px 84px; background: #0e1116; color: #e6e9ee;
         font-family: -apple-system, "Segoe UI", "Helvetica Neue", "Liberation Sans", Arial, sans-serif;
         display: flex; flex-direction: column; border-top: 10px solid #8ab4f8; }
  .top { font-family: ui-monospace, "SF Mono", Menlo, "DejaVu Sans Mono", monospace; font-size: 24px; color: #a7b0bd; letter-spacing: .04em; }
  h1 { margin: auto 0; font-size: ${post.title.length > 60 ? 56 : 66}px; line-height: 1.14; letter-spacing: -.02em; font-weight: 700; }
  .bottom { display: flex; justify-content: space-between; font-size: 26px; color: #a7b0bd; }
  .bottom b { color: #e6e9ee; }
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

function page({ title, description, body, canonical, ogtype = "website", current = "", schema = null, ogimage = "assets/og-image.png", narrow = false }) {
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
    .replace(/\{\{cssversion\}\}/g, CSS_VERSION)
    .replace(/\{\{mainclass\}\}/g, narrow ? " narrow" : "")
    // {{icon:github}} or {{icon:github:GitHub}} — the optional part is the accessible label.
    .replace(/\{\{icon:(\w+)(?::([^}]+))?\}\}/g, (_, name, label) => icon(name, label || ""))
    .replace(/\{\{navwriting\}\}/g, current === "writing" ? ' aria-current="page"' : "")
    .replace(/\{\{navabout\}\}/g, current === "about" ? ' aria-current="page"' : "")
    .replace(/\{\{navoss\}\}/g, current === "oss" ? ' aria-current="page"' : "")
    // A function replacer, so a "$" inside the JSON is never read as a replacement pattern.
    .replace(/\{\{jsonld\}\}/g, () => jsonLdTag(schema))
    .replace(/\{\{body\}\}/g, body);
}

/* ---------- small shared pieces ---------- */

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const fmt = (n) => Number(n || 0).toLocaleString("en-US");
/** 97815 → "97.8k" */
const compact = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "")}k` : String(n));
const readingMinutes = (post) => Math.max(1, Math.round(post.words / 220));

/** The org logo saved by fetch-github.mjs, or a letter badge when there is none. */
function avatar(owner, size = "") {
  const file = `${owner.toLowerCase()}.png`;
  const cls = `avatar${size ? ` ${size}` : ""}`;
  if (AVATARS.has(file)) {
    return `<img class="${cls}" src="${ROOT_PATH}assets/avatars/${file}" alt="" width="96" height="96" loading="lazy">`;
  }
  return `<span class="${cls} letter" aria-hidden="true">${escapeHtml(owner.slice(0, 1).toUpperCase())}</span>`;
}

/** `+1,234 −56 ■■■■□` — lines added and removed, with GitHub's five-square bar. */
function diffStat(additions, deletions) {
  if (!additions && !deletions) return "";
  const total = additions + deletions;
  const green = Math.round((additions / total) * 5);
  const red = Math.min(5 - green, Math.round((deletions / total) * 5));
  const squares = [...Array(5)].map((_, i) => `<i class="${i < green ? "a" : i < green + red ? "d" : ""}"></i>`).join("");
  return `<span class="diff" title="${fmt(additions)} lines added, ${fmt(deletions)} removed"><span class="add${additions ? "" : " zero"}">+${fmt(additions)}</span><span class="del${deletions ? "" : " zero"}">&minus;${fmt(deletions)}</span><span class="diffbar" aria-hidden="true">${squares}</span></span>`;
}

function stateBadges(project) {
  const parts = [];
  if (project.merged.length) parts.push(`<span class="badge merged">${icon("merge")}${project.merged.length} merged</span>`);
  if (project.inReview.length) parts.push(`<span class="badge open">${icon("pullRequest")}${project.inReview.length} in review</span>`);
  return parts.join("");
}

const projectUrl = (project) => `${ROOT_PATH}oss/${project.anchor}/`;

/**
 * One project as a clickable card. The homepage shows the short version
 * (what the project is); /oss/ adds what I work on there.
 */
function projectCard(project, { detail = true } = {}) {
  return `        <a class="card" href="${projectUrl(project)}">
          <span class="card-top">${avatar(project.owner)}<span><span class="card-title">${escapeHtml(project.repo)}</span>${project.what ? `<span class="card-sub">${escapeHtml(project.what)}</span>` : ""}</span></span>
          ${detail && project.mine ? `<p class="card-text">${escapeHtml(project.mine)}</p>` : ""}
          <span class="card-foot">
            <span class="card-row">${stateBadges(project)}</span>
            <span class="card-row">${diffStat(project.additions, project.deletions)}${project.stars ? `<span class="stars" title="GitHub stars">&#9733; ${compact(project.stars)}</span>` : ""}</span>
          </span>
        </a>`;
}

/** Totals for a set of projects, as a row of figures. */
function statsRow(projects, { files = false } = {}) {
  const sum = (key) => projects.reduce((n, x) => n + (Array.isArray(x[key]) ? x[key].length : x[key] || 0), 0);
  const cells = [
    `<div class="stat merged"><dt>Merged</dt><dd>${icon("merge")}${sum("merged")}</dd></div>`,
    `<div class="stat open"><dt>In review</dt><dd>${icon("pullRequest")}${sum("inReview")}</dd></div>`,
  ];
  // Diff sizes come from fetch-github.mjs; leave the cell out until they exist.
  if (sum("additions") || sum("deletions")) {
    cells.push(`<div class="stat"><dt>Lines merged</dt><dd><span class="add">+${fmt(sum("additions"))}</span><span class="slash">/</span><span class="del">&minus;${fmt(sum("deletions"))}</span></dd></div>`);
  }
  if (files && sum("files")) cells.push(`<div class="stat"><dt>Files changed</dt><dd>${fmt(sum("files"))}</dd></div>`);
  if (projects.length > 1) cells.push(`<div class="stat"><dt>Projects</dt><dd>${projects.length}</dd></div>`);
  return `<dl class="stats">${cells.join("")}</dl>`;
}

/** `25 Oct 2026 · vLLM memory accounting, part 2 · 10 min` */
function postMetaLine(post) {
  const parts = [humanDate(post.date)];
  if (post.series) parts.push(`${escapeHtml(post.series)}, part ${post.seriesPart}`);
  parts.push(`${readingMinutes(post)} min read`);
  return parts.join(" · ");
}

function postCard(post) {
  return `        <a class="post-card" href="${ROOT_PATH}${post.url}">
          <h3>${escapeHtml(post.title)}${post.draft ? " (draft)" : ""}</h3>
          ${post.summary ? `<p>${escapeHtml(post.summary)}</p>` : ""}
          <p class="meta">${postMetaLine(post)}</p>
        </a>`;
}

/* ---------- homepage ---------- */

function homePage(posts) {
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
    <div class="actions">
      <a class="button" href="${site.github}" rel="me">${icon("github")}GitHub</a>
      <a class="button" href="${site.linkedin}" rel="me">${icon("linkedin")}LinkedIn</a>
      <a class="button" href="${ROOT_PATH}about/">${icon("person")}About me</a>
    </div>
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

  <section class="panel" aria-labelledby="writing-heading">
    <div class="panel-head">
      <h2 id="writing-heading">Selected writing</h2>
      <a class="more" href="${ROOT_PATH}writing/">All ${plural(posts.length, "post")} ${icon("arrowRight")}</a>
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

/* ---------- writing ---------- */

/** Posts as rows. `summaries: false` gives the compact list used for Notes. */
function archiveList(posts, { summaries = true } = {}) {
  const items = posts
    .map(
      (post) => `      <li><a href="${ROOT_PATH}${post.url}">
        <span class="title">${escapeHtml(post.title)}${post.draft ? " (draft)" : ""}</span>
        ${summaries && post.summary ? `<span class="sum">${escapeHtml(post.summary)}</span>` : ""}
        <span class="meta">${postMetaLine(post)}</span>
      </a></li>`,
    )
    .join("\n");
  return `    <ul class="archive">\n${items}\n    </ul>`;
}

function writingIndexPage(posts) {
  const investigations = posts.filter((x) => x.kind === "investigation");
  const notes = posts.filter((x) => x.kind === "note");

  // Notes are many and short, so they are grouped by year inside their panel.
  const notesByYear = [...new Set(notes.map((x) => String(x.date).slice(0, 4)))]
    .map((year) => `    <p class="label year">${year}</p>\n${archiveList(notes.filter((x) => String(x.date).startsWith(year)), { summaries: false })}`)
    .join("\n");

  const panel = (title, note, inner) => `  <section class="panel">
    <div class="panel-head"><h2>${title}</h2><span class="panel-note">${note}</span></div>
${inner}
  </section>`;

  const sections = [
    investigations.length ? panel("Investigations", "Problems I traced to the root, with measurements and the upstream fix.", archiveList(investigations)) : "",
    notes.length ? panel("Notes", "Paper notes and what I learned along the way.", notesByYear) : "",
  ].filter(Boolean);

  const body = `  <div class="page-head">
    <h1>Writing</h1>
    <p class="intro">Investigations into LLM serving, GPU platforms and the systems underneath, and notes on the papers behind them.</p>
  </div>

${sections.join("\n\n") || `  <p class="empty">No posts yet.</p>`}`;

  return page({
    title: `Writing — ${site.name}`,
    description: `Paper notes and essays by ${site.name} (${site.handle}) on ${site.focus}.`,
    canonical: linkOf("writing/"),
    narrow: true,
    current: "writing",
    body,
  });
}

/* ---------- posts ---------- */

/** The posts of one series, in reading order. */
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
        <p class="label">Series · ${escapeHtml(post.series)} · part ${post.seriesPart} of ${parts.length}</p>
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
        ${prev ? `<a class="prev" href="${ROOT_PATH}${prev.url}"><span>Previous</span>${escapeHtml(prev.title)}</a>` : ""}
        ${next ? `<a class="next" href="${ROOT_PATH}${next.url}"><span>Next</span>${escapeHtml(next.title)}</a>` : ""}
      </nav>`;
}

/**
 * "Pull requests in this post": each PR the post lists in `prs:`, with its
 * live status and size from data/github.json. Other people's PRs show their
 * author, so it is always clear which work is mine.
 */
function relatedPulls(post) {
  if (!post.prs.length) return "";
  const rows = post.prs.map((url) => {
    const pr = PULLS_BY_URL.get(url);
    const [, repo, number] = url.match(/github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/);
    if (!pr) {
      // fetch-github.mjs has not run since the URL was added; CI fills this in.
      return `<li><span class="state">${icon("pullRequest")}</span><div class="body"><a class="title" href="${url}" rel="noopener">${escapeHtml(repo)}#${number}</a></div></li>`;
    }
    const state = pr.state === "merged" ? "merged" : pr.state === "open" ? "open" : "closed";
    const stateIcon = { merged: icon("merge", "Merged"), open: icon("pullRequest", "Open"), closed: icon("pullRequestClosed", "Closed") }[state];
    const who = pr.mine ? "mine" : pr.author ? `by ${escapeHtml(pr.author)}` : "";
    const meta = [`<span>${escapeHtml(repo.split("/")[1])}#${number}</span>`, `<span>${state === "open" && pr.draft ? "draft" : state}</span>`];
    if (who) meta.push(`<span>${who}</span>`);
    const diff = diffStat(pr.additions || 0, pr.deletions || 0);
    if (diff) meta.push(diff);
    return `<li><span class="state ${state}">${stateIcon}</span><div class="body"><a class="title" href="${url}" rel="noopener">${escapeHtml(pr.title)}</a><div class="meta">${meta.join("")}</div></div></li>`;
  });
  return `<aside class="related-prs" aria-label="Pull requests in this post">
        <p class="label">Pull requests in this post</p>
        <ul class="pr-list compact">${rows.join("")}</ul>
      </aside>`;
}

/** Contents built from the post's h2 headings. Short posts get none. */
function tableOfContents(post) {
  const headings = [...post.html.matchAll(/<h2 id="([^"]+)">([\s\S]*?)<\/h2>/g)];
  if (headings.length < 3) return "";
  return `<ol>${headings.map((m) => `<li><a href="#${m[1]}">${m[2]}</a></li>`).join("")}</ol>`;
}

function postPage(post, posts) {
  const meta = [`<time datetime="${post.date}">${humanDate(post.date)}</time>`, `<span>${readingMinutes(post)} min read</span>`];
  if (post.updated) meta.push(`<span>updated <time datetime="${post.updated}">${humanDate(post.updated)}</time></span>`);
  if (post.linkedin) meta.push(`<a href="${post.linkedin}" rel="noopener">Discussion on LinkedIn</a>`);
  const parts = seriesOf(post, posts);
  const toc = tableOfContents(post);

  const article = `<article class="article">
      <h1>${escapeHtml(post.title)}</h1>
      <p class="meta">${meta.join("")}</p>
      ${seriesBox(post, parts)}
      ${relatedPulls(post)}
      ${toc ? `<details class="toc-inline"><summary>Contents</summary>${toc}</details>` : ""}
      <div class="prose">
${post.html}
      </div>
      ${seriesPager(post, parts)}
      <footer class="post-foot">
        <p>Written by <a href="${ROOT_PATH}about/">${escapeHtml(site.name)}</a>. Corrections are welcome on <a href="${site.linkedin}">LinkedIn</a> or <a href="${site.github}">GitHub</a>.</p>
        <p><a href="${ROOT_PATH}writing/">${icon("arrowLeft")}All writing</a></p>
      </footer>
    </article>`;

  const body = `  <div class="post-grid${toc ? " has-toc" : ""}">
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

/* ---------- open source ---------- */

function ossPage() {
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
    <div class="panel-head"><h2>${label}</h2>${note ? `<span class="label">${note}</span>` : ""}</div>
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

function projectPage(project) {
  const pullsOnGitHub = `https://github.com/${project.repo}/pulls?q=is%3Apr+author%3A${site.handle}`;
  const list = (title, pulls, state) =>
    pulls.length
      ? `  <section class="panel">
    <div class="panel-head"><h2>${title}</h2><span class="label">${pulls.length}</span></div>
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

/* ---------- about ---------- */

/** How many items of each kind of evidence an area shows before deferring to /oss/ and /writing/. */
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
  if (tagged.length > EVIDENCE_LIMITS.posts) more.push(`<a href="${ROOT_PATH}writing/">${plural(tagged.length - EVIDENCE_LIMITS.posts, "more post")}</a>`);
  if (more.length) items.push(`<li><span class="kind">${icon("arrowRight")}</span><span class="see">See ${more.join(", ")}.</span></li>`);

  return items.length ? `<ul class="evidence">\n          ${items.join("\n          ")}\n        </ul>` : "";
}

function aboutPage(posts) {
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

  const linkIcons = { GitHub: "github", LinkedIn: "linkedin", RSS: "rss" };
  const links = (site.links || [])
    .map(
      (l) => `      <li><a href="${l.url}" rel="me noopener">${linkIcons[l.label] ? icon(linkIcons[l.label]) : ""}${escapeHtml(l.label)}</a><span class="note">${escapeHtml(l.note || "")}</span></li>`,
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
  </section>

  <section class="panel">
    <div class="panel-head">
      <h2>Upstream contributions</h2>
      <a class="more" href="${ROOT_PATH}oss/">All contributions ${icon("arrowRight")}</a>
    </div>
    ${statsRow(contributions)}
  </section>

  <section class="panel">
    <div class="panel-head"><h2>Elsewhere</h2></div>
    <ul class="link-list">
${links}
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

function notFoundPage() {
  const body = `  <div class="page-head">
    <h1>That page isn't here.</h1>
    <p class="intro">The link may be out of date. <a href="${ROOT_PATH}writing/">Browse the writing</a> or start from the <a href="${ROOT_PATH}">homepage</a>.</p>
  </div>`;
  return page({ title: `Not found — ${site.name}`, description: "Page not found.", canonical: linkOf("404.html"), narrow: true, body });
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
if (AVATARS.size) await cp(p("data", "avatars"), out("assets", "avatars"), { recursive: true });

await writeFile(out("index.html"), homePage(posts));
await writeFile(out("writing", "index.html"), writingIndexPage(posts));
await writeFile(out("about", "index.html"), aboutPage(posts));
await writeFile(out("oss", "index.html"), ossPage());
for (const project of contributions) {
  await mkdir(out("oss", project.anchor), { recursive: true });
  await writeFile(out("oss", project.anchor, "index.html"), projectPage(project));
}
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
  ...contributions.map((x) => ({ url: linkOf(`oss/${x.anchor}/`), lastmod: x.latest.slice(0, 10) })),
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
