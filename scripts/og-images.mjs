/**
 * Renders the images build.mjs describes as HTML:
 *
 *   .cache/og-cards/<slug>.html   → _site/og/<slug>.png         1200×630 social card
 *                                                                (what LinkedIn, Slack and X show)
 *   .cache/thumbs/<slug>.html     → _site/og/thumb/<slug>.webp  320×180 (at 2×) thumbnail
 *                                                                for the article lists
 *
 *   node scripts/build.mjs && node scripts/og-images.mjs
 *
 * Each HTML file is screenshot with headless Chrome, which GitHub's Ubuntu
 * runners have preinstalled, so no npm package is needed.
 *
 * Renders are cached in .cache/og-renders/ by the content of the HTML (and of
 * the image a thumbnail shows), so only new or changed posts are rendered
 * again. That keeps `post.mjs preview` fast when it rebuilds on every save.
 *
 * If Chrome is missing or a render fails, a site-wide image (assets/og-image.png,
 * or assets/thumb-fallback.webp for thumbnails) is copied in its place. A page
 * never points at an image that does not exist.
 *
 * Set CHROME_PATH to use a specific browser binary.
 */

import "./lib/require-node.mjs"; // first: a clear message on an old Node
import { readdir, readFile, writeFile, mkdir, copyFile, stat, rm, rename } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import os from "node:os";
import path from "node:path";
import { findChrome } from "./lib/chrome.mjs";
import { toWebp } from "./lib/to-webp.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = path.join(ROOT, ".cache", "og-renders");

const KINDS = [
  {
    name: "social cards",
    from: path.join(ROOT, ".cache", "og-cards"),
    to: path.join(ROOT, "_site", "og"),
    width: 1200, height: 630, scale: 1,
    format: "png",
    fallback: path.join(ROOT, "assets", "og-image.png"),
  },
  // Laid out at 320×180 and captured at twice that, so a thumbnail stays sharp
  // on high-density screens up to 320 CSS pixels wide (the related-article
  // cards). Stored as WebP: a list page loads many of them.
  {
    name: "thumbnails",
    from: path.join(ROOT, ".cache", "thumbs"),
    to: path.join(ROOT, "_site", "og", "thumb"),
    width: 320, height: 180, scale: 2,
    format: "webp",
    fallback: path.join(ROOT, "assets", "thumb-fallback.webp"),
  },
];

function render(chrome, html, png, { width, height, scale }) {
  execFileSync(
    chrome,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--hide-scrollbars",
      `--force-device-scale-factor=${scale}`,
      `--window-size=${width},${height}`,
      `--user-data-dir=${path.join(os.tmpdir(), "og-images-chrome")}`,
      `--screenshot=${png}`,
      pathToFileURL(html).href,
    ],
    { stdio: "ignore", timeout: 30_000 },
  );
}

/**
 * The cache key of one render: the HTML itself, plus the bytes of any local
 * image it shows, so replacing an image under the same name renders again.
 */
async function cacheKey(htmlFile, size) {
  const html = await readFile(htmlFile, "utf8");
  const hash = createHash("sha256").update(`${size.width}x${size.height}@${size.scale}\n${html}`);
  for (const [, url] of html.matchAll(/src="(file:[^"]+)"/g)) {
    const file = fileURLToPath(url);
    if (existsSync(file)) hash.update(await readFile(file));
  }
  return hash.digest("hex").slice(0, 32);
}

const chrome = findChrome();
if (!chrome) console.warn("Chrome not found: every post uses the site-wide image. Set CHROME_PATH to fix.");
else console.log(`Rendering with ${chrome}`);
await mkdir(CACHE, { recursive: true });

let total = 0;
for (const kind of KINDS) {
  const files = (await readdir(kind.from).catch(() => [])).filter((f) => f.endsWith(".html"));
  if (!files.length) continue;
  total += files.length;
  await mkdir(kind.to, { recursive: true });

  let rendered = 0;
  let cached = 0;
  for (const file of files) {
    const html = path.join(kind.from, file);
    const target = path.join(kind.to, file.replace(/\.html$/, `.${kind.format}`));
    const cachedFile = path.join(CACHE, `${await cacheKey(html, kind)}.${kind.format}`);
    try {
      if (existsSync(cachedFile)) {
        cached += 1;
      } else {
        if (!chrome) throw new Error("no Chrome");
        const png = cachedFile.replace(/\.\w+$/, ".tmp.png");
        render(chrome, html, png, kind);
        if ((await stat(png)).size === 0) throw new Error("empty screenshot");
        if (kind.format === "webp") {
          await writeFile(cachedFile, await toWebp(chrome, png, 0.85));
          await rm(png, { force: true });
        } else {
          await rename(png, cachedFile);
        }
        rendered += 1;
      }
      await copyFile(cachedFile, target);
    } catch (err) {
      await rm(cachedFile, { force: true }); // never cache a failed render
      if (chrome) console.warn(`${file}: ${err.message}; using the site-wide image`);
      await copyFile(kind.fallback, target);
    }
  }
  const fallback = files.length - rendered - cached;
  console.log(`${kind.name}: ${rendered} rendered, ${cached} from cache, ${fallback} fallback.`);
}

if (!total) {
  console.error("Nothing to render in .cache/. Run node scripts/build.mjs first.");
  process.exit(1);
}
