// node --test "scripts/test/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { markdown, escapeHtml } from "../lib/markdown.mjs";

test("paragraphs are separated by blank lines, even blank lines holding spaces", () => {
  assert.equal(markdown("one\n\ntwo"), "<p>one</p>\n<p>two</p>");
  assert.equal(markdown("one\n   \ntwo"), "<p>one</p>\n<p>two</p>");
});

test("Windows line endings read the same as Unix ones", () => {
  assert.equal(markdown("## Title\r\n\r\ntext\r\n"), markdown("## Title\n\ntext\n"));
});

test("headings get stable ids, and a repeated heading gets a suffix", () => {
  const html = markdown("## Root cause\n\n## Root cause\n\n### The `profile_run()` window");
  assert.match(html, /<h2 id="root-cause">Root cause<\/h2>/);
  assert.match(html, /<h2 id="root-cause-2">Root cause<\/h2>/);
  assert.match(html, /<h3 id="the-profile-run-window">/);
});

test("HTML comments are dropped, but kept inside fenced code", () => {
  const html = markdown("<!-- TODO: secret note -->\n\ntext\n\n```html\n<!-- shown -->\n```");
  assert.doesNotMatch(html, /secret note/);
  assert.match(html, /&lt;!-- shown --&gt;/);
});

test("fenced code is escaped, keeps its language class, and is highlighted", () => {
  const html = markdown("```python\nif a < b:\n    pass\n```");
  assert.match(html, /^<pre tabindex="0"><code class="language-python">/);
  assert.match(html, /<span class="hl-k">if<\/span>/);
  assert.equal(html.replace(/<\/?span[^>]*>/g, ""), '<pre tabindex="0"><code class="language-python">if a &lt; b:\n    pass</code></pre>');
  // A fence without a language is escaped but not coloured.
  // It is output, not code, so its long lines wrap.
  assert.equal(markdown("```\n<log>\n```"), '<pre tabindex="0" class="wrap"><code>&lt;log&gt;</code></pre>');
  assert.match(markdown("```log\nx\n```"), /^<pre tabindex="0" class="wrap"><code class="language-log">/);
});

test("lists, blockquotes and rules", () => {
  assert.equal(markdown("- a\n- b"), "<ul><li>a</li><li>b</li></ul>");
  assert.equal(markdown("1. a\n2. b"), "<ol><li>a</li><li>b</li></ol>");
  assert.equal(markdown("> quoted\n> text"), "<blockquote><p>quoted text</p></blockquote>");
  assert.equal(markdown("---"), "<hr>");
});

test("inline formatting: code, links, bold, italic, images", () => {
  assert.equal(
    markdown("**bold** *it* `x<y` [vLLM](https://github.com/vllm-project/vllm)"),
    '<p><strong>bold</strong> <em>it</em> <code>x&lt;y</code> <a href="https://github.com/vllm-project/vllm" rel="noopener">vLLM</a></p>',
  );
  assert.equal(markdown("![a diagram](../../assets/x.png)"), '<p><img src="../../assets/x.png" alt="a diagram" loading="lazy" decoding="async"></p>');
});

test("tables: alignment from the delimiter row, escaped pipes, padded rows", () => {
  const html = markdown("| name | MiB |\n|:---|---:|\n| a \\| b | 296 |\n| c |");
  assert.match(html, /<th scope="col">name<\/th><th scope="col" class="align-right">MiB<\/th>/);
  assert.match(html, /<td>a \| b<\/td><td class="align-right">296<\/td>/);
  assert.match(html, /<td>c<\/td><td class="align-right"><\/td>/); // short row padded to the header width
  assert.match(html, /^<div class="table-wrap" tabindex="0">/);
});

test("escapeHtml escapes the characters that matter in HTML and attributes", () => {
  assert.equal(escapeHtml(`<a href="x">&</a>`), "&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;");
});

test("an empty corner cell is a <td>, and the first column becomes row headers", () => {
  const html = markdown("| | cold | warm |\n|---|---:|---:|\n| KV | 1 | 2 |");
  assert.match(html, /<thead><tr><td><\/td><th scope="col" class="align-right">cold<\/th>/);
  assert.match(html, /<tr><th scope="row">KV<\/th><td class="align-right">1<\/td>/);
});

test("a table with a full header row has column headers only", () => {
  const html = markdown("| a | b |\n|---|---|\n| 1 | 2 |");
  assert.match(html, /<tr><th scope="col">a<\/th><th scope="col">b<\/th><\/tr>/);
  assert.match(html, /<tr><td>1<\/td><td>2<\/td><\/tr>/);
});
