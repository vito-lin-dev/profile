/** The 404 page, the RSS feed and the sitemap. */

import { escapeHtml } from "../lib/markdown.mjs";
import { absolutizeUrls, cdata } from "../lib/feed-html.mjs";
import { site, contributions, ROOT_PATH, SITE_URL, LEGACY_POST_FILES, linkOf } from "./context.mjs";
import { page } from "./layout.mjs";

export function notFoundPage() {
  const body = `  <div class="page-head">
    <h1>That page isn't here.</h1>
    <p class="intro">The link may be out of date. <a href="${ROOT_PATH}articles/">Browse the articles</a> or start from the <a href="${ROOT_PATH}">homepage</a>.</p>
  </div>`;
  // No canonical and noindex: GitHub Pages serves this file for every missing
  // address, and opened directly (/404.html) it answers 200.
  return page({ title: `Not found — ${site.name}`, description: "Page not found.", noindex: true, narrow: true, body });
}

/**
 * A feed reader recognizes an item by its <guid>. Posts published before the
 * move to /articles/ keep their old address as the guid, so subscribers do
 * not see every old post again as new.
 */
function guidOf(post) {
  if (LEGACY_POST_FILES.has(post.file)) return `<guid isPermaLink="false">${linkOf(`writing/${post.file}/`)}</guid>`;
  return `<guid isPermaLink="true">${linkOf(post.url)}</guid>`;
}

export function feed(posts) {
  const items = posts
    .slice(0, 20)
    .map(
      (post) => `    <item>
      <title>${escapeHtml(post.title)}</title>
      <link>${linkOf(post.url)}</link>
      ${guidOf(post)}
      <pubDate>${new Date(`${post.date}T09:00:00Z`).toUTCString()}</pubDate>
      <description>${escapeHtml(post.summary || post.title)}</description>
${post.tags.map((t) => `      <category>${escapeHtml(t)}</category>`).join("\n")}
      <content:encoded>${cdata(absolutizeUrls(post.html, linkOf(post.url)))}</content:encoded>
    </item>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>${escapeHtml(site.name)}</title>
    <link>${SITE_URL}/</link>
    <atom:link href="${linkOf("feed.xml")}" rel="self" type="application/rss+xml"/>
    <description>${escapeHtml(site.description)}</description>
    <language>${site.lang || "en"}</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>
`;
}

/**
 * sitemap.xml: every page, with the date it last changed. <lastmod> tells
 * crawlers which pages to revisit: posts use their own date, the articles
 * index changes with the newest post, the open-source pages with the latest
 * pull request, and the homepage, which shows both, with whichever is newer. Old /writing/ addresses are redirects and stay out,
 * and so does a project page with nothing merged yet (it is noindex).
 */
export function sitemap(posts, tags) {
  const newestPostDate = posts.map((x) => x.updated || x.date).sort().at(-1) || "";
  const newestPullDate = contributions.map((x) => x.latest).sort().at(-1)?.slice(0, 10) || "";
  const entries = [
    { url: `${SITE_URL}/`, lastmod: [newestPostDate, newestPullDate].sort().at(-1) },
    { url: linkOf("articles/"), lastmod: newestPostDate },
    ...tags.map((tag) => ({ url: linkOf(`articles/tags/${tag}/`), lastmod: posts.find((x) => x.tags.includes(tag))?.date || "" })),
    { url: linkOf("about/"), lastmod: "" },
    { url: linkOf("oss/"), lastmod: newestPullDate },
    ...contributions.filter((x) => x.merged.length).map((x) => ({ url: linkOf(`oss/${x.anchor}/`), lastmod: x.latest.slice(0, 10) })),
    ...posts.map((post) => ({ url: linkOf(post.url), lastmod: post.updated || post.date })),
  ];
  const urls = entries
    .map(({ url, lastmod }) => {
      const lastmodTag = lastmod ? `<lastmod>${lastmod}</lastmod>` : "";
      return `  <url><loc>${url}</loc>${lastmodTag}</url>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

