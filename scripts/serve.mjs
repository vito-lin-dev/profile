/**
 * Local preview of _site/ at the same path it has on GitHub Pages.
 *
 *   node scripts/build.mjs && node scripts/serve.mjs
 *   open http://localhost:8000/profile/
 *
 * The site lives under /profile/ in production, so every link in the HTML starts
 * with /profile/. This server maps that prefix onto _site/, which a plain
 * `python3 -m http.server` run inside _site/ cannot do.
 *
 * Another port: PORT=8001 node scripts/serve.mjs (PowerShell: $env:PORT=8001).
 * Nothing is cached, so a refresh after a rebuild always shows the new files.
 */

import "./lib/require-node.mjs"; // first: a clear message on an old Node
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "_site");
const site = JSON.parse(await readFile(path.join(ROOT, "data", "profile.json"), "utf8"));
const BASE = site.baseurl || "/";
const PORT = Number(process.env.PORT || 8000);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

async function resolveFile(urlPath) {
  if (!urlPath.startsWith(BASE)) return null;
  const rel = decodeURIComponent(urlPath.slice(BASE.length));
  const file = path.join(OUT, rel);
  if (!file.startsWith(OUT)) return null; // no ../ escapes
  try {
    const info = await stat(file);
    return info.isDirectory() ? path.join(file, "index.html") : file;
  } catch {
    return null;
  }
}

createServer(async (req, res) => {
  const urlPath = new URL(req.url, "http://localhost").pathname;
  if (urlPath === "/") {
    res.writeHead(302, { Location: BASE }).end();
    return;
  }
  const file = await resolveFile(urlPath);
  const served = file ?? path.join(OUT, "404.html");
  try {
    const body = await readFile(served);
    res.writeHead(file ? 200 : 404, {
      "Content-Type": TYPES[path.extname(served)] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(body);
  } catch {
    res.writeHead(404).end("not found — did you run node scripts/build.mjs?");
  }
})
  .on("error", (err) => {
    if (err.code !== "EADDRINUSE") throw err;
    console.error(`Port ${PORT} is already in use, most likely by a preview that is still running.`);
    console.error("Either stop that one (Ctrl+C in its window), or use another port:");
    console.error(`  PowerShell:  $env:PORT=${PORT + 1}; node scripts/serve.mjs`);
    console.error(`  bash / zsh:  PORT=${PORT + 1} node scripts/serve.mjs`);
    process.exit(1);
  })
  .listen(PORT, () => console.log(`Serving _site/ at http://localhost:${PORT}${BASE}`));
