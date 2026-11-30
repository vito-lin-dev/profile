import { test } from "node:test";
import assert from "node:assert/strict";
import { highlight, languageOf } from "../lib/highlight.mjs";

/** The text of every span of one class, in order. */
const spans = (html, cls) => [...html.matchAll(new RegExp(`<span class="hl-${cls}">([^<]*)</span>`, "g"))].map((m) => m[1]);
/** Removing the spans gives back exactly the escaped source. */
const strip = (html) => html.replace(/<\/?span[^>]*>/g, "");

test("highlighting never changes the text, only wraps it", () => {
  const code = 'if a < b && c > "d":\n    print(f"{x}")  # done';
  assert.equal(strip(highlight(code, "python")), code.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"));
});

test("Python: keywords, strings, comments, numbers, decorators, calls", () => {
  const html = highlight('@torch.inference_mode()\ndef run(x):\n    return x * 1.5  # scale\nformat = "for"', "python");
  assert.deepEqual(spans(html, "k"), ["def", "return"]); // "format" and the "for" inside a string are not keywords
  assert.deepEqual(spans(html, "s"), ["&quot;for&quot;"]);
  assert.deepEqual(spans(html, "c"), ["# scale"]);
  assert.deepEqual(spans(html, "n"), ["1.5"]);
  assert.deepEqual(spans(html, "p"), ["@torch.inference_mode"]);
  assert.deepEqual(spans(html, "f"), ["run"]);
});

test("CUDA C: qualifiers, built-in variables, preprocessor, comments", () => {
  const html = highlight('#include <cuda_runtime.h>\n__global__ void add(float* a) { int i = threadIdx.x; } // one thread', "cu");
  assert.deepEqual(spans(html, "p"), ["#include &lt;cuda_runtime.h&gt;"]);
  assert.ok(spans(html, "k").includes("__global__"));
  assert.ok(spans(html, "t").includes("threadIdx"));
  assert.deepEqual(spans(html, "c"), ["// one thread"]);
});

test("Go: raw strings, nil, function calls", () => {
  const html = highlight("func Score(p *Pod) error {\n\treturn fmt.Errorf(`raw ${x}`, nil)\n}", "go");
  assert.deepEqual(spans(html, "s"), ["`raw ${x}`"]);
  assert.ok(spans(html, "t").includes("nil"));
  assert.ok(spans(html, "f").includes("Errorf"));
});

test("Rust: macros and lifetimes are not mistaken for chars", () => {
  const html = highlight("fn f<'a>(s: &'a str) -> char { println!(\"x\"); 'c' }", "rust");
  assert.deepEqual(spans(html, "p"), ["println!"]);
  assert.deepEqual(spans(html, "s"), ["&quot;x&quot;", "'c'"]);
});

test("shell: comments, variables, flags, but not hyphens inside words", () => {
  const html = highlight("vllm serve $MODEL --kv-cache-memory 4G  # cap it\nnvidia-smi -L", "bash");
  assert.deepEqual(spans(html, "v"), ["$MODEL"]);
  assert.deepEqual(spans(html, "k"), ["--kv-cache-memory", "-L"]);
  assert.deepEqual(spans(html, "c"), ["# cap it"]);
});

test("YAML keys and JSON keys", () => {
  assert.deepEqual(spans(highlight("spec:\n  replicas: 2 # two\n  - name: x", "yaml"), "t"), ["spec", "replicas", "name"]);
  assert.deepEqual(spans(highlight('{"a": "b", "n": 1}', "json"), "t"), ["&quot;a&quot;", "&quot;n&quot;"]);
});

test("diffs are coloured per line", () => {
  const html = highlight("@@ -1 +1 @@\n-old\n+new\n same", "diff");
  assert.deepEqual(spans(html, "hunk"), ["@@ -1 +1 @@"]);
  assert.deepEqual(spans(html, "del"), ["-old"]);
  assert.deepEqual(spans(html, "add"), ["+new"]);
});

test("unknown or missing languages are escaped and left plain", () => {
  assert.equal(highlight("<log line> & more", ""), "&lt;log line&gt; &amp; more");
  assert.equal(highlight("x", "brainfuck"), "x");
  assert.equal(languageOf("PY"), "python");
  assert.equal(languageOf("text"), null);
});
