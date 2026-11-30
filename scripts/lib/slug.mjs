/**
 * Article addresses made from a title's keywords:
 *
 *   "Why a cold vLLM boot gets 256 MiB less KV cache"
 *     → "cold-vllm-boot-256-mib-less-kv-cache"
 *
 * Small words that nobody searches for are dropped, so the address is the
 * part of the title a search engine (and a reader of the link) cares about.
 */

const STOP_WORDS = new Set(
  ("a an the and or but of to in on at for from by with as into onto about " +
    "is are was were be been being am do does did done can could should would will " +
    "it its this that these those i me my we our you your he she they them their " +
    "why how what when where which who whom whose " +
    "just really very so than then too also not no " +
    "get gets got isnt arent dont doesnt didnt cant wont")
    .split(" "),
);

const MAX_WORDS = 8;

export function keywordSlug(title) {
  const words = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // accents: é → e
    .replace(/['’]/g, "") // isn't → isnt
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const keywords = words.filter((w) => !STOP_WORDS.has(w));
  return (keywords.length ? keywords : words).slice(0, MAX_WORDS).join("-");
}
