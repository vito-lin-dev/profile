/**
 * Articles used to live at /writing/<file name>/. They moved to
 * /articles/<keyword slug>/ so the address carries the words people search
 * for. Every old address that was ever published keeps working: build.mjs
 * writes a small redirect page there, pointing at the new one.
 *
 * Which old addresses existed is read from scripts/published-urls.txt (the
 * list check-site.mjs already guards), so a post written after the move never
 * gets a redirect it does not need.
 */

/** From the published URL list: the file names of posts that had a /writing/ address. */
export function legacyPostFiles(publishedUrlsText) {
  const files = new Set();
  for (const line of publishedUrlsText.split("\n")) {
    const m = line.trim().match(/\/writing\/([^/#?]+)\/$/);
    if (m) files.add(decodeURIComponent(m[1]));
  }
  return files;
}

/**
 * A page that sends readers and crawlers to the new address at once. Google
 * treats an immediate meta refresh as a permanent redirect, and the canonical
 * link (always absolute) says the same thing. The refresh and the script use
 * the path only, so the redirect also works in a local preview. The script
 * keeps a #section anchor, which a meta refresh would drop.
 *
 * @param {string} path      the new address from the site root, e.g. /profile/articles/x/
 * @param {string} canonical the same address, absolute
 */
export function redirectPage(path, canonical, title) {
  const attr = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Moved: ${attr(title)}</title>
<link rel="canonical" href="${attr(canonical)}">
<meta http-equiv="refresh" content="0; url=${attr(path)}">
<script>location.replace(${JSON.stringify(path)} + location.hash);</script>
</head>
<body>
<p>This page has moved to <a href="${attr(path)}">${attr(canonical)}</a>.</p>
</body>
</html>
`;
}
