/**
 * What a sent message offers (app/renderer/code/message-actions.ts): only a message the SDK has can be gone back to or
 * forked from, going back waits for the turn to end, and a resend puts the files back only where asked and possible.
 */
import { describe, expect, it } from "vitest";
import * as copy from "../../app/renderer/code/copy-session";
import { messageActions, resendMode } from "../../app/renderer/code/message-actions";
import { EMPTY_TRANSCRIPT, reduceEvent, type UserItem } from "../../app/renderer/code/transcript";

describe("a sent message's actions", () => {
  it("offers Edit and resend, Rewind to here, Fork from here and Copy, in that order", () => {
    expect(messageActions({ eventId: "e1" }, false).map(a => [a.label, a.disabled])).toEqual([
      ["Edit and resend…", false], ["Rewind to here…", false], ["Fork from here", false], ["Copy", false],
    ]);
  });

  it("goes back or forks only from a message the SDK has, and goes back only between turns", () => {
    expect(messageActions({ local: true }, false).filter(a => !a.disabled).map(a => a.id)).toEqual(["copy"]);
    expect(messageActions({ eventId: "e1", problem: "Not sent." }, false).filter(a => !a.disabled).map(a => a.id)).toEqual(["copy"]);
    expect(messageActions({ eventId: "e1" }, true).filter(a => !a.disabled).map(a => a.id)).toEqual(["fork", "copy"]);
  });

  it("puts the files back on a resend only where asked and the SDK can", () => {
    expect(resendMode(true, true)).toBe("conversation-and-files");
    expect(resendMode(true, false)).toBe("conversation");
    expect(resendMode(false, true)).toBe("conversation");
  });

  it("knows a confirmed message by its event's id", () => {
    const t = reduceEvent(EMPTY_TRANSCRIPT, { id: "ev-9", timestamp: "2026-11-28T10:00:00Z", type: "user.message", data: { content: "Hi" } });
    expect((t.items[0] as UserItem).eventId).toBe("ev-9");
  });

  it("words the edit: what sending does and what would be put back", () => {
    expect(copy.restoreFilesHint(["src/a.ts", "src/b.ts"])).toBe("2 files: src/a.ts, src/b.ts");
    expect(copy.restoreFilesHint(["a", "b", "c", "d"])).toBe("4 files: a, b, c, …");
    expect(copy.restoreFilesHint([])).toBe("No file changed since then.");
    expect(copy.editFailed("The session is busy.")).toBe("It couldn't go back to before that message: The session is busy.");
    expect(copy.EDITING_LEAD).toBe("Editing a message you sent. Sending goes back to before it, then sends this in its place.");
  });
});
