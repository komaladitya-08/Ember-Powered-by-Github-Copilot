/**
 * Prompt history in the coding composer (app/renderer/code/history.ts): built from the session's own messages, walked
 * with Up and Down at the box's edges, the draft given back past the newest.
 */
import { describe, expect, it } from "vitest";
import { HISTORY_MAX, START_WALK, atEdge, promptHistory, step } from "../../app/renderer/code/history";
import type { Item } from "../../app/renderer/code/transcript";

let n = 0;
const you = (text: string, owner?: string): Item => ({ kind: "user", key: `u${++n}`, text, attachments: [], ...(owner ? { owner } : {}) });
const said = (text: string): Item => ({ kind: "assistant", key: `a${++n}`, messageId: `m${n}`, text, streaming: false });

describe("prompt history", () => {
  it("keeps the session's own messages in order, dropping a repeat of the one before, empty ones and a sub-agent's", () => {
    expect(promptHistory([you("Fix it"), said("Done."), you("Fix it"), you("Test it"), you("  "), you("Sub", "task-1"), you("Fix it")])).toEqual(["Fix it", "Test it", "Fix it"]);
  });

  it("keeps the last 100", () => {
    const h = promptHistory(Array.from({ length: 130 }, (_, i) => you(`m${i}`)));
    expect(h).toHaveLength(HISTORY_MAX);
    expect(h[0]).toBe("m30");
  });

  it("walks back from the newest, stops at the oldest, and gives the draft back past the newest", () => {
    const h = ["one", "two", "three"];
    let w = START_WALK;
    const up = (cur: string) => { const r = step(h, w, "up", cur); if (r) w = r.walk; return r?.text ?? null; };
    const down = (cur: string) => { const r = step(h, w, "down", cur); if (r) w = r.walk; return r?.text ?? null; };
    expect(down("draft")).toBeNull();
    expect(up("my draft")).toBe("three");
    expect(up("three")).toBe("two");
    expect(up("two")).toBe("one");
    expect(up("one")).toBeNull();
    expect(down("one")).toBe("two");
    expect(down("two")).toBe("three");
    expect(down("three")).toBe("my draft");
    expect(down("my draft")).toBeNull();
    expect(step([], START_WALK, "up", "x")).toBeNull();
  });

  it("moves through the history only from the box's first or last line, with no selection", () => {
    expect(atEdge("one line", 3, 3, "up")).toBe(true);
    expect(atEdge("first\nsecond", 8, 8, "up")).toBe(false);
    expect(atEdge("first\nsecond", 2, 2, "down")).toBe(false);
    expect(atEdge("first\nsecond", 8, 8, "down")).toBe(true);
    expect(atEdge("selected", 0, 4, "up")).toBe(false);
  });
});
