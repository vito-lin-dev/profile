/**
 * LinkedIn post URLs come in many shapes: the share-sheet link
 * (/posts/name_slug-share-7492…-CeRT/?utm_source=…), the feed permalink
 * (/feed/update/urn:li:activity:7492…/), URL-encoded embeds, and so on.
 * This module reduces all of them to one stable permalink:
 *
 *   https://www.linkedin.com/feed/update/urn:li:<activity|share|ugcPost>:<id>/
 *
 * which does not change when LinkedIn regenerates the slug.
 *
 * It also recovers the publish time from the id. LinkedIn ids are
 * snowflake-style: the top bits (id >> 22) are a Unix time in milliseconds.
 *
 * Long-form Articles (/pulse/…) have no numeric id, so they keep their own
 * URL and have no recoverable date.
 */

const KINDS = ["activity", "share", "ugcPost"];

/** Finds `share-123…`, `urn:li:activity:123…` or `urn%3Ali%3Ashare%3A123…`. */
function findId(url) {
  const decoded = decodeURIComponent(url);
  for (const kind of KINDS) {
    const m =
      decoded.match(new RegExp(`urn:li:${kind}:(\\d{15,25})`, "i")) ||
      decoded.match(new RegExp(`[-_/]${kind}-(\\d{15,25})`, "i"));
    if (m) return { kind, id: m[1] };
  }
  return null;
}

/** Unix milliseconds encoded in the id, or null if the result is implausible. */
function timeFromId(id) {
  const ms = Number(BigInt(id) >> 22n);
  const year = new Date(ms).getUTCFullYear();
  return year >= 2010 && year <= 2100 ? ms : null;
}

/** YYYY-MM-DD in Taipei time (UTC+8, no daylight saving). */
export function taipeiDate(ms) {
  return new Date(ms + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * @returns {{ permalink: string, kind: string, id: string|null, publishedMs: number|null } | null}
 *          null when the URL is not a LinkedIn post or article.
 */
export function parseLinkedInUrl(raw) {
  const url = String(raw || "").trim();
  if (!/^https?:\/\/([a-z]+\.)?linkedin\.com\//i.test(url)) return null;

  const found = findId(url);
  if (found) {
    return {
      kind: found.kind,
      id: found.id,
      permalink: `https://www.linkedin.com/feed/update/urn:li:${found.kind}:${found.id}/`,
      publishedMs: timeFromId(found.id),
    };
  }

  const article = url.split(/[?#]/)[0].replace(/\/+$/, "");
  if (/\/pulse\//.test(article)) {
    return { kind: "article", id: null, permalink: article, publishedMs: null };
  }
  return null;
}
