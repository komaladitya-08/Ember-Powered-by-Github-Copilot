/**
 * Whether the transcript follows what comes in (P0-8 of the front-end study: opencode's follow machine, Cline's scroll
 * button). It stops only on the reader's intent (a wheel or a key upwards, a scrollbar dragged, a row opened, which
 * then stays put), never because content grew, and starts again when the reader reaches the end or jumps there.
 * While it doesn't follow, it counts what came, for "Jump to latest". Pure: test/unit/code-follow.test.ts.
 */

export interface Follow { following: boolean; unseen: number }
export const FOLLOWING: Follow = { following: true, unseen: 0 };

/** Keys that read upwards in the transcript (stop following); End jumps to the latest. */
export const UP_KEYS: ReadonlySet<string> = new Set(["PageUp", "Home", "ArrowUp"]);

/** The reader asked to look elsewhere (scrolled up, opened a row): stop following, counting from nothing. */
export function detach(f: Follow): Follow { return f.following ? { following: false, unseen: 0 } : f; }
/** The reader is at the end again, or jumped there: follow. */
export function reattach(f: Follow): Follow { return f.following && !f.unseen ? f : FOLLOWING; }
/** New rows came: followed, nothing changes; else they are counted for the button. */
export function grew(f: Follow, rows: number): Follow { return f.following || rows <= 0 ? f : { following: false, unseen: f.unseen + rows }; }

/** At the end, within 2px (zoom leaves fractions). */
export function atEnd(scrollHeight: number, scrollTop: number, clientHeight: number): boolean {
  return scrollHeight - scrollTop - clientHeight <= 2;
}
