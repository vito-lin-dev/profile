/**
 * Everything the page renderers share: the site settings, the GitHub data, the
 * open-source projects and a few derived values. Loaded once, when the build
 * first imports this module, so each renderer can simply import what it needs.
 */

import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { buildContributions, buildReviews } from "../lib/contributions.mjs";
import { legacyPostFiles } from "../lib/legacy.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const p = (...s) => path.join(ROOT, ...s);
export const INCLUDE_DRAFTS = process.argv.includes("--drafts");

export const site = JSON.parse(await readFile(p("data", "profile.json"), "utf8"));
export const base = await readFile(p("templates", "base.html"), "utf8");

export let gh = { repos: [], upstream_repos: [], pulls: [] };
try {
  gh = JSON.parse(await readFile(p("data", "github.json"), "utf8"));
} catch {
  console.warn("data/github.json missing — run node scripts/fetch-github.mjs");
}

/** The day data/github.json was last refreshed (YYYY-MM-DD), or "" when unknown. */
export const DATA_DATE = String(gh.generated_at || "").slice(0, 10);

export const projectConfig = JSON.parse(await readFile(p("data", "projects.json"), "utf8"));
export const contributions = buildContributions(gh, projectConfig);
/** Other people's pull requests I reviewed, on any repository (see lib/contributions.mjs). */
export const reviews = buildReviews(gh, projectConfig);

/** Every pull request we have data for, by URL: mine, plus others' that posts discuss. */
export const PULLS_BY_URL = new Map([
  ...(gh.pulls || []).map((x) => [x.url, { ...x, mine: true }]),
  ...(gh.referenced_pulls || []).map((x) => [x.url, { ...x, mine: false }]),
]);

/**
 * Tag names and one-line descriptions (data/tags.json). A tag without an entry
 * still works; it is shown as its slug and its page has no description.
 */
export const TAGS = JSON.parse(await readFile(p("data", "tags.json"), "utf8"));
export const tagName = (slug) => TAGS[slug]?.name || slug;

/** Posts that had a /writing/<file name>/ address before the move to /articles/ (see lib/legacy.mjs). */
export const LEGACY_POST_FILES = legacyPostFiles(await readFile(p("scripts", "published-urls.txt"), "utf8"));

/** Org logos downloaded by fetch-github.mjs; projects without one get a letter badge. */
export const AVATARS = new Set(await readdir(p("data", "avatars")).catch(() => []));

/**
 * Changes whenever style.css changes. The stylesheet URL carries it
 * (style.css?v=…), so browsers fetch the new design instead of pairing new
 * HTML with a cached old stylesheet.
 */
// Line endings are normalized first, so a Windows checkout (CRLF) produces the
// same version as CI (LF).
const stylesheet = (await readFile(p("assets", "style.css"), "utf8")).replace(/\r\n/g, "\n");
export const CSS_VERSION = createHash("sha256").update(stylesheet).digest("hex").slice(0, 10);

export const ROOT_PATH = site.baseurl || "/";
export const SITE_URL = String(site.siteurl || "").replace(/\/$/, "");
export const linkOf = (rel) => `${SITE_URL}/${rel}`.replace(/([^:])\/{2,}/g, "$1/");

/** One stable id for "the person this site is about", so every page points at the same entity. */
export const PERSON_ID = `${SITE_URL}/#person`;

/**
 * Tells search engines who this site belongs to. `alternateName` ties the
 * handle to the name, and `sameAs` lists the other profiles that are the
 * same person — together they keep this Vito Lin apart from namesakes.
 */
