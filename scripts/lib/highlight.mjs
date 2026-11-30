/**
 * Syntax highlighting at build time, so pages need no JavaScript.
 *
 * A small, readable tokenizer rather than a full parser: for each language a
 * list of rules is tried in order at the current position, and the first that
 * matches wins. Words are matched whole and then looked up in keyword and type
 * lists, so `format` is never coloured as the keyword `for`. Anything no rule
 * matches is plain text. That is enough for the snippets in posts: Python,
 * C / C++ / CUDA, Go, Rust, shell, YAML, JSON and diffs.
 *
 * Token classes (styled in assets/style.css, GitHub's colours):
 *   hl-c comment   hl-s string   hl-n number   hl-k keyword   hl-t type/builtin
 *   hl-f function  hl-p preprocessor, decorator, macro   hl-v variable
 *   hl-add / hl-del / hl-hunk  diff lines
 */

const escapeHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const words = (s) => new Set(s.split(/\s+/).filter(Boolean));

const NUMBER = /0[xX][0-9a-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?[a-zA-Z]*/y;
const WORD = /[A-Za-z_][A-Za-z0-9_]*/y;
const DQ_STRING = /"(?:[^"\\\n]|\\.)*"/y;
const SQ_STRING = /'(?:[^'\\\n]|\\.)*'/y;

/**
 * Language definitions. `rules` are [class, sticky regex]; `keywords`,
 * `types` and `builtins` classify whole words.
 */
const LANGUAGES = {
  python: {
    rules: [
      ["c", /#.*/y],
      ["s", /[rRbBfFuU]{0,2}(?:"""[\s\S]*?"""|'''[\s\S]*?''')/y],
      ["s", /[rRbBfFuU]{0,2}(?:"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/y],
      ["p", /@[A-Za-z_][\w.]*/y],
    ],
    keywords: words(`and as assert async await break class continue def del elif else except finally for from
      global if import in is lambda nonlocal not or pass raise return try while with yield match case`),
    types: words(`int float str bool bytes list dict set tuple object type None True False self cls`),
    builtins: words(`print len range enumerate zip open super isinstance getattr setattr hasattr min max sum sorted`),
  },
  c: {
    rules: [
      ["c", /\/\/.*/y],
      ["c", /\/\*[\s\S]*?\*\//y],
      ["p", /#\s*[a-z]+(?:[ \t]+<[^>\n]*>)?/y],
      ["s", DQ_STRING],
      ["s", SQ_STRING],
    ],
    keywords: words(`auto break case catch class const constexpr continue default delete do else enum explicit
      extern for friend goto if inline namespace new noexcept operator private protected public register
      return sizeof static static_cast struct switch template this throw try typedef typename union using
      virtual volatile while __global__ __device__ __host__ __shared__ __constant__ __restrict__ __forceinline__`),
    types: words(`void bool char short int long float double signed unsigned size_t int8_t int16_t int32_t
      int64_t uint8_t uint16_t uint32_t uint64_t half dim3 float2 float4 int2 int4 cudaError_t cudaStream_t
      true false nullptr NULL threadIdx blockIdx blockDim gridDim warpSize`),
    builtins: words(`__syncthreads __syncwarp atomicAdd cudaMalloc cudaMemcpy cudaFree cudaDeviceSynchronize
      printf malloc free memcpy`),
  },
  go: {
    rules: [
      ["c", /\/\/.*/y],
      ["c", /\/\*[\s\S]*?\*\//y],
      ["s", /`[^`]*`/y],
      ["s", DQ_STRING],
      ["s", SQ_STRING],
    ],
    keywords: words(`break case chan const continue default defer else fallthrough for func go goto if import
      interface map package range return select struct switch type var`),
    types: words(`bool byte complex64 complex128 error float32 float64 int int8 int16 int32 int64 rune string
      uint uint8 uint16 uint32 uint64 uintptr any true false nil iota`),
    builtins: words(`append cap close copy delete len make new panic print println recover min max clear`),
  },
  rust: {
    rules: [
      ["c", /\/\/.*/y],
      ["c", /\/\*[\s\S]*?\*\//y],
      ["s", /b?r#*"[\s\S]*?"#*/y],
      ["s", /b?"(?:[^"\\]|\\.)*"/y],
      ["s", /b?'(?:[^'\\\n]|\\.)'/y], // a char literal; a lifetime like 'a has no closing quote
      ["p", /#!?\[[^\]\n]*\]/y],
      ["p", /[A-Za-z_]\w*!/y], // macros: println!, vec!
    ],
    keywords: words(`as async await break const continue crate dyn else enum extern fn for if impl in let loop
      match mod move mut pub ref return self Self static struct super trait type unsafe use where while`),
    types: words(`bool char str String i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 Vec Option
      Result Box Rc Arc Some None Ok Err true false`),
    builtins: words(``),
  },
  shell: {
    rules: [
      ["c", /(?<=^|\s)#.*/my],
      ["s", DQ_STRING],
      ["s", SQ_STRING],
      ["v", /\$\{[^}\n]*\}|\$[A-Za-z_][A-Za-z0-9_]*|\$[0-9@#?*!$-]/y],
      ["k", /(?<![\w-])--?[A-Za-z][\w-]*/y], // flags: -v, --kv-cache-memory
    ],
    keywords: words(`if then else elif fi for in do done while until case esac function return export local
      set unset sudo`),
    types: words(``),
    builtins: words(`echo cd ls cat grep sed awk curl git kubectl helm docker python python3 pip node npm
      nvidia-smi vllm make cmake`),
  },
  yaml: {
    rules: [
      ["c", /(?<=^|\s)#.*/my],
      ["t", /(?<=^[ \t-]*)[A-Za-z_][\w.-]*(?=\s*:(?:\s|$))/my], // keys
      ["s", DQ_STRING],
      ["s", SQ_STRING],
    ],
    keywords: words(`true false null yes no on off`),
    types: words(``),
    builtins: words(``),
  },
  json: {
    rules: [
      ["t", /"(?:[^"\\\n]|\\.)*"(?=\s*:)/y], // keys
      ["s", DQ_STRING],
    ],
    keywords: words(`true false null`),
    types: words(``),
    builtins: words(``),
  },
};

const ALIASES = {
  py: "python",
  python3: "python",
  cpp: "c",
  "c++": "c",
  cc: "c",
  h: "c",
  cu: "c",
  cuda: "c",
  golang: "go",
  rs: "rust",
  sh: "shell",
  bash: "shell",
  zsh: "shell",
  console: "shell",
  powershell: "shell",
  yml: "yaml",
};

/** The language definition for a fence's info string, or null if not supported. */
export function languageOf(lang) {
  const key = String(lang || "").toLowerCase();
  if (key === "diff" || key === "patch") return "diff";
  const name = ALIASES[key] || key;
  return LANGUAGES[name] ? name : null;
}

const span = (cls, text) => `<span class="hl-${cls}">${escapeHtml(text)}</span>`;

/** Diffs are coloured per line rather than per token. */
function highlightDiff(code) {
  return code
    .split("\n")
    .map((line) => {
      if (/^(\+\+\+|---)\s/.test(line)) return span("k", line);
      if (line.startsWith("@@")) return span("hunk", line);
      if (line.startsWith("+")) return span("add", line);
      if (line.startsWith("-")) return span("del", line);
      return escapeHtml(line);
    })
    .join("\n");
}

/**
 * HTML for a code block: escaped, with <span class="hl-…"> around tokens.
 * Unknown or missing languages come back escaped and uncoloured.
 */
export function highlight(code, lang) {
  const name = languageOf(lang);
  if (!name) return escapeHtml(code);
  if (name === "diff") return highlightDiff(code);

  const { rules, keywords, types, builtins } = LANGUAGES[name];
  let out = "";
  let plain = "";
  const flush = () => {
    out += escapeHtml(plain);
    plain = "";
  };

  let i = 0;
  while (i < code.length) {
    let matched = false;

    for (const [cls, re] of rules) {
      re.lastIndex = i;
      const m = re.exec(code);
      if (m && m.index === i && m[0].length) {
        flush();
        out += span(cls, m[0]);
        i += m[0].length;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    // A number only where a word could not continue (so x2 stays one word).
    if (!/[A-Za-z0-9_]/.test(code[i - 1] || "")) {
      NUMBER.lastIndex = i;
      const n = NUMBER.exec(code);
      if (n && n.index === i && /\d/.test(code[i])) {
        flush();
        out += span("n", n[0]);
        i += n[0].length;
        continue;
      }
    }

    WORD.lastIndex = i;
    const w = WORD.exec(code);
    if (w && w.index === i && !/[A-Za-z0-9_]/.test(code[i - 1] || "")) {
      const word = w[0];
      const callsFunction = /^\s*\(/.test(code.slice(i + word.length, i + word.length + 8));
      let cls = null;
      if (keywords.has(word)) cls = "k";
      else if (types.has(word)) cls = "t";
      else if (builtins.has(word) || callsFunction) cls = "f";
      if (cls) {
        flush();
        out += span(cls, word);
      } else {
        plain += word;
      }
      i += word.length;
      continue;
    }

    plain += code[i];
    i += 1;
  }
  flush();
  return out;
}
