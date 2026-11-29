/**
 * The coding transcript's rows (app/renderer/code/activity.ts): calls fold into activity groups named by what they
 * did, an edit is a file row and a sub-agent an event row, and a line's words say what a call did and how it ended.
 */
import { describe, expect, it } from "vitest";
import { activityRows, agentLine, commandLine, countParts, createsFile, editCounts, elapsedWords, endTag, foldOutput, groupLabel, groupWords, lineWords } from "../../app/renderer/code/activity";
import { moreLines } from "../../app/renderer/code/copy-session";
import type { Item, ToolItem } from "../../app/renderer/code/transcript";

let n = 0;
const tool = (o: Partial<ToolItem>): ToolItem => ({ kind: "tool", key: `k${++n}`, toolCallId: `c${n}`, tool: "view", args: null, output: "", outputCut: false, lastSequence: -1, state: "done", fileEdits: [], ...o });
const read = (path: string, o: Partial<ToolItem> = {}) => tool({ tool: "view", args: { path }, ...o });
const grep = (pattern: string) => tool({ tool: "grep", args: { pattern, path: "src" } });
const bash = (command: string, o: Partial<ToolItem> = {}) => tool({ tool: "bash", command, exitCode: 0, ...o });
const say = (text: string): Item => ({ kind: "assistant", key: `a${++n}`, messageId: `m${n}`, text, streaming: false });
const think = (): Item => ({ kind: "reasoning", key: `r${++n}`, reasoningId: `r${n}`, text: "Hmm", streaming: false });

describe("activity rows", () => {
  it("folds consecutive calls into one group, with the reasoning between them, under its first call's key", () => {
    const a = read("/x/src/login.ts"), r = think(), b = grep("redirect");
    const rows = activityRows([say("Looking."), a, r, b, say("Found it.")]);
    expect(rows.map(x => x.kind)).toEqual(["item", "group", "item"]);
    const g = rows[1] as Extract<typeof rows[number], { kind: "group" }>;
    expect(g.key).toBe(`g:${a.key}`);
    expect(g.items).toEqual([a, r, b]);
    expect(g.live).toBe(false);
  });

  it("keeps one call a line, and reasoning after a run's last call out of the group", () => {
    const a = read("/x/a.ts"), r = think();
    expect(activityRows([a, r, say("Done.")]).map(x => x.kind)).toEqual(["line", "item", "item"]);
    const b = read("/x/b.ts");
    const rows = activityRows([a, b, r]);
    expect(rows.map(x => x.kind)).toEqual(["group", "item"]);
  });

  it("makes an edit a file row and a sub-agent an event row, each ending the run before it", () => {
    const edit = tool({ tool: "edit", args: { path: "/x/a.ts" }, fileEdits: [{ path: "/x/a.ts", kind: "edit" }] });
    const agent = tool({ tool: "task", agent: { name: "explore", displayName: "Explore", state: "running" } });
    const rows = activityRows([read("/x/a.ts"), read("/x/b.ts"), edit, agent, bash("npm test")]);
    expect(rows.map(x => x.kind)).toEqual(["group", "file", "event", "line"]);
  });

  it("never folds the person's own command away, and draws a group running while any call in it runs", () => {
    const mine = bash("git status", { userRequested: true });
    expect(activityRows([read("/x/a.ts"), mine, read("/x/b.ts")]).map(x => x.kind)).toEqual(["line", "line", "line"]);
    const g = activityRows([read("/x/a.ts"), bash("npm test", { state: "running", exitCode: undefined })])[0];
    expect(g).toMatchObject({ kind: "group", live: true });
  });

  it("keeps a group's key as its run grows, so opening it survives a redraw", () => {
    const a = read("/x/a.ts"), b = read("/x/b.ts"), c = read("/x/c.ts");
    expect(activityRows([a, b])[0].key).toBe(activityRows([a, b, c])[0].key);
  });
});

describe("activity labels", () => {
  it("names two files or fewer and counts past that, and counts searches", () => {
    expect(groupWords(groupLabel([read("/x/src/login.ts"), read("/x/src/oauth.ts")]))).toBe("Explored src/login.ts, src/oauth.ts");
    expect(groupWords(groupLabel([read("/x/a.ts"), read("/x/b.ts"), read("/x/c.ts"), grep("a"), grep("b")]))).toBe("Explored 3 files, 2 searches");
    // The same file read twice is named once.
    expect(groupWords(groupLabel([read("/x/a.ts"), read("/x/a.ts")]))).toBe("Explored x/a.ts");
  });

  it("puts commands first and never quotes one, then what else it did", () => {
    const l = groupLabel([bash("rm -rf build && npm test"), bash("npm run lint"), read("/x/a.ts"), read("/x/b.ts"), read("/x/c.ts"), grep("x")]);
    expect(groupWords(l)).toBe("Ran 2 commands · read 3 files, 1 search");
    expect(groupWords(l)).not.toContain("npm");
  });

  it("names one MCP server, counts other tools, and says how many failed in words", () => {
    const mcp = (t: string) => tool({ tool: t, mcp: { server: "github-mcp", tool: t } });
    expect(groupWords(groupLabel([mcp("list_issues"), mcp("get_issue"), read("/x/a.ts")]))).toBe("Used “github-mcp” · read x/a.ts");
    expect(groupWords(groupLabel([tool({ tool: "think" }), tool({ tool: "plan" })]))).toBe("Used 2 tools");
    expect(groupWords(groupLabel([bash("npm test", { exitCode: 1, state: "failed" }), bash("ls")]))).toBe("Ran 2 commands · 1 failed");
  });

  it("speaks in the present while a call in the group runs", () => {
    expect(groupLabel([bash("npm test", { state: "running" }), read("/x/a.ts")], true).verb).toBe("Running");
    expect(groupLabel([read("/x/a.ts"), grep("x")], true).verb).toBe("Exploring");
  });
});

describe("activity lines", () => {
  it("says what a call did and on what", () => {
    expect(lineWords(read("/home/me/app/src/login.ts"))).toEqual({ verb: "Read", object: "src/login.ts" });
    expect(lineWords(grep("res.redirect"))).toEqual({ verb: "Searched for", object: "“res.redirect” in src" });
    expect(lineWords(bash("npm test -- login"))).toEqual({ verb: "Ran", object: "npm test -- login" });
    expect(lineWords(tool({ tool: "web_fetch", args: { url: "https://example.com" }, state: "running" }))).toEqual({ verb: "Fetching", object: "https://example.com" });
  });

  it("tags only a call that didn't go well: an exit code other than 0, or a failure", () => {
    expect(endTag({ state: "done", exitCode: 0 })).toBeUndefined();
    expect(endTag({ state: "failed", exitCode: 1 })).toBe("Exit 1");
    expect(endTag({ state: "failed" })).toBe("Failed");
    expect(endTag({ state: "running" })).toBeUndefined();
    expect(lineWords(bash("npm test", { state: "failed", exitCode: 2 })).tag).toBe("Exit 2");
  });

  it("counts an edit's lines from its diff and shows only the non-zero sides, in signs and words", () => {
    const c = editCounts("@@ -1,2 +1,3 @@\n a\n-b\n+c\n+d\n")!;
    expect(c).toEqual({ added: 2, removed: 1 });
    expect(countParts(c)).toEqual({ add: "+2", del: "−1", said: "2 lines added, 1 line removed" });
    expect(countParts({ added: 4, removed: 0 })).toEqual({ add: "+4", said: "4 lines added" });
    expect(editCounts(undefined)).toBeNull();
    expect(createsFile(tool({ tool: "create" }))).toBe(true);
    expect(createsFile(tool({ tool: "edit", fileEdits: [{ path: "/a", kind: "create" }] }))).toBe(true);
    expect(createsFile(tool({ tool: "edit", fileEdits: [{ path: "/a", kind: "edit" }] }))).toBe(false);
  });

  it("says how a sub-agent went in a few words, and a span of time as a row says it", () => {
    expect(agentLine({ state: "done", durationMs: 9_400, totalToolCalls: 2 })).toBe("9 s · 2 steps");
    expect(agentLine({ state: "running" })).toBe("Working…");
    expect(agentLine({ state: "failed" })).toBe("Failed");
    expect(elapsedWords(72_000)).toBe("1 min 12 s");
    expect(elapsedWords(3_780_000)).toBe("1 h 3 min");
    expect(elapsedWords(120_000)).toBe("2 min");
  });

  it("shows a command's output as a console: colour codes gone, the first 5 and last 15 lines and how many between", () => {
    const lines = Array.from({ length: 60 }, (_, i) => `\u001b[32mline ${i + 1}\u001b[0m`).join("\n");
    const f = foldOutput(`${lines}\n`);
    expect(f.head.split("\n")).toEqual(["line 1", "line 2", "line 3", "line 4", "line 5"]);
    expect(f.hidden).toBe(40);
    expect(f.tail.split("\n")[0]).toBe("line 46");
    expect(f.tail.split("\n").at(-1)).toBe("line 60");
    // eslint-disable-next-line no-control-regex -- the colour codes the console-like output strips start with ESC
    expect(foldOutput(lines, true)).toEqual({ head: lines.replace(/\u001b\[\d+m/g, ""), hidden: 0, tail: "" });
    expect(foldOutput("a\nb").hidden).toBe(0);
    expect(moreLines(40)).toBe("… 40 more lines");
  });

  it("cuts a command to one line for its row", () => {
    expect(commandLine("cat <<EOF\nhello\nEOF")).toBe("cat <<EOF …");
    expect(commandLine("x".repeat(200))).toHaveLength(120);
  });
});
