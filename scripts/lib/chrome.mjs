/**
 * Finds a Chrome-family browser to run headless. Used to render social cards
 * (og-images.mjs) and to convert images to WebP (post.mjs), so neither needs
 * an npm package.
 *
 * Set CHROME_PATH to use a specific browser binary.
 */

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const LOCAL_APP_DATA = process.env.LOCALAPPDATA || "";
const PROGRAM_FILES = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean);

/**
 * Chrome or another Chromium browser, in order of preference. Microsoft Edge
 * is Chromium and ships with Windows, so a Windows machine always has one.
 */
const CANDIDATES = [
  process.env.CHROME_PATH,
  // macOS
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  // Windows
  ...PROGRAM_FILES.map((dir) => path.join(dir, "Google", "Chrome", "Application", "chrome.exe")),
  LOCAL_APP_DATA && path.join(LOCAL_APP_DATA, "Google", "Chrome", "Application", "chrome.exe"),
  ...PROGRAM_FILES.map((dir) => path.join(dir, "Microsoft", "Edge", "Application", "msedge.exe")),
  // Linux, including GitHub's Ubuntu runners
  "google-chrome",
  "google-chrome-stable",
  "chromium",
  "chromium-browser",
].filter(Boolean);

/** The first candidate that runs, or null. */
export function findChrome() {
  for (const candidate of CANDIDATES) {
    if (path.isAbsolute(candidate) && !existsSync(candidate)) continue;
    try {
      execFileSync(candidate, ["--version"], { stdio: "ignore", timeout: 10_000 });
      return candidate;
    } catch {
      // not installed or not runnable; try the next one
    }
  }
  return null;
}
