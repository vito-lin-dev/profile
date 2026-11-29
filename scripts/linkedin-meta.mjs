/**
 * Links a post to its LinkedIn post.
 *
 *   node scripts/linkedin-meta.mjs "<linkedin url>"
 *       Prints the normalized permalink and the publish date.
 *
 *   node scripts/linkedin-meta.mjs "<linkedin url>" posts/my-post.md
 *       Writes `linkedin:` into that post's front matter.
 *
 *   node scripts/linkedin-meta.mjs "<linkedin url>" posts/my-post.md --date
 *       Also sets `date:` to the LinkedIn publish date (for posts that went
 *       to LinkedIn first, such as old imports).
 *
 * Paste the URL exactly as LinkedIn's "Copy link" gives it, tracking
 * parameters and all; it is normalized to
 *   https://www.linkedin.com/feed/update/urn:li:<activity|share>:<id>/
 */

import { readFile, writeFile } from "node:fs/promises";
import { parseLinkedInUrl, taipeiDate } from "./lib/linkedin.mjs";
import { setFrontMatter } from "./lib/front-matter.mjs";

const [url, file] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const setDate = process.argv.includes("--date");

if (!url) {
  console.error('Usage: node scripts/linkedin-meta.mjs "<linkedin url>" [posts/file.md] [--date]');
  process.exit(1);
}

const post = parseLinkedInUrl(url);
if (!post) {
  console.error("That does not look like a LinkedIn post or article URL.");
  process.exit(1);
}

const date = post.publishedMs ? taipeiDate(post.publishedMs) : null;
console.log(`linkedin: ${post.permalink}`);
console.log(`date:     ${date ?? "unknown (Articles carry no date in the URL; read it off the page)"}`);

if (file) {
  const fields = { linkedin: post.permalink };
  if (setDate) {
    if (!date) {
      console.error("Cannot set --date: this URL has no date in it.");
      process.exit(1);
    }
    fields.date = date;
  }
  await writeFile(file, setFrontMatter(await readFile(file, "utf8"), fields));
  console.log(`updated ${file}: ${Object.keys(fields).join(", ")}`);
}
