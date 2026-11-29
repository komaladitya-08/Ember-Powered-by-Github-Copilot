/**
 * The window's keys (app/renderer/code/sidebar.ts `adjacentSession`, copy-session.ts `shortcutList`): Alt+Up and
 * Alt+Down follow the sidebar's order as shown, and the sheet and the palette name every key from one list.
 */
import { describe, expect, it } from "vitest";
import type { CodeSessionRow } from "../../app/shared/code";
import { chordWords, shortcutList } from "../../app/renderer/code/copy-session";
import { adjacentSession } from "../../app/renderer/code/sidebar";
import { EMPTY_STATE, listed, setUi } from "../../app/renderer/code/store";

const row = (id: string, projectId: string, o: Partial<CodeSessionRow> = {}): CodeSessionRow => ({
  id, projectId, name: id, folder: "/x", isolation: "folder", permissionMode: "manual", agentMode: "interactive", open: true, busy: false, pending: 0, unread: 0,
  pinned: false, archived: false, createdBy: "user", createdAt: 0, updatedAt: 0, ...o,
});

describe("moving between sessions by key", () => {
  const s = listed(EMPTY_STATE, {
    projects: [{ id: "p1", folder: "/a", name: "a" }, { id: "p2", folder: "/b", name: "b" }],
    sessions: [row("one", "p1", { pinned: true }), row("two", "p1", { updatedAt: 5 }), row("three", "p2"), row("old", "p2", { archived: true })],
  });

  it("follows the sidebar's order (pinned first), across projects, and stops at either end", () => {
    expect(adjacentSession(s, "one", 1)).toBe("two");
    expect(adjacentSession(s, "two", 1)).toBe("three");
    expect(adjacentSession(s, "three", 1)).toBeNull();
    expect(adjacentSession(s, "one", -1)).toBeNull();
    expect(adjacentSession(s, null, 1)).toBe("one");
    expect(adjacentSession(s, null, -1)).toBe("three");
  });

  it("skips a folded project's sessions and archived ones", () => {
    expect(adjacentSession(setUi(s, { folded: ["p2"] }), "two", 1)).toBeNull();
    expect(adjacentSession(s, "three", 1)).not.toBe("old");
  });

  it("names every key once, with the page's modifier", () => {
    const list = shortcutList("Command");
    expect(list[0]).toEqual({ keys: ["Command", "K"], what: "Open the command palette" });
    expect(new Set(list.map(x => x.what)).size).toBe(list.length);
    expect(chordWords(["Ctrl", "/"])).toBe("Ctrl+/");
    expect(chordWords(["1", "9"])).toBe("1–9");
    expect(chordWords(["F2"])).toBe("F2");
  });
});
