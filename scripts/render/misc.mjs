/** The 404 page, the RSS feed and the sitemap. */

import { escapeHtml } from "../lib/markdown.mjs";
import { absolutizeUrls, cdata } from "../lib/feed-html.mjs";
import { site, contributions, ROOT_PATH, SITE_URL, linkOf } from "./context.mjs";
import { page } from "./layout.mjs";

export function notFoundPage() {
  const body = `  <div class="page-head">
    <h1>That page isn't here.</h1>
    <p class="intro">The link may be out of date. <a href="${ROOT_PATH}writing/">Browse the writing</a> or start from the <a href="${ROOT_PATH}">homepage</a>.</p>
  </div>`;
  return page({ title: `Not found — ${site.name}`, description: "Page not found.", canonical: linkOf("404.html"), narrow: true, body });
}

export function feed(posts) {
  const items = posts
    .slice(0, 20)
    .map(
      (post) => `    <item>
      <title>${escapeHtml(post.title)}</title>
      <link>${linkOf(post.url)}</link>
      <guid isPermaLink="true">${linkOf(post.url)}</guid>
      <pubDate>${new Date(`${post.date}T09:00:00Z`).toUTCString()}</pubDate>
      <description>${escapeHtml(post.summary || post.title)}</description>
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
 * crawlers which pages to revisit: posts use their own date, the home and
 * writing pages change with the newest post, the open-source pages with the
 * latest pull request.
 */
export function sitemap(posts) {
  const newestPostDate = posts.length ? posts[0].date : "";
  const entries = [
    { url: `${SITE_URL}/`, lastmod: newestPostDate },
    { url: linkOf("writing/"), lastmod: newestPostDate },
    { url: linkOf("about/"), lastmod: "" },
    { url: linkOf("oss/"), lastmod: contributions.map((x) => x.latest).sort().at(-1)?.slice(0, 10) || "" },
    ...contributions.map((x) => ({ url: linkOf(`oss/${x.anchor}/`), lastmod: x.latest.slice(0, 10) })),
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
