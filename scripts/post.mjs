/**
 * Writing and publishing a post, one command per step.
 *
 *   node scripts/post.mjs new "Title" [--series "Name"] [--area id] [--note]
 *       Creates posts/YYYY-MM-<slug>.md as a draft and opens it in VS Code.
 *
 *   node scripts/post.mjs preview
 *       Builds with drafts, serves the site, opens the browser at the newest
 *       draft, and rebuilds whenever you save. Refresh to see changes.
 *
 *   node scripts/post.mjs publish [posts/file.md]
 *       Checks the post, converts its PNG/JPEG images to WebP, removes
 *       draft, sets today's date, runs every check CI runs, commits only the
 *       post and its images, and (after you say yes) pushes. Then waits for
 *       the page to go live and copies the LinkedIn draft to the clipboard.
 *       Without a file it offers the draft you saved most recently.
 *
 *   node scripts/post.mjs linkedin "<linkedin url>" [posts/file.md]
 *       Links the post to its LinkedIn post, commits, and offers to push.
 *       Without a file it picks the newest published post with no LinkedIn link.
 *
 * Address and topics: `slug:` is the URL (/articles/<slug>/) and `tags:` are
 * the topics that link related articles; new posts get both fields.
 *
 * Images: put them in assets/ and write ![alt](../assets/name.png) in the
 * post. That path also works in VS Code's Markdown preview. publish turns
 * PNG and JPEG into WebP and updates the post to match.
 */

import "./lib/require-node.mjs"; // first: a clear message on an old Node
import { readFile, writeFile, readdir, stat, mkdir } from "node:fs/promises";
import { existsSync, rmSync, watch } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import net from "node:net";
import path from "node:path";
import { parseFrontMatter, setFrontMatter } from "./lib/front-matter.mjs";
import { parseLinkedInUrl, taipeiDate } from "./lib/linkedin.mjs";
import { findChrome } from "./lib/chrome.mjs";
import { canConvert, toWebp } from "./lib/to-webp.mjs";
import { prUrlsOf } from "./lib/contributions.mjs";
import { slugOf } from "./lib/posts.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const POSTS = path.join(ROOT, "posts");
const site = JSON.parse(await readFile(path.join(ROOT, "data", "profile.json"), "utf8"));
const SITE_URL = site.siteurl.replace(/\/$/, "");
const HEAVY_IMAGE = 300 * 1024; // same threshold as check-site's warning

// Sentences from templates/post-template.md. If one is still in a post, the
// template was not fully replaced.
const TEMPLATE_LEFTOVERS = [
  "Open with the problem as the reader met it",
  "paste the real output here",
  "the actual commands, or the diff",
  "That link is the whole point of the site.",
  "https://example.com/docs",
];

// ---------------------------------------------------------------- helpers

function fail(message) {
  console.error(`\n${message}`);
  process.exit(1);
}

/**
 * Runs a command in the repo with its output shown. Returns true on success.
 * The command gets no keyboard input unless asked (git push may need to ask
 * for credentials), so a stray keypress cannot reach it.
 */
function run(command, args, { input = false } = {}) {
  const result = spawnSync(command, args, { cwd: ROOT, stdio: [input ? "inherit" : "ignore", "inherit", "inherit"] });
  return result.status === 0;
}

/** Runs one of our own scripts with the current Node. */
function node(script, ...args) {
  return run(process.execPath, [path.join("scripts", script), ...args]);
}

function git(...args) {
  const result = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  if (result.status !== 0) fail(`git ${args.join(" ")} failed:\n${result.stderr}`);
  return result.stdout.trim();
}

/** Posts as { file, meta, body }, file relative to the repo (posts/x.md). */
async function readPosts() {
  const posts = [];
  for (const name of (await readdir(POSTS)).sort()) {
    if (!name.endsWith(".md")) continue;
    const { meta, body } = parseFrontMatter(await readFile(path.join(POSTS, name), "utf8"));
    posts.push({ file: `posts/${name}`, meta, body, slug: slugOf(meta, name) });
  }
  return posts;
}

/** The draft whose file was saved most recently, or undefined. */
async function newestDraft() {
  let newest;
  let newestTime = 0;
  for (const post of (await readPosts()).filter((p) => p.meta.draft)) {
    const time = (await stat(path.join(ROOT, post.file))).mtimeMs;
    if (time > newestTime) [newest, newestTime] = [post, time];
  }
  return newest;
}

async function readPost(file) {
  const full = path.resolve(ROOT, file);
  if (!existsSync(full)) fail(`${file} does not exist.`);
  const { meta, body } = parseFrontMatter(await readFile(full, "utf8"));
  const name = path.basename(full);
  return { file: `posts/${name}`, meta, body, slug: slugOf(meta, name) };
}

/** Yes/no question; Enter means yes. Without a terminal the answer is no. */
async function ask(question) {
  if (!process.stdin.isTTY) return false;
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await prompt.question(`${question} [Y/n] `)).trim().toLowerCase();
    return answer === "" || answer === "y" || answer === "yes";
  } catch {
    return false; // Ctrl+D
  } finally {
    prompt.close();
  }
}

/** Opens a URL or file with whatever the OS uses for it. Best effort. */
function openWith(target, app) {
  const [command, args] =
    app === "code"
      ? ["code", [target]]
      : process.platform === "win32"
        ? ["cmd", ["/c", "start", "", target]]
        : process.platform === "darwin"
          ? ["open", [target]]
          : ["xdg-open", [target]];
  try {
    const child = spawn(command, args, {
      cwd: ROOT,
      detached: true,
      stdio: "ignore",
      shell: process.platform === "win32" && app === "code", // code is code.cmd on Windows
    });
    child.on("error", () => {});
    child.unref();
  } catch {
    // no such program; the path or URL is printed anyway
  }
}

function copyToClipboard(text) {
  const tries =
    process.platform === "win32"
      ? // clip.exe reads UTF-16 correctly only with a byte-order mark
        [["clip", [], Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")])]]
      : process.platform === "darwin"
        ? [["pbcopy", [], text]]
        : [["wl-copy", [], text], ["xclip", ["-selection", "clipboard"], text]];
  return tries.some(([command, args, input]) => spawnSync(command, args, { input }).status === 0);
}

async function freePort(from) {
  for (let port = from; port < from + 20; port++) {
    const free = await new Promise((resolve) => {
      const probe = net.createServer().once("error", () => resolve(false));
      probe.listen(port, () => probe.close(() => resolve(true)));
    });
    if (free) return port;
  }
  fail(`No free port between ${from} and ${from + 19}.`);
}

/** Image files a post refers to, as paths under assets/. */
function imagesOf(body) {
  const found = new Set();
  for (const m of body.matchAll(/!\[[^\]]*\]\(\s*(?:\.\.\/)*\/?assets\/([^)\s]+)/g)) found.add(decodeURI(m[1]));
  return [...found];
}

// ---------------------------------------------------------------- new

async function newPost(args) {
  const before = new Set(await readdir(POSTS));
  if (!node("new-post.mjs", ...args)) process.exit(1);
  const created = (await readdir(POSTS)).find((name) => !before.has(name));
  if (!created) return;
  openWith(`posts/${created}`, "code");
}

// ---------------------------------------------------------------- preview

/** Runs one of our scripts without showing its output; resolves to its errors ("" if it worked). */
function quietly(script, ...args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join("scripts", script), ...args], { cwd: ROOT, stdio: ["ignore", "ignore", "pipe"] });
    let errors = "";
    child.stderr.on("data", (chunk) => (errors += chunk));
    child.on("exit", (code) => resolve(code === 0 ? "" : errors || `${script} failed`));
  });
}

/**
 * Two previews would rebuild the same _site/ at the same time and break each
 * other's builds, so a preview leaves its process id in .cache/preview.json
 * and a second one refuses to start while the first is alive.
 */
const PREVIEW_LOCK = path.join(ROOT, ".cache", "preview.json");

async function claimPreview(port) {
  try {
    const other = JSON.parse(await readFile(PREVIEW_LOCK, "utf8"));
    process.kill(other.pid, 0); // throws if that process is gone
    fail(
      `Another preview is already running: http://localhost:${other.port}${site.baseurl} (process ${other.pid}).\n` +
        `Use that one, or stop it first: Ctrl+C in its window, or  kill ${other.pid}`,
    );
  } catch (err) {
    if (err.code !== "ENOENT" && err.code !== "ESRCH" && !(err instanceof SyntaxError)) throw err;
  }
  await mkdir(path.dirname(PREVIEW_LOCK), { recursive: true });
  await writeFile(PREVIEW_LOCK, JSON.stringify({ pid: process.pid, port }));
  const release = () => {
    try {
      rmSync(PREVIEW_LOCK, { force: true });
    } catch {
      // nothing to clean up
    }
  };
  process.on("exit", release);
  process.on("SIGINT", () => process.exit(0));
  process.on("SIGTERM", () => process.exit(0));
}

async function preview() {
  const port = await freePort(Number(process.env.PORT || 8000));
  await claimPreview(port);

  // The build, then the social cards and thumbnails (cached, so only new or
  // changed posts take time).
  if (!node("build.mjs", "--drafts") || !node("og-images.mjs")) process.exit(1);

  const server = spawn(process.execPath, [path.join("scripts", "serve.mjs")], {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, PORT: String(port) },
  });
  server.on("exit", (code) => process.exit(code ?? 0));

  // Open the draft you saved last if there is one, the homepage otherwise.
  const newest = await newestDraft();
  const url = `http://localhost:${port}${site.baseurl}${newest ? `articles/${newest.slug}/` : ""}`;
  openWith(url);
  console.log(`\nPreview: ${url}`);
  console.log("Rebuilds when you save a post, an image or a template. Ctrl+C to stop.\n");

  // Rebuild on save. Editors often write a file in several steps, so wait
  // for a quiet moment, and never run two builds at once.
  let timer = null;
  let building = false;
  let again = false;
  const rebuild = async () => {
    if (building) return void (again = true);
    building = true;
    const started = Date.now();
    const errors = (await quietly("build.mjs", "--drafts")) || (await quietly("og-images.mjs"));
    const time = new Date().toLocaleTimeString();
    console.log(errors ? `${time}  build failed:\n${errors}` : `${time}  rebuilt in ${Date.now() - started} ms`);
    building = false;
    if (again) {
      again = false;
      rebuild();
    }
  };
  for (const dir of ["posts", "assets", "templates", "data"]) {
    watch(path.join(ROOT, dir), () => {
      clearTimeout(timer);
      timer = setTimeout(rebuild, 250);
    });
  }
}

// ---------------------------------------------------------------- publish

/** Problems that would make the post look unfinished or point somewhere wrong. */
async function checkPost(post) {
  const problems = [];
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug))
    problems.push(`slug "${post.slug}" must be lowercase words joined by hyphens (it becomes /articles/<slug>/)`);
  const sameSlug = (await readPosts()).find((p) => p.slug === post.slug && p.file !== post.file);
  if (sameSlug) problems.push(`slug "${post.slug}" is already used by ${sameSlug.file}`);
  if (!String(post.meta.tags || "").trim()) {
    const known = Object.keys(JSON.parse(await readFile(path.join(ROOT, "data", "tags.json"), "utf8")));
    problems.push(`tags is empty; add 2 to 4, for example: ${known.join(", ")}`);
  }
  if (!String(post.meta.title || "").trim()) problems.push("title is empty");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(post.meta.date || ""))) problems.push("date must be YYYY-MM-DD");
  if (!String(post.meta.summary || "").trim())
    problems.push("summary is empty (one or two sentences; it is also the RSS, Google and LinkedIn text)");
  for (const sentence of TEMPLATE_LEFTOVERS) {
    if (post.body.includes(sentence)) problems.push(`template text is still in the post: "${sentence}"`);
  }
  for (const image of imagesOf(post.body)) {
    if (!existsSync(path.join(ROOT, "assets", image))) problems.push(`image not found: assets/${image}`);
  }
  // CI does not fail on a wrong `prs:` entry; the post would just show a dead
  // link. So catch it here: the format, and whether the pull request exists.
  const { urls, invalid } = prUrlsOf(post.meta.prs);
  for (const item of invalid) problems.push(`prs: "${item}" is not a pull request URL (https://github.com/owner/repo/pull/123)`);
  for (const url of urls) {
    try {
      const response = await fetch(url, { method: "HEAD" });
      if (response.status === 404) problems.push(`prs: ${url} does not exist`);
    } catch {
      console.log(`  could not reach ${url} to check it (offline?); skipped`);
    }
  }
  return problems;
}

/**
 * Converts the post's PNG/JPEG images to WebP and points the post at them.
 * Returns the new text and the image files the post now uses.
 */
async function convertImages(post, raw) {
  const chrome = findChrome();
  let text = raw;
  const used = [];
  for (const image of imagesOf(post.body)) {
    const source = path.join(ROOT, "assets", image);
    if (!canConvert(image)) {
      used.push(`assets/${image}`);
      continue;
    }
    const webpName = image.replace(/\.(png|jpe?g)$/i, ".webp");
    const target = path.join(ROOT, "assets", webpName);
    try {
      if (!chrome) throw new Error("no Chrome or Edge found (set CHROME_PATH)");
      const webp = await toWebp(chrome, source);
      const before = (await stat(source)).size;
      if (webp.length >= before) {
        console.log(`  assets/${image}: kept, WebP would not be smaller`);
        used.push(`assets/${image}`);
        continue;
      }
      await writeFile(target, webp);
      text = text.split(`assets/${image}`).join(`assets/${webpName}`);
      used.push(`assets/${webpName}`);
      console.log(`  assets/${image} → assets/${webpName} (${kb(before)} → ${kb(webp.length)})`);
      console.log(`    The original is not used any more; delete it when you like.`);
    } catch (err) {
      console.log(`  assets/${image}: kept as is (${err.message})`);
      used.push(`assets/${image}`);
    }
  }
  for (const file of used) {
    const size = (await stat(path.join(ROOT, file))).size;
    if (size > HEAVY_IMAGE) console.log(`  warning: ${file} is ${kb(size)}; consider cropping or resizing it`);
  }
  return { text, images: used };
}

const kb = (bytes) => `${Math.round(bytes / 1024)} KB`;

async function waitUntilLive(url, minutes = 10) {
  process.stdout.write(`Waiting for ${url} to go live `);
  const deadline = Date.now() + minutes * 60_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${url}?t=${Date.now()}`, { cache: "no-store" });
      if (response.ok) {
        console.log(" live.");
        return true;
      }
    } catch {
      // offline or DNS hiccup; keep waiting
    }
    process.stdout.write(".");
    await new Promise((resolve) => setTimeout(resolve, 15_000));
  }
  console.log(" not yet. Check the Actions page.");
  return false;
}

async function publish(fileArg) {
  let post;
  if (fileArg) {
    post = await readPost(fileArg);
  } else {
    // The draft saved most recently is almost always the one being finished.
    post = await newestDraft();
    if (!post) fail("There are no drafts. Name the post: node scripts/post.mjs publish posts/<file>.md");
    if (!(await ask(`Publish ${post.file} ("${post.meta.title}")?`)))
      fail(`Name the post to publish: node scripts/post.mjs publish posts/<file>.md`);
  }
  const fullPath = path.join(ROOT, post.file);
  const original = await readFile(fullPath, "utf8");
  console.log(`Publishing ${post.file}: "${post.meta.title}"\n`);

  // 1. Is the post finished?
  const problems = await checkPost(post);
  if (problems.length) fail(`Not ready yet:\n${problems.map((p) => `  - ${p}`).join("\n")}`);

  // 2. Images to WebP, then draft off and today's date on.
  console.log("Images:");
  const { text, images } = await convertImages(post, original);
  if (!images.length) console.log("  none");
  const today = taipeiDate(Date.now());
  const fields = { draft: null };
  if (post.meta.draft && post.meta.date !== today) {
    fields.date = today;
    console.log(`\nDate: ${post.meta.date} → ${today} (the day it goes public)`);
  }
  await writeFile(fullPath, setFrontMatter(text, fields));

  // 3. Everything CI checks, before anything leaves this machine.
  console.log("\nChecking (tests, build, social cards, site check)…");
  const ok =
    run(process.execPath, ["--test", "--test-reporter=dot", ...(await testFiles())]) &&
    node("build.mjs") &&
    node("og-images.mjs") &&
    node("check-site.mjs", "--live"); // --live: also compare with the sitemap that is online now, as CI does
  if (!ok) {
    // Put the draft flag back, so a half-published post is never committed.
    await writeFile(fullPath, setFrontMatter(await readFile(fullPath, "utf8"), { draft: true, date: post.meta.date }));
    fail("A check failed (see above). The post is a draft again; fix it and run publish again.");
  }

  // 4. Commit only this post, its images and its thumbnail drawing, whatever
  //    else is in the tree.
  const thumb = `assets/thumbs/${post.slug}.svg`;
  const paths = [post.file, ...images, ...(existsSync(path.join(ROOT, thumb)) ? [thumb] : [])];
  git("add", "--", ...paths);
  const message = `post: ${post.meta.title}`;
  if (git("diff", "--cached", "--name-only", "--", ...paths)) git("commit", "-m", message, "--", ...paths);
  console.log(`\nCommitted: ${message}`);
  console.log(paths.map((p) => `  ${p}`).join("\n"));

  // 5. Push (deploys), then hand over the LinkedIn draft.
  const url = `${SITE_URL}/articles/${post.slug}/`;
  const pushed = await offerPush();
  const draftFile = path.join(ROOT, "_linkedin", `${post.slug}.txt`);
  const draft = existsSync(draftFile) ? await readFile(draftFile, "utf8") : "";

  if (pushed) {
    console.log(`Deploy progress: ${site.sourceurl}/actions`);
    await waitUntilLive(url);
  }
  console.log(`\nPost URL: ${url}`);
  if (draft) {
    const copied = copyToClipboard(draft);
    console.log(`\nLinkedIn draft (_linkedin/${post.slug}.txt)${copied ? ", copied to the clipboard" : ""}:\n`);
    console.log(draft.trim());
    console.log("\nPost it on LinkedIn once the page is live, then:");
    console.log(`  node scripts/post.mjs linkedin "<LinkedIn post URL>"`);
  }
}

async function testFiles() {
  const dir = path.join("scripts", "test");
  return (await readdir(path.join(ROOT, dir))).filter((f) => f.endsWith(".test.mjs")).map((f) => path.join(dir, f));
}

/** Asks before pushing; a push to main deploys the site. */
async function offerPush() {
  const branch = git("rev-parse", "--abbrev-ref", "HEAD");
  if (branch !== "main") {
    console.log(`\nYou are on "${branch}"; only main deploys. Merge it into main and push when ready.`);
    return false;
  }
  if (!(await ask("\nPush to origin/main now? This deploys the site."))) {
    console.log("Not pushed. When ready: git push");
    return false;
  }
  if (!run("git", ["push"], { input: true })) fail("git push failed (see above). The commit is still here; run git push again.");
  return true;
}

// ---------------------------------------------------------------- linkedin

async function linkedin(url, fileArg) {
  if (!url) fail('Usage: node scripts/post.mjs linkedin "<LinkedIn post URL>" [posts/file.md]');
  const parsed = parseLinkedInUrl(url);
  if (!parsed) fail("That does not look like a LinkedIn post or article URL.");

  let post;
  if (fileArg) {
    post = await readPost(fileArg);
  } else {
    const candidates = (await readPosts())
      .filter((p) => !p.meta.draft && !p.meta.linkedin)
      .sort((a, b) => String(b.meta.date).localeCompare(String(a.meta.date)));
    if (!candidates.length) fail("Every published post already has a LinkedIn link. Name the post to change one.");
    post = candidates[0];
  }

  const fullPath = path.join(ROOT, post.file);
  await writeFile(fullPath, setFrontMatter(await readFile(fullPath, "utf8"), { linkedin: parsed.permalink }));
  console.log(`${post.file}: "${post.meta.title}"`);
  console.log(`linkedin: ${parsed.permalink}`);

  git("add", "--", post.file);
  git("commit", "-m", `post: link "${post.meta.title}" to LinkedIn`, "--", post.file);
  console.log("Committed.");
  await offerPush();
}

// ---------------------------------------------------------------- main

const [command, ...args] = process.argv.slice(2);
switch (command) {
  case "new":
    await newPost(args);
    break;
  case "preview":
    await preview();
    break;
  case "publish":
    await publish(args[0]);
    break;
  case "linkedin":
    await linkedin(args[0], args[1]);
    break;
  default:
    console.log(`Usage:
  node scripts/post.mjs new "Title" [--series "Name"] [--area id] [--note]
  node scripts/post.mjs preview
  node scripts/post.mjs publish [posts/file.md]
  node scripts/post.mjs linkedin "<LinkedIn post URL>" [posts/file.md]`);
    process.exit(command ? 1 : 0);
}
