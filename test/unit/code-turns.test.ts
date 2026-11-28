/**
 * What a turn did, from the transcript alone (app/renderer/code/turns.ts), and the composer's capsules' words and
 * to-do (lane.ts): the files a turn changed with their counts, how long it took, the to-do in hand.
 */
import { describe, expect, it } from "vitest";
import * as copy from "../../app/renderer/code/copy-session";
import { currentTodo } from "../../app/renderer/code/lane";
import type { Todo } from "../../app/renderer/code/plan-model";
import type { Item, ToolItem } from "../../app/renderer/code/transcript";
import { changesIn, editDiff, lastTurn, retryOf, spanOf, turnSummaries } from "../../app/renderer/code/turns";

let n = 0;
const tool = (o: Partial<ToolItem>): ToolItem => ({ kind: "tool", key: `k${++n}`, toolCallId: `c${n}`, tool: "edit", args: null, output: "", outputCut: false, lastSequence: -1, state: "done", fileEdits: [], ...o });
const you = (text: string): Item => ({ kind: "user", key: `u${++n}`, text, attachments: [] });
const todo = (title: string, status: Todo["status"]): Todo => ({ id: title, title, status, after: [], ready: true });

describe("what a turn did", () => {
  it("is what came after the person's last message", () => {
    const a = tool({}), b = tool({});
    expect(lastTurn([a, you("go"), b])).toEqual([b]);
    expect(lastTurn([a])).toEqual([a]);
  });

  it("lists each changed file once, with its counts where every edit's diff is known", () => {
    const e1 = tool({ args: { path: "/a.ts", old_str: "x", new_str: "y\nz" }, fileEdits: [{ path: "/a.ts", kind: "edit" }] });
    const e2 = tool({ args: { path: "/a.ts", old_str: "p", new_str: "q" }, fileEdits: [{ path: "/a.ts", kind: "edit" }] });
    const e3 = tool({ tool: "create", args: { path: "/b.ts", file_text: "one\ntwo\n" }, fileEdits: [{ path: "/b.ts", kind: "create" }] });
    expect(changesIn([e1, e2, e3], new Map())).toEqual({ files: ["/a.ts", "/b.ts"], added: 5, removed: 2, counted: true });
    // An edit whose diff isn't known: the files are named, not counted.
    const blind = tool({ fileEdits: [{ path: "/c.ts", kind: "edit" }] });
    expect(changesIn([blind], new Map())).toEqual({ files: ["/c.ts"], added: 0, removed: 0, counted: false });
    expect(changesIn([tool({ state: "failed", fileEdits: [{ path: "/d", kind: "edit" }] })], new Map()).files).toEqual([]);
    expect(editDiff(e3)).toBe("@@ -0,0 +1 @@\n+one\n+two");
  });

  it("took from its start to its last call's end", () => {
    const a = tool({ startedAt: "2026-11-28T10:00:05Z", endedAt: "2026-11-28T10:00:20Z" });
    const b = tool({ startedAt: "2026-11-28T10:01:00Z", endedAt: "2026-11-28T10:02:05Z" });
    expect(spanOf([a, b], "2026-11-28T10:00:00Z")).toBe(125_000);
    expect(spanOf([a, b])).toBe(120_000);
    expect(spanOf([tool({})])).toBeNull();
  });
});

describe("a finished turn's summary", () => {
  const user = (text: string, at: string): Item => ({ kind: "user", key: `u${++n}`, text, attachments: [], at });
  const said = (at: string): Item => ({ kind: "assistant", key: `a${++n}`, messageId: `m${n}`, text: "Done.", streaming: false, at });

  it("follows each finished turn's last item: how long, what it changed, when it ended; not the turn under way", () => {
    const edit = tool({ args: { path: "/a.ts", old_str: "x", new_str: "y" }, fileEdits: [{ path: "/a.ts", kind: "edit" }], endedAt: "2026-11-28T10:01:00Z" });
    const r1 = said("2026-11-28T10:02:05Z");
    const u2 = user("More", "2026-11-28T10:05:00Z");
    const r2 = said("2026-11-28T10:05:30Z");
    const top = [user("Go", "2026-11-28T10:00:00Z"), edit, r1, u2, r2];
    const busy = turnSummaries(top, top, true, new Map());
    expect([...busy.keys()]).toEqual([r1.key]);
    expect(busy.get(r1.key)).toMatchObject({ ms: 125_000, stopped: false, changes: { files: ["/a.ts"], added: 1, removed: 1, counted: true } });
    expect([...turnSummaries(top, top, false, new Map()).keys()]).toEqual([r1.key, r2.key]);
  });

  it("says a turn was stopped, and a turn that only talked has no files", () => {
    const top = [user("Go", "2026-11-28T10:00:00Z"), said("2026-11-28T10:00:40Z"), { kind: "note", key: "ab", note: "abort", fields: {} } as Item];
    expect(turnSummaries(top, top, false, new Map()).get("ab")).toMatchObject({ ms: 40_000, stopped: true, changes: { files: [] } });
  });

  it("words it", () => {
    expect(copy.turnWords({ ms: 125_000, stopped: false, files: 3, added: 12, removed: 4, counted: true }, "12:25")).toEqual({ lead: "Worked for 2 min 5 s", files: "3 files changed +12 −4", clock: "12:25" });
    expect(copy.turnWords({ ms: 40_000, stopped: true, files: 0, added: 0, removed: 0, counted: false }, "")).toEqual({ lead: "Stopped after 40 s", files: "", clock: "" });
  });
});

describe("trying a failed turn again", () => {
  const err = (): Item => ({ kind: "problem", key: `p${++n}`, level: "error", message: "429" });
  it("offers the last message again for the error that ended the last turn, not while a turn runs", () => {
    const p = err();
    const top = [you("first"), err(), you("Make it configurable"), tool({ tool: "view" }), p];
    expect(retryOf(top, false, new Map())).toEqual({ problemKey: p.key, text: "Make it configurable", attachments: 0, changed: false });
    expect(retryOf(top, true, new Map())).toBeNull();
    // An older turn's error offers nothing.
    expect(retryOf([you("a"), err(), you("b"), tool({ tool: "view" })], false, new Map())).toBeNull();
  });

  it("says Send again where the turn changed files, and that attachments aren't sent again", () => {
    const edit = tool({ args: { path: "/a", old_str: "x", new_str: "y" }, fileEdits: [{ path: "/a", kind: "edit" }] });
    expect(retryOf([you("go"), edit, err()], false, new Map())?.changed).toBe(true);
    expect(copy.retryNote(true, 0)).toBe("This turn changed files before it stopped: sending your message again starts from them as they are now.");
    expect(copy.retryNote(false, 2)).toBe("Its attachments aren't sent again.");
    expect(copy.retryNote(false, 0)).toBe("");
  });
});

describe("the composer's capsules", () => {
  it("names the to-do in progress, else the next not done, with its place", () => {
    expect(currentTodo([todo("Read", "done"), todo("OAuth", "in-progress"), todo("Tests", "pending")])).toEqual({ title: "OAuth", n: 2, total: 3 });
    expect(currentTodo([todo("Read", "done"), todo("Tests", "pending")])).toEqual({ title: "Tests", n: 2, total: 2 });
    expect(currentTodo([todo("Read", "done")])).toBeNull();
    expect(currentTodo([])).toBeNull();
  });

  it("words the capsules", () => {
    expect(copy.todoCapsule("Do the same in the OAuth callback", 2, 4)).toBe("Do the same in the OAuth callback · 2 of 4");
    expect(copy.todoCapsuleLabel("OAuth", 2, 4)).toBe("To-do 2 of 4: OAuth. Show the plan");
    expect(copy.changesCapsule(3, 12, 4, true)).toBe("3 files changed +12 −4");
    expect(copy.changesCapsule(1, 4, 0, true)).toBe("1 file changed +4");
    expect(copy.changesCapsule(2, 0, 0, false)).toBe("2 files changed");
    expect(copy.reviewLabel(3)).toBe("Review the 3 changed files in Changes");
    expect(copy.stopTaskLabel("Explore")).toBe("Stop “Explore”");
  });
});
