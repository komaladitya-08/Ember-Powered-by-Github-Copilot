/**
 * Syntax highlighting as tokens (app/renderer/code/highlight.ts): words and a class each, never markup; the words put
 * back together are always the code exactly; unknown languages and long blocks stay plain.
 */
import { describe, expect, it } from "vitest";
import { HIGHLIGHT_MAX_LINES, langOf, tokenize, type Token } from "../../app/renderer/code/highlight";

const of = (tokens: Token[], c: Token["c"]) => tokens.filter(t => t.c === c).map(t => t.s.trim());

describe("highlighting", () => {
  it("names a language from a code block's info string or a file's name", () => {
    expect(langOf("ts")).toBe("js");
    expect(langOf("TypeScript")).toBe("js");
    expect(langOf("src/login.ts")).toBe("js");
    expect(langOf("bash")).toBe("sh");
    expect(langOf("README.md")).toBeNull();
    expect(langOf("")).toBeNull();
    expect(langOf("python title=x.py")).toBe("py");
  });

  it("marks TypeScript's keywords, strings, numbers, comments, calls and types, and keeps every character", () => {
    const code = "// limit\nexport function limit(store: Store, perMinute = 100) {\n  const key = `rate:${id}`;\n  return \"x\" + store.incr(key, 60);\n}";
    const t = tokenize(code, "ts");
    expect(t.map(x => x.s).join("")).toBe(code);
    expect(of(t, "com")).toEqual(["// limit"]);
    expect(of(t, "kw")).toEqual(["export", "function", "const", "return"]);
    expect(of(t, "num")).toEqual(["100", "60"]);
    expect(of(t, "str")).toEqual(["`rate:${id}`", "\"x\""]);
    expect(of(t, "fn")).toEqual(["limit", "incr"]);
    expect(of(t, "type")).toEqual(["Store"]);
  });

  it("reads Python's triple-quoted strings and decorators, the shell's variables, SQL in any case", () => {
    const py = tokenize("@app.route\ndef f():\n    \"\"\"Doc\nmore\"\"\"\n    return None  # done", "python");
    expect(of(py, "meta")).toEqual(["@app.route"]);
    expect(of(py, "str")).toEqual(["\"\"\"Doc\nmore\"\"\""]);
    expect(of(py, "lit")).toEqual(["None"]);
    expect(of(py, "com")).toEqual(["# done"]);
    expect(of(tokenize("echo \"$HOME\" $PATH # x", "bash"), "type")).toEqual(["$PATH"]);
    expect(of(tokenize("SELECT id FROM users WHERE x = 1", "sql"), "kw")).toEqual(["SELECT", "FROM", "WHERE"]);
  });

  it("ends an unclosed string at its line, so the next line is read", () => {
    const t = tokenize("const a = \"open\nconst b = 2;", "js");
    expect(of(t, "kw")).toEqual(["const", "const"]);
    expect(of(t, "num")).toEqual(["2"]);
  });

  it("marks a diff's lines whole, the sign in their words", () => {
    expect(tokenize("@@ -1 +1 @@\n-a\n+b\n c", "diff").map(t => t.c)).toEqual(["meta", "del", "add", ""]);
  });

  it("leaves unknown languages and very long blocks plain", () => {
    expect(tokenize("x = 1", "brainfuck")).toEqual([{ c: "", s: "x = 1" }]);
    expect(tokenize("x = 1", undefined)).toEqual([{ c: "", s: "x = 1" }]);
    const long = "a\n".repeat(HIGHLIGHT_MAX_LINES + 1);
    expect(tokenize(long, "js")).toEqual([{ c: "", s: long }]);
  });
});
