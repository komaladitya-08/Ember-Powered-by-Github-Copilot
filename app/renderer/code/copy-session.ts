/**
 * The coding window's words for what its transcript and composer gained from the front-end study (activity rows, the
 * docked request, the working line, message actions, history, the turn's summary): constants and pure functions, as
 * copy.ts (sentence case, British spelling, curly double quotes round names, a single "…" for what is in progress or
 * opens something, no raw errors). Kept apart from copy.ts so the two grow without treading on each other. Pinned in
 * test/unit/code-session-copy.test.ts.
 */
import { WORKING, intentLine } from "./copy";

// ───── Requests docked in the composer's place ─────
/** Which of several waiting requests the dock shows. */
export function dockCount(n: number, of: number): string { return `${n.toLocaleString("en-GB")} of ${of.toLocaleString("en-GB")}`; }
export function dockLabel(waiting: number): string { return waiting === 1 ? "Copilot is waiting for you" : `Copilot is waiting for you: ${waiting.toLocaleString("en-GB")} requests`; }
export const DOCK_PREVIOUS = "Previous request";
export const DOCK_NEXT = "Next request";
/** Said when a key that grants came before the card had been in view whole a moment. */
export const KEYS_WAIT = "Read the request through first: its keys answer once all of it has been in view a moment.";
/** The transcript's line for a request that waits in the dock, and its button. */
export function waitingLine(title: string): string { return `Waiting for you: ${title}`; }
export const ANSWER_IT = "Answer";
export function answerLabel(title: string): string { return `Answer: ${title}`; }

// ───── The working line under a running turn ─────
/** What the working line says (and a screen reader hears): Copilot's own word for what it is doing, else that it works. */
export function workingWords(intent: string | undefined): string { return intent?.trim() ? intentLine(intent.trim()) : WORKING; }
/** The key that stops the turn, named on the working line (Escape in the empty message box). */
export const ESC_STOPS = "Esc stops";

// ───── The composer ─────
/** What the box's keys do while a turn runs (its button's and the box's description), with the modifier this page holds. */
export function busyHint(mod: "Command" | "Ctrl"): string {
  return `Enter queues your message for after this turn. ${mod}+Enter steers the turn with it now. Escape with nothing typed stops the turn.`;
}

/** The model a sub-agent ran on, under its row. */
export function agentModel(model: string): string { return `On ${model}`; }
