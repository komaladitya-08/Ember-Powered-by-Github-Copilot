/**
 * What closing the coding window does (docs/CODING-APP.md §4: the coding window is the app). With the companion on,
 * Ember stays beside the cursor, so the window just closes. With it off, the coding window is all there is: on Linux
 * and Windows closing it quits Ember, as closing an app's last window does there, unless settings is open too; on
 * macOS an app stays open without windows (the platform's `quitsWithLastWindow`), so it just closes. While a session
 * is working, quitting would stop it half-way, so Ember asks once, in place: keep it working in the background, or
 * stop it and quit. Pure, so main asks it and the tests hold it.
 */

/** Close the window, quit Ember, or ask first. */
export type CodeCloseOutcome = "close" | "quit" | "ask";

/** What the decision reads. */
export interface CodeCloseFacts {
  /** The companion is on (companion.ts companionParts): Ember stays beside the cursor. */
  companion: boolean;
  /** This OS's apps quit with their last window (the platform's lifecycle). */
  quitsWithLastWindow: boolean;
  /** Settings (Home) is open and shown: Ember still has a window. */
  settingsShown: boolean;
  /** Coding sessions whose turn is under way. */
  working: number;
}

/** What closing the coding window does with these facts. */
export function codeCloseOutcome(f: CodeCloseFacts): CodeCloseOutcome {
  if (f.companion || !f.quitsWithLastWindow || f.settingsShown) return "close";
  return f.working > 0 ? "ask" : "quit";
}

/** The question, in plain words, with the choice that keeps the work first. */
export function codeCloseQuestion(working: number): { title: string; message: string; detail: string; buttons: [string, string] } {
  const one = working === 1;
  return {
    title: "Quit Ember?",
    message: one ? "A coding session is still working." : `${working} coding sessions are still working.`,
    detail: one ? "Keep it working in the background, and open Ember again to see it. Or stop it and quit."
      : "Keep them working in the background, and open Ember again to see them. Or stop them and quit.",
    buttons: ["Keep working in the background", "Stop and quit"],
  };
}
