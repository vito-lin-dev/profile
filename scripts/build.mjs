/**
 * Builds the site. Uses only Node's standard library — no npm packages,
 * no node_modules, nothing to keep up to date.
 *
 *   node scripts/build.mjs            build published posts
 *   node scripts/build.mjs --drafts   include posts marked draft: true
 *
 * Reads:  posts/*.md, data/profile.json, data/github.json, data/projects.json,
 *         data/avatars/, templates/base.html
 * Writes: _site/ — the complete deployable site — plus _linkedin/ (LinkedIn
 *         drafts) and .cache/og-cards/ (social-card sources). All three are
 *         gitignored, so a local build never dirties the working tree.
 *
 * Where things are:
 *   scripts/lib/       pure helpers: markdown, front matter, LinkedIn URLs,
 *                      contribution rules, icons, post loading
 *   scripts/render/    one module per page type, plus the shared layout,
 *                      components and data context
 *   this file          reads the posts and writes every file
 */

import { writeFile, mkdir, rm, cp } from "node:fs/promises";
import path from "node:path";
import { loadPosts } from "./lib/posts.mjs";
import { p, ROOT, ROOT_PATH, INCLUDE_DRAFTS, AVATARS, contributions } from "./render/context.mjs";
import { homePage } from "./render/home.mjs";
import { writingIndexPage, postPage } from "./render/writing.mjs";
import { ossPage, projectPage } from "./render/oss.mjs";
import { aboutPage } from "./render/about.mjs";
import { notFoundPage, feed, sitemap } from "./render/misc.mjs";
import { ogCard, linkedinDraft } from "./render/social.mjs";
import { setPostCount } from "./render/layout.mjs";

/** Everything the build produces lands here, and CI uploads this directory as-is. */
const OUT = p("_site");
const out = (...s) => path.join(OUT, ...s);

/**
 * Hand-written files copied verbatim into _site. If you add a file that must be
 * served from the site root, add it here — this list is the deploy list.
 * The Search Console verification file must stay: removing it unverifies the site.
 */
const STATIC_ENTRIES = ["assets", ".nojekyll", "google6271d8b080d938f5.html"];

/** Social-card HTML for og-images.mjs to screenshot. Not deployed. */
const OG_CARD_DIR = p(".cache", "og-cards");

/** LinkedIn drafts for posts not yet shared there. Not deployed. */
const LINKEDIN_DRAFT_DIR = p("_linkedin");

/** Writes a page, creating its folder first. */
async function writePage(relPath, html) {
  await mkdir(path.dirname(out(relPath)), { recursive: true });
  await writeFile(out(relPath), html);
}

/* ---------- start clean ---------- */

const posts = await loadPosts({
  dir: p("posts"),
  includeDrafts: INCLUDE_DRAFTS,
  rootDir: ROOT,
  assetUrl: `${ROOT_PATH}assets/`,
});
setPostCount(posts.length);

await rm(OUT, { recursive: true, force: true });
await rm(OG_CARD_DIR, { recursive: true, force: true });
await rm(LINKEDIN_DRAFT_DIR, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await mkdir(OG_CARD_DIR, { recursive: true });

/* ---------- static files ---------- */

for (const entry of STATIC_ENTRIES) {
  await cp(p(entry), out(entry), { recursive: true });
}
if (AVATARS.size) await cp(p("data", "avatars"), out("assets", "avatars"), { recursive: true });

/* ---------- pages ---------- */

await writePage("index.html", homePage(posts));
await writePage("writing/index.html", writingIndexPage(posts));
await writePage("about/index.html", aboutPage(posts));
await writePage("oss/index.html", ossPage());
for (const project of contributions) {
  await writePage(`oss/${project.anchor}/index.html`, projectPage(project));
}
await writePage("404.html", notFoundPage());
await writePage("feed.xml", feed(posts));
await writePage("sitemap.xml", sitemap(posts));

/* ---------- posts, their social cards and LinkedIn drafts ---------- */

const pendingLinkedIn = [];
for (const post of posts) {
  await writePage(`writing/${post.slug}/index.html`, postPage(post, posts));
  await writeFile(path.join(OG_CARD_DIR, `${post.slug}.html`), ogCard(post));

  if (!post.linkedin && !post.draft) {
    await mkdir(LINKEDIN_DRAFT_DIR, { recursive: true });
    await writeFile(path.join(LINKEDIN_DRAFT_DIR, `${post.slug}.txt`), linkedinDraft(post));
    pendingLinkedIn.push(post.slug);
  }
}

/* ---------- report ---------- */

const merged = contributions.reduce((n, x) => n + x.merged.length, 0);
const inReview = contributions.reduce((n, x) => n + x.inReview.length, 0);
console.log(
  `Built ${posts.length} post${posts.length === 1 ? "" : "s"}${INCLUDE_DRAFTS ? " (drafts included)" : ""}, ` +
    `${contributions.length} upstream projects, ${merged} merged and ${inReview} in-review pull requests.`,
);
if (pendingLinkedIn.length) {
  console.log(`LinkedIn drafts for posts not yet shared: ${pendingLinkedIn.map((slug) => `_linkedin/${slug}.txt`).join(", ")}`);
}
console.log("Social cards: run node scripts/og-images.mjs to render them into _site/og/.");
