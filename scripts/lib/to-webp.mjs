/**
 * Converts a PNG or JPEG to WebP with headless Chrome, so no image library
 * is needed.
 *
 * The image is embedded in a throwaway HTML page as a data: URL (a file://
 * image would taint the canvas), drawn on a canvas, and read back with
 * canvas.toDataURL("image/webp"). Chrome prints the resulting page with
 * --dump-dom, and the WebP bytes are decoded from it.
 */

import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import os from "node:os";
import path from "node:path";

const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg" };

/** True for the formats this module converts. */
export function canConvert(file) {
  return path.extname(file).toLowerCase() in MIME;
}

/**
 * @param {string} chrome  path to a Chrome-family browser (see lib/chrome.mjs)
 * @param {string} file    a .png, .jpg or .jpeg
 * @param {number} quality 0–1; 0.9 keeps screenshot text crisp
 * @returns {Promise<Buffer>} the WebP bytes
 */
export async function toWebp(chrome, file, quality = 0.9) {
  const mime = MIME[path.extname(file).toLowerCase()];
  if (!mime) throw new Error(`cannot convert ${file}: only PNG and JPEG`);
  const source = (await readFile(file)).toString("base64");

  const dir = await mkdtemp(path.join(os.tmpdir(), "to-webp-"));
  const page = path.join(dir, "convert.html");
  await writeFile(
    page,
    `<!DOCTYPE html><body><script>
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        canvas.getContext("2d").drawImage(img, 0, 0);
        document.body.textContent = canvas.toDataURL("image/webp", ${quality});
      };
      img.src = "data:${mime};base64,${source}";
    </script></body>`,
  );

  try {
    const dom = execFileSync(
      chrome,
      [
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--virtual-time-budget=10000",
        `--user-data-dir=${path.join(dir, "profile")}`,
        "--dump-dom",
        pathToFileURL(page).href,
      ],
      { encoding: "utf8", maxBuffer: 512 * 1024 * 1024, timeout: 60_000, stdio: ["ignore", "pipe", "ignore"] },
    );
    const match = dom.match(/data:image\/webp;base64,([A-Za-z0-9+/=]+)/);
    if (!match) throw new Error(`Chrome did not produce a WebP for ${file}`);
    return Buffer.from(match[1], "base64");
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
