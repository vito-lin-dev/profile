/**
 * Renders each post's social card (the image LinkedIn, Slack and X show for a
 * link) into _site/og/<slug>.png. Run it after build.mjs:
 *
 *   node scripts/build.mjs && node scripts/og-images.mjs
 *
 * build.mjs writes one small HTML card per post into .cache/og-cards/. This
 * script screenshots each one at 1200×630 with headless Chrome, which GitHub's
 * Ubuntu runners have preinstalled, so no npm package is needed.
 *
 * If Chrome is missing or a render fails, the site-wide assets/og-image.png is
 * copied in its place. A post never points at an image that does not exist.
 *
 * Set CHROME_PATH to use a specific browser binary.
 */

import { readdir, mkdir, copyFile, stat } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import os from "node:os";
import path from "node:path";
import { findChrome } from "./lib/chrome.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CARDS = path.join(ROOT, ".cache", "og-cards");
const OUT = path.join(ROOT, "_site", "og");
const FALLBACK = path.join(ROOT, "assets", "og-image.png");

function render(chrome, card, png) {
  execFileSync(
    chrome,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      "--window-size=1200,630",
      `--user-data-dir=${path.join(os.tmpdir(), "og-images-chrome")}`,
      `--screenshot=${png}`,
      pathToFileURL(card).href,
    ],
    { stdio: "ignore", timeout: 30_000 },
  );
}

const cards = (await readdir(CARDS).catch(() => [])).filter((f) => f.endsWith(".html"));
if (!cards.length) {
  console.error("No cards in .cache/og-cards/. Run node scripts/build.mjs first.");
  process.exit(1);
}
await mkdir(OUT, { recursive: true });

const chrome = findChrome();
if (!chrome) console.warn("Chrome not found: every post uses the site-wide image. Set CHROME_PATH to fix.");

let rendered = 0;
for (const card of cards) {
  const png = path.join(OUT, card.replace(/\.html$/, ".png"));
  try {
    if (!chrome) throw new Error("no Chrome");
    render(chrome, path.join(CARDS, card), png);
    if ((await stat(png)).size === 0) throw new Error("empty screenshot");
    rendered += 1;
  } catch (err) {
    if (chrome) console.warn(`${card}: ${err.message}; using the site-wide image`);
    await copyFile(FALLBACK, png);
  }
}

console.log(`Social cards: ${rendered} rendered, ${cards.length - rendered} fallback, in _site/og/.`);
