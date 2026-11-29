/**
 * Syntax highlighting for code blocks and diffs (P1-4 of the front-end study), as tokens: a small scanner per language
 * family (TypeScript and JavaScript, JSON, shell, Python, CSS, HTML and XML, YAML, Go, Rust, the C family with Java and
 * C#, SQL, diff) that marks comments, strings, numbers, keywords, literals, functions and types. It returns words and a
 * class for each, never markup: markdown-dom.ts and diff-view.ts build the spans with textContent. No dependency: the
 * front-end study proposed Prism's tokenizer, but adding a package would change the shared node_modules and lockfile
 * that another stream of work in this folder also changes, so this covers the common languages instead. Unknown
 * languages, and blocks over HIGHLIGHT_MAX_LINES, stay plain. Pure: test/unit/code-highlight.test.ts.
 */

export type TokenClass = "" | "com" | "str" | "num" | "kw" | "lit" | "fn" | "type" | "add" | "del" | "meta";
export interface Token { c: TokenClass; s: string }

/** Past this many lines a block is drawn plain (it would cost more than it gives). */
export const HIGHLIGHT_MAX_LINES = 2_000;

interface Grammar {
  line?: string[];
  block?: [string, string][];
  strings: string[];
  keywords: ReadonlySet<string>;
  literals: ReadonlySet<string>;
  /** Capitalised names are types (typed languages). */
  types?: boolean;
  caseless?: boolean;
  /** Extra patterns tried first, each with its class. */
  extra?: [RegExp, TokenClass][];
}

const words = (s: string) => new Set(s.split(/\s+/).filter(Boolean));
const JS_KW = words("break case catch class const continue debugger default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while with yield async await as type interface enum implements private public protected readonly declare keyof namespace abstract satisfies");
const C_KW = words("abstract break case catch class const continue default do else enum extends final finally for goto if implements import instanceof interface namespace new package private protected public return static struct switch template this throw try typedef typename union using virtual void volatile while int char long short float double bool boolean byte unsigned signed auto var string override sealed readonly async await sizeof include define");

const GRAMMARS: Record<string, Grammar> = {
  js: { line: ["//"], block: [["/*", "*/"]], strings: ["\"", "'", "`"], keywords: JS_KW, literals: words("true false null undefined NaN Infinity"), types: true },
  json: { strings: ["\""], keywords: words(""), literals: words("true false null") },
  sh: {
    line: ["#"], strings: ["\"", "'"], keywords: words("if then else elif fi for while do done case esac in function return local export source exit until select set unset readonly declare"),
    literals: words("true false"), extra: [[/\$\{?[A-Za-z_][\w]*\}?/y, "type"]],
  },
  py: {
    line: ["#"], strings: ["\"\"\"", "'''", "\"", "'"], keywords: words("and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case"),
    literals: words("True False None self"), types: true, extra: [[/@[A-Za-z_][\w.]*/y, "meta"]],
  },
  css: {
    block: [["/*", "*/"]], strings: ["\"", "'"], keywords: words("important"), literals: words(""),
    extra: [[/@[\w-]+/y, "kw"], [/#[0-9a-fA-F]{3,8}\b/y, "num"], [/-?\d*\.?\d+(?:px|em|rem|%|vh|vw|s|ms|deg|fr)?\b/y, "num"], [/[\w-]+(?=\s*:)/y, "type"]],
  },
  html: {
    block: [["<!--", "-->"]], strings: ["\"", "'"], keywords: words(""), literals: words(""),
    extra: [[/<\/?[A-Za-z][\w:-]*/y, "kw"], [/\/?>/y, "kw"], [/[A-Za-z_:][\w:.-]*(?==)/y, "type"], [/&[\w#]+;/y, "lit"]],
  },
  yaml: { line: ["#"], strings: ["\"", "'"], keywords: words(""), literals: words("true false null yes no on off ~"), extra: [[/[\w./-]+(?=\s*:(?:\s|$))/y, "kw"], [/^-(?=\s)/my, "meta"]] },
  go: { line: ["//"], block: [["/*", "*/"]], strings: ["\"", "'", "`"], keywords: words("break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var"), literals: words("true false nil iota"), types: true },
  rust: {
    line: ["//"], block: [["/*", "*/"]], strings: ["\""], keywords: words("as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self static struct super trait type unsafe use where while"),
    literals: words("true false None Some Ok Err Self"), types: true, extra: [[/[a-z_][\w]*!/y, "fn"], [/'[a-z_]\w*\b(?!')/y, "meta"]],
  },
  c: { line: ["//"], block: [["/*", "*/"]], strings: ["\"", "'"], keywords: C_KW, literals: words("true false null nullptr NULL"), types: true, extra: [[/#\s*\w+/y, "meta"], [/@[A-Za-z_]\w*/y, "meta"]] },
  sql: {
    line: ["--"], block: [["/*", "*/"]], strings: ["'", "\""], caseless: true, literals: words("null true false"),
    keywords: words("select from where insert into values update set delete create table alter drop index join left right inner outer on group by order having limit offset as and or not is in exists distinct union all primary key foreign references default case when then else end begin commit rollback view with returning like between"),
  },
};

const ALIASES: Record<string, string> = {
  js: "js", javascript: "js", jsx: "js", mjs: "js", cjs: "js", ts: "js", typescript: "js", tsx: "js", mts: "js", cts: "js",
  json: "json", jsonc: "json", json5: "json",
  sh: "sh", bash: "sh", shell: "sh", zsh: "sh", console: "sh", shellscript: "sh",
  py: "py", python: "py", python3: "py",
  css: "css", scss: "css", less: "css",
  html: "html", htm: "html", xml: "html", svg: "html", vue: "html", markup: "html",
  yaml: "yaml", yml: "yaml", toml: "yaml", ini: "yaml",
  go: "go", golang: "go", rs: "rust", rust: "rust",
  c: "c", h: "c", cpp: "c", "c++": "c", cc: "c", hpp: "c", cs: "c", csharp: "c", "c#": "c", java: "c", kt: "c", kotlin: "c", swift: "c", dart: "c", scala: "c",
  sql: "sql", psql: "sql", mysql: "sql", sqlite: "sql",
  diff: "diff", patch: "diff",
};

/** The language a code block's info string or a file's name names ("ts", "src/login.ts"), or null. */
export function langOf(name: string | undefined): string | null {
  if (!name) return null;
  const n = name.trim().toLowerCase();
  const word = n.split(/\s+/)[0];
  if (ALIASES[word]) return ALIASES[word];
  const ext = /\.([a-z0-9+#]+)$/.exec(word)?.[1];
  if (ext && ALIASES[ext]) return ALIASES[ext];
  if (/(^|\/)(dockerfile|makefile)$/.test(word)) return "sh";
  return null;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const compiled = new Map<string, RegExp>();

/** The scanner for one grammar: one sticky alternation, in order of precedence. */
function scanner(name: string, g: Grammar): RegExp {
  const had = compiled.get(name);
  if (had) return had;
  const parts: string[] = [];
  for (const [a, b] of g.block ?? []) parts.push(`(?<com>${esc(a)}[\\s\\S]*?(?:${esc(b)}|$))`.replace("?<com>", `?<com${parts.length}>`));
  for (const l of g.line ?? []) parts.push(`(?<com${parts.length}>${esc(l)}[^\\n]*)`);
  g.strings.forEach((q, i) => {
    const body = q.length === 3 ? `${esc(q)}[\\s\\S]*?(?:${esc(q)}|$)` : `${esc(q)}(?:\\\\[\\s\\S]|(?!${esc(q)})[^\\\\${q === "`" ? "" : "\\n"}])*(?:${esc(q)}|(?=\\n)|$)`;
    parts.push(`(?<str${i}>${body})`);
  });
  const re = new RegExp(parts.join("|") || "(?!)", "y");
  compiled.set(name, re);
  return re;
}

const NUMBER = /(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?)n?\b/y;
const IDENT = /[A-Za-z_$][\w$]*/y;

/** `code` as tokens in `lang` (a name langOf reads); one plain token where the language isn't known or it is too long. */
export function tokenize(code: string, lang: string | null | undefined): Token[] {
  const name = lang ? (GRAMMARS[lang] || lang === "diff" ? lang : langOf(lang)) : null;
  if (!name || code.split("\n", HIGHLIGHT_MAX_LINES + 1).length > HIGHLIGHT_MAX_LINES) return [{ c: "", s: code }];
  if (name === "diff") return diffTokens(code);
  const g = GRAMMARS[name];
  const re = scanner(name, g);
  const out: Token[] = [];
  const push = (c: TokenClass, s: string) => { const last = out[out.length - 1]; if (last && last.c === c) last.s += s; else out.push({ c, s }); };
  let i = 0;
  while (i < code.length) {
    let hit = false;
    for (const [x, c] of g.extra ?? []) {
      x.lastIndex = i;
      const m = x.exec(code);
      if (m && m[0]) { push(c, m[0]); i += m[0].length; hit = true; break; }
    }
    if (hit) continue;
    re.lastIndex = i;
    const m = re.exec(code);
    if (m && m[0]) {
      const kind = Object.entries(m.groups ?? {}).find(([, v]) => v !== undefined)?.[0] ?? "";
      push(kind.startsWith("com") ? "com" : "str", m[0]);
      i += m[0].length;
      continue;
    }
    NUMBER.lastIndex = i;
    const prev = code[i - 1] ?? "";
    const num = /[\w$.]/.test(prev) ? null : NUMBER.exec(code);
    if (num) { push("num", num[0]); i += num[0].length; continue; }
    IDENT.lastIndex = i;
    const id = /[\w$]/.test(prev) ? null : IDENT.exec(code);
    if (id) {
      const w = id[0], key = g.caseless ? w.toLowerCase() : w;
      const next = code.slice(i + w.length).match(/^\s*\(/);
      const c: TokenClass = g.keywords.has(key) ? "kw" : g.literals.has(key) ? "lit" : next ? "fn" : g.types && /^[A-Z][a-z0-9]/.test(w) ? "type" : "";
      push(c, w);
      i += w.length;
      continue;
    }
    push("", code[i]);
    i++;
  }
  return out;
}

/** A diff's lines: added, removed and its headers marked by their whole line (the sign stays in the words). */
function diffTokens(code: string): Token[] {
  return code.split(/(?<=\n)/).map(l => ({
    c: l.startsWith("+++") || l.startsWith("---") || l.startsWith("@@") || l.startsWith("diff ") ? "meta" as const : l.startsWith("+") ? "add" as const : l.startsWith("-") ? "del" as const : "" as const,
    s: l,
  }));
}
