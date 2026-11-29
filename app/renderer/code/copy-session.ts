/**
 * The coding window's words for what its transcript and composer gained from the front-end study (activity rows, the
 * docked request, the working line, message actions, history, the turn's summary): constants and pure functions, as
 * copy.ts (sentence case, British spelling, curly double quotes round names, a single "…" for what is in progress or
 * opens something, no raw errors). Kept apart from copy.ts so the two grow without treading on each other. Pinned in
 * test/unit/code-session-copy.test.ts.
 */
import { elapsedWords } from "./activity";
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

// ───── A finished turn's summary ─────
/** "Worked for 2 min 5 s", "3 files changed +12 −4" and the time, each part only where it is known. */
export function turnWords(t: { ms: number | null; stopped: boolean; files: number; added: number; removed: number; counted: boolean }, clock: string): { lead: string; files: string; clock: string } {
  const span = t.ms !== null ? elapsedWords(t.ms) : "";
  const lead = t.stopped ? (span ? `Stopped after ${span}` : "Stopped") : span ? `Worked for ${span}` : "";
  return { lead, files: t.files ? changesCapsule(t.files, t.added, t.removed, t.counted) : "", clock };
}

// ───── Trying a failed turn again ─────
export const TRY_AGAIN = "Try again";
export const SEND_AGAIN = "Send again";
/** Said beside the button: what sending again does (and doesn't). */
export function retryNote(changed: boolean, attachments: number): string {
  const files = changed ? "This turn changed files before it stopped: sending your message again starts from them as they are now." : "";
  const att = attachments ? `${attachments === 1 ? "Its attachment isn't" : "Its attachments aren't"} sent again.` : "";
  return [files, att].filter(Boolean).join(" ");
}

// ───── A command's output ─────
/** The button between a long output's first and last lines, which shows the rest. */
export function moreLines(n: number): string { return `… ${n.toLocaleString("en-GB")} more ${n === 1 ? "line" : "lines"}`; }

// ───── Following the transcript ─────
/** The button back to the end while the transcript doesn't follow, with how many rows came meanwhile. */
export function jumpWords(unseen: number): string { return unseen > 0 ? `Jump to latest · ${unseen.toLocaleString("en-GB")} new` : "Jump to latest"; }

// ───── The working line under a running turn ─────
/** What the working line says (and a screen reader hears): Copilot's own word for what it is doing, else that it works. */
export function workingWords(intent: string | undefined): string { return intent?.trim() ? intentLine(intent.trim()) : WORKING; }
/** The key that stops the turn, named on the working line (Escape in the empty message box). */
export const ESC_STOPS = "Esc stops";

// ───── Message actions ─────
export const COPY_REPLY = "Copy";
export const COPY_REPLY_LABEL = "Copy the reply";
export const MESSAGE_ACTIONS = "Actions for your message";
export const EDIT_RESEND = "Edit and resend…";
export const REWIND_HERE = "Rewind to here…";
export const FORK_HERE = "Fork from here";
export const COPY_MESSAGE = "Copy";
/** The composer's line while it edits a message already sent. */
export const EDITING_LEAD = "Editing a message you sent. Sending goes back to before it, then sends this in its place.";
export const RESTORE_FILES = "Also put the files back as they were before it";
export function restoreFilesHint(paths: readonly string[]): string {
  if (!paths.length) return "No file changed since then.";
  const shown = paths.slice(0, 3).join(", ");
  return `${paths.length.toLocaleString("en-GB")} ${paths.length === 1 ? "file" : "files"}: ${shown}${paths.length > 3 ? ", …" : ""}`;
}
export const NO_RESTORE = "Its files can't be put back, so only the conversation goes back.";
export const CHECKING_RESTORE = "Checking what would be put back…";
export const CANCEL_EDIT = "Cancel editing";
export const EDIT_BUSY = "Copilot is still working. Stop the turn first, then send it again.";
export const EDIT_GONE = "That message can't be gone back to any more. Your words are still in the box.";
export function editFailed(reason: string): string { return `It couldn't go back to before that message: ${reason}`; }

// ───── The capsules over the composer ─────
export const LANE_LABEL = "What the session is working on";
/** The to-do in hand, and where it is in the list. */
export function todoCapsule(title: string, n: number, total: number): string { return `${title} · ${n.toLocaleString("en-GB")} of ${total.toLocaleString("en-GB")}`; }
export function todoCapsuleLabel(title: string, n: number, total: number): string { return `To-do ${n.toLocaleString("en-GB")} of ${total.toLocaleString("en-GB")}: ${title}. Show the plan`; }
export function stopTaskLabel(name: string): string { return `Stop “${name}”`; }
export const STOP_TASK = "Stop";
/** What the last turn changed, from its own edits. */
export function changesCapsule(files: number, added: number, removed: number, counted: boolean): string {
  const what = `${files.toLocaleString("en-GB")} ${files === 1 ? "file" : "files"} changed`;
  if (!counted) return what;
  return [what, added ? `+${added.toLocaleString("en-GB")}` : "", removed ? `−${removed.toLocaleString("en-GB")}` : ""].filter(Boolean).join(" ");
}
export const REVIEW = "Review";
export function reviewLabel(files: number): string { return `Review the ${files === 1 ? "change" : `${files.toLocaleString("en-GB")} changed files`} in Changes`; }

// ───── Pickers ─────
export const PICKER_FILTER = "Filter";
export const PICKER_NONE = "Nothing matches.";
/** A picker chip's name: what it chooses and what is chosen ("Model: GPT-5.5"). */
export function pickerLabel(label: string, value: string): string { return value ? `${label}: ${value}` : label; }

// ───── The sidebar's rows ─────
export function sessionActions(title: string): string { return `Actions for “${title}”`; }
export function renameLabel(title: string): string { return `New name for “${title}”`; }
export const RENAME = "Rename…";
export const PIN = "Pin";
export const UNPIN = "Unpin";
export const ARCHIVE = "Archive";
export const RESTORE = "Restore";
export const FORK = "Fork";
export const DELETE = "Delete…";

// ───── The palette's own entries for the window's keys ─────
export const PREVIOUS_SESSION = "Show the session above";
export const NEXT_SESSION = "Show the session below";
export const RENAME_SESSION = "Rename this session…";
export const JUMP_LATEST = "Jump to latest";

// ───── Keyboard shortcuts ─────
export const SHORTCUTS_TITLE = "Keyboard shortcuts";
export const SHORTCUTS_CLOSE = "Close";
/** The window's own keys, as the sheet and the palette name them (`mod`: Ctrl, or Command on a Mac). */
export function shortcutList(mod: "Command" | "Ctrl"): { keys: string[]; what: string }[] {
  return [
    { keys: [mod, "K"], what: "Open the command palette" },
    { keys: [mod, "/"], what: "Show these keyboard shortcuts" },
    { keys: [mod, "N"], what: "Start a new session" },
    { keys: ["Alt", "Up"], what: "Show the session above in the list" },
    { keys: ["Alt", "Down"], what: "Show the session below in the list" },
    { keys: ["F2"], what: "Rename the session in the list" },
    { keys: ["Enter"], what: "Send, or queue while Copilot works" },
    { keys: [mod, "Enter"], what: "Steer the running turn with what is typed" },
    { keys: ["Escape"], what: "Stop the turn, with nothing typed" },
    { keys: ["Up"], what: "Bring back an earlier message, at the box's first line" },
    { keys: ["End"], what: "Jump to the latest, in the transcript" },
    { keys: ["Y"], what: "Allow once, in a waiting request" },
    { keys: ["A"], what: "Allow for the session, where the request offers it" },
    { keys: ["N"], what: "Don't allow, in a waiting request (Escape too)" },
    { keys: ["1", "9"], what: "Choose an answer to Copilot's question" },
  ];
}
/** A shortcut's keys as one line ("Ctrl+K"; "1–9" for a range). */
export function chordWords(keys: readonly string[]): string { return keys.length === 2 && /^\d$/.test(keys[0]) ? `${keys[0]}–${keys[1]}` : keys.join("+"); }

// ───── Starting a session from a composer ─────
export function startHeading(project: string | undefined): string { return project ? `What should Copilot do in “${project}”?` : "What should Copilot do?"; }
export const START_MESSAGE = "First message to Copilot (optional)";
export const START_MESSAGE_PLACEHOLDER = "Describe the task. Enter starts the session and sends it.";

// ───── The composer ─────
/** What the box's keys do while a turn runs (its button's and the box's description), with the modifier this page holds. */
export function busyHint(mod: "Command" | "Ctrl"): string {
  return `Enter queues your message for after this turn. ${mod}+Enter steers the turn with it now. Escape with nothing typed stops the turn.`;
}

/** The model a sub-agent ran on, under its row. */
export function agentModel(model: string): string { return `On ${model}`; }
