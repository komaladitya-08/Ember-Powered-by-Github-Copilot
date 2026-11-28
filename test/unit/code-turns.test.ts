/**
 * What a turn did, from the transcript alone (app/renderer/code/turns.ts), and the composer's capsules' words and
 * to-do (lane.ts): the files a turn changed with their counts, how long it took, the to-do in hand.
 */
import { describe, expect, it } from "vitest";
import * as copy from "../../app/renderer/code/copy-session";
import { currentTodo } from "../../app/renderer/code/lane";
import type { Todo } from "../../app/renderer/code/plan-model";
import type { Item, ToolItem } from "../../app/renderer/code/transcript";
import { changesIn, editDiff, lastTurn, spanOf } from "../../app/renderer/code/turns";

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
