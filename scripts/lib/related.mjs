/**
 * "Related articles" at the end of a post: the posts that share the most
 * tags with it. When too few share a tag, the rest are filled from the
 * remaining posts in a fixed pseudo-random order, so every post links to
 * something and the choice does not change between builds.
 */

/** A small stable hash (FNV-1a), so the "random" order is the same every build. */
function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export function relatedPosts(post, posts, count = 2) {
  const others = posts.filter((x) => x.slug !== post.slug && !x.draft);
  const shared = (x) => x.tags.filter((tag) => post.tags.includes(tag)).length;

  const byTags = others
    .filter((x) => shared(x) > 0)
    .sort((a, b) => shared(b) - shared(a) || String(b.date).localeCompare(String(a.date)));

  const rest = others
    .filter((x) => shared(x) === 0)
    .sort((a, b) => hash(post.slug + a.slug) - hash(post.slug + b.slug));

  return [...byTags, ...rest].slice(0, count);
}
