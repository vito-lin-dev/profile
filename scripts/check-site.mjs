/**
 * Checks the built site in _site/ before it is deployed. CI runs this after the
 * build and refuses to deploy if anything fails.
 *
 *   node scripts/check-site.mjs          check against scripts/published-urls.txt
 *   node scripts/check-site.mjs --live   also check every URL in the live sitemap
 *
 * What it protects:
 *   1. No published URL disappears. URLs are already indexed by Google and Bing,
 *      so a missing one is a broken search result, not just a 404.
 *   2. The identity signals survive: the homepage title and H1, the Person
 *      JSON-LD on home and About, and the BlogPosting author on every post.
 *   3. Every JSON-LD block parses, and every page has a canonical URL
 *      (except 404.html, which must be noindex); a noindex page is not in
 *      the sitemap.
 *   4. The Search Console verification file is deployed.
 *   5. Every og:image a page points at exists (run og-images.mjs before this).
 *   6. Every internal link and image (href/src under the site's base path)
 *      points at a file that exists.
 *   7. Warns (without failing) about images over 300 KB, which are slow on a
 *      phone. Convert them to WebP; docs/publishing.md says how.
 */

import "./lib/require-node.mjs"; // first: a clear message on an old Node
import { readFile, readdir, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "_site");
const CHECK_LIVE = process.argv.includes("--live");

const site = JSON.parse(await readFile(path.join(ROOT, "data", "profile.json"), "utf8"));
const SITE_URL = String(site.siteurl).replace(/\/$/, "");
const BASE = site.baseurl || "/";
const PERSON_ID = `${SITE_URL}/#person`;

const failures = [];
const fail = (message) => failures.push(message);

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

/** https://…/profile/articles/x/ → _site/articles/x/index.html */
function fileForUrl(url) {
  if (!url.startsWith(SITE_URL)) return null;
  let rel = url.slice(SITE_URL.length).replace(/^\//, "");
  if (rel === "" || rel.endsWith("/")) rel += "index.html";
  return path.join(OUT, rel);
}

const locsOf = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());

/* ---------- 1. files that must always be deployed ---------- */

const REQUIRED_FILES = [
  "index.html",
  "404.html",
  "feed.xml",
  "sitemap.xml",
  ".nojekyll",
  "google6271d8b080d938f5.html",
  "about/index.html",
  "articles/index.html",
  "oss/index.html",
  "assets/style.css",
];
for (const rel of REQUIRED_FILES) {
  if (!(await exists(path.join(OUT, rel)))) fail(`missing required file: ${rel}`);
}

/* ---------- 2. no published URL may disappear ---------- */

const published = (await readFile(path.join(ROOT, "scripts", "published-urls.txt"), "utf8"))
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#"));

let live = [];
if (CHECK_LIVE) {
  try {
    const res = await fetch(`${SITE_URL}/sitemap.xml`);
    if (res.ok) live = locsOf(await res.text());
    else console.warn(`live sitemap returned ${res.status}; checking the committed URL list only`);
  } catch (err) {
    console.warn(`could not fetch the live sitemap (${err.message}); checking the committed URL list only`);
  }
}

const sitemap = locsOf(await readFile(path.join(OUT, "sitemap.xml"), "utf8"));
const mustExist = new Set([...published, ...live, ...sitemap]);
for (const url of mustExist) {
  const file = fileForUrl(url);
  if (!file) fail(`URL outside the site: ${url}`);
  else if (!(await exists(file))) fail(`URL would disappear: ${url}`);
}

/* ---------- 3. every HTML page: canonical and parseable JSON-LD ---------- */

async function htmlFiles(dir) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await htmlFiles(full)));
    else if (entry.name.endsWith(".html")) found.push(full);
  }
  return found;
}

function jsonLdBlocks(html, rel) {
  const blocks = [];
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      blocks.push(JSON.parse(m[1]));
    } catch (err) {
      fail(`${rel}: JSON-LD does not parse (${err.message})`);
    }
  }
  return blocks;
}

function checkPerson(blocks, rel) {
  const person = blocks.find((b) => b["@type"] === "Person");
  if (!person) return fail(`${rel}: no Person JSON-LD`);
  if (person["@id"] !== PERSON_ID) fail(`${rel}: Person @id is ${person["@id"]}, expected ${PERSON_ID}`);
  if (person.alternateName !== site.handle) fail(`${rel}: Person alternateName is not ${site.handle}`);
  if (!Array.isArray(person.sameAs) || person.sameAs.length < 2) fail(`${rel}: Person sameAs is incomplete`);
}

const pages = await htmlFiles(OUT);
let postCount = 0;
for (const file of pages) {
  const rel = path.relative(OUT, file);
  if (rel.startsWith("google")) continue; // the verification file is not a page

  const html = await readFile(file, "utf8");

  // An old address that now redirects (lib/legacy.mjs): it only has to point
  // at a page that exists.
  const refresh = html.match(/<meta http-equiv="refresh" content="0; url=([^"]+)">/)?.[1];
  if (refresh) {
    const target = fileForUrl(SITE_URL + refresh.replace(/&amp;/g, "&").slice(BASE.length - 1));
    if (!target || !(await exists(target))) fail(`${rel}: redirects to ${refresh}, which does not exist`);
    continue;
  }

  const canonical = html.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
  const noindex = /<meta name="robots" content="noindex">/.test(html);
  if (rel === "404.html") {
    // Served for every missing address: it has no address of its own.
    if (canonical) fail(`${rel}: has a canonical link; the 404 page must not`);
    if (!noindex) fail(`${rel}: is not noindex`);
  } else if (!canonical) fail(`${rel}: no canonical link`);
  // A page kept out of search results must not be offered to crawlers.
  if (noindex && canonical && sitemap.includes(canonical)) fail(`${rel}: is noindex but listed in the sitemap`);

  const blocks = jsonLdBlocks(html, rel);

  // Internal links and images, ignoring ?query and #fragment.
  for (const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const target = m[1];
    if (/^(https?:|mailto:|#|data:)/.test(target)) continue; // external, or a link within the page
    const clean = decodeURIComponent(target.split(/[?#]/)[0]);
    // Absolute (/profile/…) resolves from _site/; relative (../../assets/x.png) from the page's folder.
    let resolved = clean.startsWith(BASE) ? path.join(OUT, clean.slice(BASE.length)) : path.join(path.dirname(file), clean);
    if (clean.endsWith("/")) resolved = path.join(resolved, "index.html");
    if (!(await exists(resolved))) fail(`${rel}: broken link ${target}`);
  }

  const ogImage = html.match(/<meta property="og:image" content="([^"]+)">/)?.[1];
  const ogFile = ogImage && fileForUrl(ogImage);
  if (!ogFile || !(await exists(ogFile))) fail(`${rel}: og:image ${ogImage} does not exist`);

  if (rel === "index.html") {
    const expectedTitle = `${site.name} (${site.handle}) — ${site.role}`;
    const title = html.match(/<title>([^<]*)<\/title>/)?.[1].replace(/&amp;/g, "&");
    if (title !== expectedTitle) fail(`home: title is "${title}", expected "${expectedTitle}"`);
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] || "";
    if (!h1.includes(site.handle)) fail(`home: H1 does not contain the handle ${site.handle}`);
    checkPerson(blocks, rel);
  }

  if (rel === path.join("about", "index.html")) checkPerson(blocks, rel);

  // One h1 per page: it is the page's title for readers and search engines.
  const h1s = (html.match(/<h1[\s>]/g) || []).length;
  if (h1s !== 1) fail(`${rel}: ${h1s} <h1> elements, expected exactly one`);

  const isPost = /^articles[\\/][^\\/]+[\\/]index\.html$/.test(rel);
  if (isPost) {
    // Headings go down one level at a time (h2 → h3, not h2 → h4), so the
    // outline screen readers and search engines build has no gaps.
    const levels = [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
    levels.forEach((level, i) => {
      if (i && level > levels[i - 1] + 1) fail(`${rel}: heading jumps from h${levels[i - 1]} to h${level}`);
    });
    postCount += 1;
    const posting = blocks.find((b) => b["@type"] === "BlogPosting");
    if (!posting) fail(`${rel}: no BlogPosting JSON-LD`);
    else if (posting.author?.["@id"] !== PERSON_ID) fail(`${rel}: BlogPosting author does not point at ${PERSON_ID}`);
  }
}

/* ---------- 7. heavy images (a warning, not a failure) ---------- */

const IMAGE_WARN_BYTES = 300 * 1024;
const warnings = [];
for (const file of await (async function walk(dir) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await walk(full)));
    else if (/\.(png|jpe?g|webp|gif)$/i.test(entry.name)) found.push(full);
  }
  return found;
})(path.join(OUT, "assets"))) {
  const { size } = await stat(file);
  if (size > IMAGE_WARN_BYTES) warnings.push(`${path.relative(OUT, file)} is ${Math.round(size / 1024)} KB`);
}
if (warnings.length) {
  console.warn(`check-site: ${warnings.length} large image${warnings.length === 1 ? "" : "s"} (over 300 KB; slow on phones):`);
  for (const message of warnings) console.warn(`  - ${message}`);
}

/* ---------- report ---------- */

if (failures.length) {
  console.error(`check-site: ${failures.length} problem${failures.length === 1 ? "" : "s"}`);
  for (const message of failures) console.error(`  - ${message}`);
  process.exit(1);
}

console.log(
  `check-site: ok — ${pages.length} HTML files, ${postCount} posts, ${mustExist.size} URLs present` +
    (CHECK_LIVE ? ` (${live.length} from the live sitemap)` : ""),
);
