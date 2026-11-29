/**
 * Prompt history in the composer (P0-5 of the front-end study: opencode's history entries, Codex's composer history):
 * Up at the box's first line recalls this session's previous message, Down at its last line walks forward and, past
 * the newest, gives back what was being typed. Built from the transcript's own messages, so it survives a restart
 * with nothing kept: the last HISTORY_MAX, a repeat of the one before dropped. Pure: test/unit/code-history.test.ts.
 */
import type { Item } from "./transcript";

export const HISTORY_MAX = 100;

/** The session's sent messages, oldest first: the main agent's, not empty, a repeat of the one before dropped. */
export function promptHistory(items: readonly Item[]): string[] {
  const out: string[] = [];
  for (const i of items) {
    if (i.kind !== "user" || i.owner || !i.text.trim()) continue;
    if (out[out.length - 1] === i.text) continue;
    out.push(i.text);
  }
  return out.slice(-HISTORY_MAX);
}

/** Where a walk through the history stands: `at` steps back from the newest (-1: the draft), and the draft kept. */
export interface HistoryWalk { at: number; draft: string }
export const START_WALK: HistoryWalk = { at: -1, draft: "" };

/** One step up (older) or down (newer): the walk and the box's new text, or null where there is nowhere to go. */
export function step(history: readonly string[], walk: HistoryWalk, dir: "up" | "down", current: string): { walk: HistoryWalk; text: string } | null {
  const n = history.length;
  if (dir === "up") {
    if (walk.at >= n - 1) return null;
    const draft = walk.at === -1 ? current : walk.draft;
    const at = walk.at + 1;
    return { walk: { at, draft }, text: history[n - 1 - at] };
  }
  if (walk.at === -1) return null;
  const at = walk.at - 1;
  return { walk: { at, draft: walk.draft }, text: at === -1 ? walk.draft : history[n - 1 - at] };
}

/** Whether the caret (no selection) is on the box's first line (for Up) or its last (for Down). */
export function atEdge(value: string, start: number, end: number, dir: "up" | "down"): boolean {
  if (start !== end) return false;
  return dir === "up" ? !value.slice(0, start).includes("\n") : !value.slice(end).includes("\n");
}
