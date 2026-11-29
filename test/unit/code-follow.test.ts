/**
 * Following the coding transcript (app/renderer/code/follow.ts): it stops only on the reader's intent, never as content
 * grows, counts what came meanwhile, and follows again at the end or on a jump.
 */
import { describe, expect, it } from "vitest";
import { jumpWords } from "../../app/renderer/code/copy-session";
import { FOLLOWING, UP_KEYS, atEnd, detach, grew, reattach } from "../../app/renderer/code/follow";

describe("following the transcript", () => {
  it("keeps following however much comes, and stops only when the reader looks away", () => {
    expect(grew(FOLLOWING, 5)).toBe(FOLLOWING);
    const away = detach(FOLLOWING);
    expect(away).toEqual({ following: false, unseen: 0 });
    expect(detach(away)).toBe(away);
  });

  it("counts what comes while it doesn't follow, and follows again at the end", () => {
    let f = detach(FOLLOWING);
    f = grew(f, 2);
    f = grew(f, 1);
    expect(f).toEqual({ following: false, unseen: 3 });
    expect(grew(f, 0)).toBe(f);
    expect(reattach(f)).toEqual(FOLLOWING);
    expect(reattach(FOLLOWING)).toBe(FOLLOWING);
  });

  it("is at the end within 2px, and reads PageUp, Home and Up as looking back", () => {
    expect(atEnd(1000, 598, 400)).toBe(true);
    expect(atEnd(1000, 590, 400)).toBe(false);
    expect([...UP_KEYS]).toEqual(["PageUp", "Home", "ArrowUp"]);
  });

  it("names the button with what came", () => {
    expect(jumpWords(0)).toBe("Jump to latest");
    expect(jumpWords(3)).toBe("Jump to latest · 3 new");
  });
});
