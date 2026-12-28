/**
 * Markdown to HTML for posts/*.md. A deliberately small subset, written out by
 * hand so the build needs no npm packages; see markdown() for what it covers.
 * Pure functions: no file access, so scripts/test/markdown.test.mjs can test them.
 */

import { highlight } from "./highlight.mjs";

export const escapeHtml = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Inline formatting. Input is already HTML-escaped. */
export function inline(text) {
  return text
    .replace(/`([^`]+)`/g, (_, c) => `<code>${c}</code>`)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => `<img src="${src}" alt="${alt}" loading="lazy" decoding="async">`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
      const external = /^https?:\/\//.test(href);
      return `<a href="${href}"${external ? ' rel="noopener"' : ""}>${label}</a>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, "<em>$1</em>")
    .replace(/ -- /g, " &mdash; ");
}

/* ---------- tables (GFM pipe syntax) ---------- */

/** The second row of a table: `| :--- | :---: | ---: |`. It must contain a pipe. */
const TABLE_DELIMITER = /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?$/;

function isTable(lines) {
  return lines.length >= 2 && lines.every((l) => l.includes("|")) && TABLE_DELIMITER.test(lines[1].trim());
}

/** `| a | b \| c |` → ["a", "b | c"]. A literal pipe inside a cell is written \|. */
function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replace(/\\\|/g, "|"));
}

function alignmentOf(delimiter) {
  const left = delimiter.startsWith(":");
  const right = delimiter.endsWith(":");
  if (left && right) return "center";
  if (right) return "right";
  if (left) return "left";
  return "";
}

/**
 * Header row, delimiter row, body rows. Alignment comes only from the
 * delimiter row: write ---: for a numeric column, and the stylesheet
 * right-aligns it with tabular figures. The table sits in a scroll
 * container so a wide one never widens the page.
 */
function table(lines) {
  const header = splitRow(lines[0]);
  const aligns = splitRow(lines[1]).map(alignmentOf);
  // GFM rule: every body row has exactly as many cells as the header.
  const rows = lines.slice(2).map((line) => {
    const cells = splitRow(line);
    return header.map((_, i) => cells[i] ?? "");
  });

  const classes = aligns.map((align) => (align === "center" || align === "right" ? `align-${align}` : ""));

  const cell = (tag, text, i, scope = "") => {
    const cls = classes[i] ? ` class="${classes[i]}"` : "";
    const sc = scope ? ` scope="${scope}"` : "";
    return `<${tag}${sc}${cls}>${inline(escapeHtml(text))}</${tag}>`;
  };
  // An empty corner cell (| | cold | warm |) is not a header: a <th> with no
  // text confuses screen readers, so it becomes a plain <td>. It also means
  // the first column labels the rows, so those cells become row headers and
  // every value is announced with both its row and its column.
  const rowHeaders = header[0] === "";
  const head = `<tr>${header.map((text, i) => (text ? cell("th", text, i, "col") : cell("td", text, i))).join("")}</tr>`;
  const body = rows
    .map((row) => `<tr>${row.map((text, i) => (rowHeaders && i === 0 ? cell("th", text, i, "row") : cell("td", text, i))).join("")}</tr>`)
    .join("\n");

  return `<div class="table-wrap" tabindex="0"><table>\n<thead>${head}</thead>\n<tbody>\n${body}\n</tbody>\n</table></div>`;
}

/** Fence languages whose long lines wrap instead of scrolling: output, not code. */
const WRAPPED_LANGS = new Set(["", "text", "log"]);

/**
 * A deliberately small Markdown subset: headings (##, ###), paragraphs,
 * bullet and numbered lists, blockquotes, fenced code, rules, images,
 * GFM pipe tables, bold, italic, inline code and links. Raw HTML blocks
 * pass through. Lists do not nest — that limit keeps this readable and
 * predictable.
 */
export function markdown(src) {
  const fences = [];

  // Anchor ids for headings, so the contents list and shared links can point
  // at a section. A repeated heading gets -2, -3, … to keep ids unique.
  const usedIds = new Map();
  const headingId = (text) => {
    const base =
      text
        .replace(/`([^`]*)`/g, "$1")
        .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "section";
    const n = (usedIds.get(base) || 0) + 1;
    usedIds.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  };
  let text = src.replace(/\r\n?/g, "\n");
  // A "blank" line that carries invisible trailing whitespace (common after
  // copy-pasting from a browser or word processor) would otherwise defeat the
  // \n{2,} paragraph split below, silently merging separate paragraphs into
  // one. Normalize any whitespace-only line to truly empty first.
  text = text.replace(/^[ \t]+$/gm, "");

  // Pull fenced code out first so nothing else touches it.
  text = text.replace(/```([\w-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const cls = lang ? ` class="language-${lang}"` : "";
    // Logs and plain text (no language, `text`, `log`) wrap: nobody should
    // scroll sideways to reach the number at the end of a log line. Code
    // keeps its lines and scrolls instead.
    const wrap = WRAPPED_LANGS.has(lang) ? ' class="wrap"' : "";
    // tabindex: a long line makes the block scroll sideways, and keyboard
    // users need to be able to focus it to scroll it (WCAG 2.1.1).
    fences.push(`<pre tabindex="0"${wrap}><code${cls}>${highlight(code.replace(/\n$/, ""), lang)}</code></pre>`);
    return `\u0000FENCE${fences.length - 1}\u0000`;
  });

  // HTML comments are notes to self (TODOs, image placeholders). Drop them so
  // they never ship in the page source. Fenced code is already set aside, so
  // a comment shown inside a code sample survives.
  text = text.replace(/<!--[\s\S]*?-->/g, "");

  const html = text
    .split(/\n{2,}/)
    .map((raw) => {
      const block = raw.trim();
      if (!block) return "";

      if (/^\u0000FENCE\d+\u0000$/.test(block)) return block;
      if (/^(---|\*\*\*)$/.test(block)) return "<hr>";
      if (block.startsWith("<")) return block; // raw HTML escape hatch

      const heading = block.match(/^(#{2,4})\s+(.*)$/s);
      if (heading) {
        const level = heading[1].length;
        const text = heading[2].trim();
        return `<h${level} id="${headingId(text)}">${inline(escapeHtml(text))}</h${level}>`;
      }

      const lines = block.split("\n");

      if (isTable(lines)) return table(lines);

      if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
        const items = lines.map((l) => `<li>${inline(escapeHtml(l.replace(/^\s*[-*]\s+/, "")))}</li>`);
        return `<ul>${items.join("")}</ul>`;
      }

      if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) {
        const items = lines.map((l) => `<li>${inline(escapeHtml(l.replace(/^\s*\d+[.)]\s+/, "")))}</li>`);
        return `<ol>${items.join("")}</ol>`;
      }

      if (lines.every((l) => /^\s*>\s?/.test(l))) {
        const inner = lines.map((l) => l.replace(/^\s*>\s?/, "")).join(" ");
        return `<blockquote><p>${inline(escapeHtml(inner))}</p></blockquote>`;
      }

      return `<p>${inline(escapeHtml(lines.join("\n")))}</p>`;
    })
    .filter(Boolean)
    .join("\n");

  return html.replace(/\u0000FENCE(\d+)\u0000/g, (_, i) => fences[Number(i)]);
}
