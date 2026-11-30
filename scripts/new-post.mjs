/**
 * Starts a new post.
 *
 *   node scripts/new-post.mjs "How the Endpoint Picker scores a pod"
 *   node scripts/new-post.mjs "How the Endpoint Picker scores a pod" --series "Inside the llm-d Endpoint Picker"
 *
 * Creates posts/YYYY-MM-<slug>.md with today's date (Taipei), draft: true, and
 * the writing prompts from templates/post-template.md. The post is published
 * at /articles/<slug>/. The slug is made from the title's keywords and written
 * into the front matter, so you can change the address before publishing
 * without renaming the file. Never change it after publishing.
 *
 * --series adds the post to a series and numbers it after the posts already in
 * that series. Series posts get a contents box and previous / next links.
 *
 * --area serving|routing|platform|systems lists the post as evidence under that
 * area on the About page (the ids are in data/profile.json, about.areas).
 *
 * --note files the post under Notes (paper and learning notes) instead of
 * Investigations on the writing page.
 */

import "./lib/require-node.mjs"; // first: a clear message on an old Node
import { readFile, writeFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { parseFrontMatter, setFrontMatter } from "./lib/front-matter.mjs";
import { taipeiDate } from "./lib/linkedin.mjs";
import { keywordSlug } from "./lib/slug.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function option(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const title = process.argv[2];
if (!title || title.startsWith("--")) {
  console.error('Usage: node scripts/new-post.mjs "Post title" [--series "Series name"] [--area id] [--note]');
  process.exit(1);
}
const series = option("series");
const area = option("area");
const isNote = process.argv.includes("--note");

const today = taipeiDate(Date.now());
const slug = keywordSlug(title);
const fileName = `${today.slice(0, 7)}-${slug}.md`;
const file = path.join(ROOT, "posts", fileName);
if (existsSync(file)) {
  console.error(`posts/${fileName} already exists. Pick a different title.`);
  process.exit(1);
}

/** The next part number in a series: one more than the highest so far. */
async function nextSeriesPart(name) {
  let highest = 0;
  for (const f of await readdir(path.join(ROOT, "posts"))) {
    if (!f.endsWith(".md")) continue;
    const { meta } = parseFrontMatter(await readFile(path.join(ROOT, "posts", f), "utf8"));
    if (meta.series === name) highest = Math.max(highest, Number(meta.series_part) || 0);
  }
  return highest + 1;
}

const template = await readFile(path.join(ROOT, "templates", "post-template.md"), "utf8");
const { body } = parseFrontMatter(template);

const profile = JSON.parse(await readFile(path.join(ROOT, "data", "profile.json"), "utf8"));
const areaIds = (profile.about?.areas || []).map((a) => a.id);
if (area && !areaIds.includes(area)) {
  console.error(`Unknown --area "${area}". Use one of: ${areaIds.join(", ")}`);
  process.exit(1);
}

const fields = { title, date: today, summary: "", slug, tags: "" };
if (area) fields.area = area;
if (isNote) fields.kind = "note";
if (series) {
  fields.series = series;
  fields.series_part = await nextSeriesPart(series);
}
fields.draft = true;

await writeFile(file, setFrontMatter(body, fields));

console.log(`Created posts/${fileName}`);
console.log(`It will be published at /articles/${slug}/ (edit slug: to change that before publishing).`);
console.log("Fill in tags: with 2 to 4 topics; the ones in use are listed in data/tags.json.");
if (series) console.log(`Series "${series}", part ${fields.series_part}.`);
console.log("\nNext:");
console.log("  node scripts/post.mjs preview    live preview, rebuilt on every save");
console.log("  node scripts/post.mjs publish    checks, commits and pushes it when it is ready");
