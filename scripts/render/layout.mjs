/**
 * The page shell (templates/base.html) and the structured data every page
 * carries: canonical URL, Open Graph, and schema.org JSON-LD.
 */

import { escapeHtml } from "../lib/markdown.mjs";
import { icon } from "../lib/icons.mjs";
import { site, base, contributions, CSS_VERSION, ROOT_PATH, SITE_URL, linkOf, PERSON_ID, tagName } from "./context.mjs";

/**
 * The number shown in the Articles tab: articles, without the short notes.
 * Posts are loaded by build.mjs, so it tells this module the number before
 * rendering any page.
 */
let postCount = 0;
export function setPostCount(n) {
  postCount = n;
}

/** Each post gets its own 1200×630 card, rendered by scripts/og-images.mjs. */
export const ogImageOf = (post) => `og/${post.slug}.png`;

/**
 * Tells search engines who this site belongs to. `alternateName` ties the
 * handle to the name, and `sameAs` lists the other profiles that are the
 * same person — together they keep this Vito Lin apart from namesakes.
 */
export function personSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    "@id": PERSON_ID,
    name: site.name,
    alternateName: site.handle,
    url: `${SITE_URL}/`,
    jobTitle: site.role,
    description: site.description,
    address: {
      "@type": "PostalAddress",
      addressLocality: site.locality,
      addressCountry: site.country,
    },
    knowsAbout: site.knowsAbout || [],
    sameAs: [site.github, site.linkedin],
  };
}

/** Marks a post as written by the person above. */
export function postSchema(post) {
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.summary || post.title,
    datePublished: `${post.date}T00:00:00+08:00`,
    dateModified: `${post.updated || post.date}T00:00:00+08:00`,
    image: linkOf(ogImageOf(post)),
    url: linkOf(post.url),
    mainEntityOfPage: linkOf(post.url),
    author: { "@type": "Person", "@id": PERSON_ID, name: site.name, url: `${SITE_URL}/` },
    ...(post.tags.length ? { keywords: post.tags.map(tagName) } : {}),
    // The sources listed under "## References": what the post builds on.
    ...(post.references.length
      ? { citation: post.references.map((r) => ({ "@type": "CreativeWork", name: r.title, url: r.url })) }
      : {}),
  };
}

/**
 * Where a page sits in the site, for search results that show a path
 * (Home › Articles › …) instead of a bare URL. `trail` is [name, path] pairs
 * after Home.
 */
export function breadcrumbSchema(trail) {
  const items = [["Home", ""], ...trail];
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map(([name, rel], i) => ({ "@type": "ListItem", position: i + 1, name, item: linkOf(rel) })),
  };
}

/**
 * Wraps each schema object in its own <script> tag (a page may carry several,
 * e.g. an article and its breadcrumb). `<` is escaped so the JSON can never
 * close the tag early.
 */
function jsonLdTag(schema) {
  if (!schema) return "";
  return [schema]
    .flat()
    .map((one) => `<script type="application/ld+json">\n${JSON.stringify(one, null, 2).replace(/</g, "\\u003c")}\n</script>`)
    .join("\n");
}

/**
 * `canonical` is the page's address, or "" for a page that has none (the 404
 * page). `noindex` asks search engines to leave the page out. `head` is extra
 * tags for <head>, already HTML.
 */
export function page({ title, description, body, canonical = "", ogtype = "website", current = "", schema = null, ogimage = "assets/og-image.png", narrow = false, noindex = false, head = "" }) {
  const headTags = [
    canonical ? `<link rel="canonical" href="${canonical}">` : "",
    canonical ? `<meta property="og:url" content="${canonical}">` : "",
    noindex ? `<meta name="robots" content="noindex">` : "",
    head,
  ].filter(Boolean).join("\n");
  return base
    .replace(/\{\{lang\}\}/g, site.lang || "en")
    .replace(/\{\{title\}\}/g, escapeHtml(title))
    .replace(/\{\{ogtitle\}\}/g, escapeHtml(title))
    .replace(/\{\{description\}\}/g, escapeHtml(description))
    .replace(/\{\{headtags\}\}/g, () => headTags)
    .replace(/\{\{ogtype\}\}/g, ogtype)
    .replace(/\{\{ogimage\}\}/g, linkOf(ogimage))
    // A post's own card is a wide image; the site-wide fallback is not.
    .replace(/\{\{twittercard\}\}/g, ogimage.startsWith("og/") ? "summary_large_image" : "summary")
    .replace(/\{\{sitename\}\}/g, escapeHtml(site.name))
    .replace(/\{\{name\}\}/g, escapeHtml(site.name))
    .replace(/\{\{root\}\}/g, ROOT_PATH)
    .replace(/\{\{github\}\}/g, site.github)
    .replace(/\{\{linkedin\}\}/g, site.linkedin)
    .replace(/\{\{year\}\}/g, String(new Date().getFullYear()))
    .replace(/\{\{cssversion\}\}/g, CSS_VERSION)
    .replace(/\{\{postcount\}\}/g, String(postCount))
    .replace(/\{\{projectcount\}\}/g, String(contributions.length))
    .replace(/\{\{mainclass\}\}/g, narrow ? " narrow" : "")
    // {{icon:github}} or {{icon:github:GitHub}} — the optional part is the accessible label.
    .replace(/\{\{icon:(\w+)(?::([^}]+))?\}\}/g, (_, name, label) => icon(name, label || ""))
    .replace(/\{\{navarticles\}\}/g, current === "articles" ? ' aria-current="page"' : "")
    .replace(/\{\{navabout\}\}/g, current === "about" ? ' aria-current="page"' : "")
    .replace(/\{\{navoss\}\}/g, current === "oss" ? ' aria-current="page"' : "")
    // A function replacer, so a "$" inside the JSON is never read as a replacement pattern.
    .replace(/\{\{jsonld\}\}/g, () => jsonLdTag(schema))
    .replace(/\{\{body\}\}/g, body);
}
