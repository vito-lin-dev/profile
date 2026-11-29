/**
 * The small YAML subset used at the top of posts/*.md:
 *
 *   ---
 *   title: "Why a cold vLLM boot gets 256 MiB less KV cache"
 *   date: 2026-10-24
 *   draft: true
 *   ---
 *
 * One `key: value` per line. Values may be double-quoted (JSON string rules),
 * single-quoted or bare. true / false become booleans; everything else is a
 * string. No nesting, no lists.
 */

const BLOCK = /^---\n([\s\S]*?)\n---\n?/;

function parseValue(text) {
  const value = text.trim();
  if (value === "true") return true;
  if (value === "false") return false;
  if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
    try {
      return JSON.parse(value);
    } catch {
      return value.slice(1, -1);
    }
  }
  if (value.startsWith("'") && value.endsWith("'") && value.length >= 2) return value.slice(1, -1);
  return value;
}

/** @returns {{ meta: Record<string, string|boolean>, body: string }} */
export function parseFrontMatter(raw) {
  const text = raw.replace(/\r\n?/g, "\n");
  const match = text.match(BLOCK);
  if (!match) return { meta: {}, body: text };
  const meta = {};
  for (const line of match[1].split("\n")) {
    const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (kv) meta[kv[1]] = parseValue(kv[2]);
  }
  return { meta, body: text.slice(match[0].length) };
}

/** Quotes a value only when YAML would misread it bare. */
function formatValue(value) {
  if (typeof value === "boolean" || typeof value === "number") return String(value);
  const s = String(value);
  if (s === "") return '""';
  // Dates, URLs and single words (kind: note, area: serving) read fine bare.
  if (/^\d{4}-\d{2}-\d{2}$/.test(s) || /^https?:\/\/\S+$/.test(s)) return s;
  if (/^[A-Za-z][\w-]*$/.test(s) && s !== "true" && s !== "false") return s;
  return JSON.stringify(s);
}

/**
 * Sets keys in a file's front matter, keeping every other line and the body
 * untouched. Existing keys are replaced in place; new keys go at the end.
 * A value of null removes the key.
 */
export function setFrontMatter(raw, fields) {
  const text = raw.replace(/\r\n?/g, "\n");
  const match = text.match(BLOCK);
  const lines = match ? match[1].split("\n") : [];
  const body = match ? text.slice(match[0].length) : text;

  for (const [key, value] of Object.entries(fields)) {
    const index = lines.findIndex((line) => line.startsWith(`${key}:`));
    if (value === null) {
      if (index >= 0) lines.splice(index, 1);
    } else if (index >= 0) {
      lines[index] = `${key}: ${formatValue(value)}`;
    } else {
      lines.push(`${key}: ${formatValue(value)}`);
    }
  }
  return `---\n${lines.join("\n")}\n---\n${body.startsWith("\n") ? body : `\n${body}`}`;
}
