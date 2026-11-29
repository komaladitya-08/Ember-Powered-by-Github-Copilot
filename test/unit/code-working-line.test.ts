/**
 * The working line under a running turn (app/renderer/code/working-line.ts) and the turn's start in the transcript:
 * the running call it names, when the clock starts, and its words.
 */
import { describe, expect, it } from "vitest";
import { ESC_STOPS, workingWords } from "../../app/renderer/code/copy-session";
import { EMPTY_TRANSCRIPT, reduceEvent, type Item, type ToolItem } from "../../app/renderer/code/transcript";
import { runningCall, turnStart } from "../../app/renderer/code/working-line";

let n = 0;
const ev = (type: string, data: unknown, timestamp = "2026-11-28T10:00:00Z") => ({ id: `e${++n}`, timestamp, type, data });
const tool = (o: Partial<ToolItem>): ToolItem => ({ kind: "tool", key: `k${++n}`, toolCallId: `c${n}`, tool: "bash", args: null, output: "", outputCut: false, lastSequence: -1, state: "done", fileEdits: [], ...o });

describe("the working line", () => {
  it("names the newest call still running, never a sub-agent's own row", () => {
    const a = tool({ state: "running", command: "npm test" });
    const agent = tool({ state: "running", agent: { name: "explore", displayName: "Explore", state: "running" } });
    expect(runningCall([a, tool({})] as Item[])).toBe(a);
    expect(runningCall([agent] as Item[])).toBeUndefined();
    expect(runningCall([])).toBeUndefined();
  });

  it("counts from the turn's own start where it is believable, else from when the window saw it", () => {
    const now = Date.parse("2026-11-28T10:01:12Z");
    expect(turnStart({ turnStartedAt: "2026-11-28T10:00:00Z" }, 0, now)).toBe(Date.parse("2026-11-28T10:00:00Z"));
    expect(turnStart({ turnStartedAt: "2026-11-27T10:00:00Z" }, 123, now)).toBe(123);
    expect(turnStart({ turnStartedAt: "2026-11-28T11:00:00Z" }, 123, now)).toBe(123);
    expect(turnStart({}, 7, now)).toBe(7);
  });

  it("says Copilot's intent, else that it works, and names the stop key", () => {
    expect(workingWords("Running the tests")).toBe("Running the tests…");
    expect(workingWords(undefined)).toBe("Working…");
    expect(ESC_STOPS).toBe("Esc stops");
  });
});

describe("a turn's start in the transcript", () => {
  it("is the first turn_start since the person's last message, and goes at idle", () => {
    let t = reduceEvent(EMPTY_TRANSCRIPT, ev("user.message", { content: "Go" }, "2026-11-28T09:59:59Z"));
    t = reduceEvent(t, ev("assistant.turn_start", { turnId: "a" }, "2026-11-28T10:00:00Z"));
    t = reduceEvent(t, ev("assistant.turn_end", { turnId: "a" }, "2026-11-28T10:00:30Z"));
    t = reduceEvent(t, ev("assistant.turn_start", { turnId: "b" }, "2026-11-28T10:00:31Z"));
    expect(t.turnStartedAt).toBe("2026-11-28T10:00:00Z");
    t = reduceEvent(t, ev("user.message", { content: "And this" }, "2026-11-28T10:05:00Z"));
    t = reduceEvent(t, ev("assistant.turn_start", { turnId: "c" }, "2026-11-28T10:05:01Z"));
    expect(t.turnStartedAt).toBe("2026-11-28T10:05:01Z");
    expect(reduceEvent(t, ev("session.idle", {})).turnStartedAt).toBeUndefined();
  });
});
