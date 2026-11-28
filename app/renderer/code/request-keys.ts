/**
 * The keys a request docked in the composer's place answers to (P0-3 of the front-end study: Codex's approval keys,
 * opencode's docked requests). A key is only another way to press a button the card already offers: it maps to a
 * choice the SDK offered for this request, or to nothing, and pressing it clicks that very button, whose own gates
 * (arming, a held key) still apply. Y allows once, A allows for the session, N or Escape doesn't allow; a question's
 * options take 1 to 9. Pure: test/unit/code-request-keys.test.ts.
 */
import type { CodeRequestKind } from "../../shared/code";

export interface RequestKey {
  /** The key as the button shows it ("Y", "1"). */
  key: string;
  /** The button it presses: its `data-focus`. */
  focus: string;
  /** It turns the request down: never held back (a refusal is never made to wait). */
  refuses: boolean;
}

/** The keys a card answers to, for the choices it offers (main's `choices` for a permission, the question's options). */
export function requestKeys(kind: CodeRequestKind, choices: readonly string[] | undefined, options: readonly string[] = []): RequestKey[] {
  if (kind === "permission") {
    const offered = choices ?? [];
    const out: RequestKey[] = [];
    if (offered.includes("approve-once")) out.push({ key: "Y", focus: "approve-once", refuses: false });
    if (offered.includes("approve-for-session")) out.push({ key: "A", focus: "approve-for-session", refuses: false });
    if (offered.includes("reject")) out.push({ key: "N", focus: "reject", refuses: true });
    return out;
  }
  if (kind === "user-input") return options.slice(0, 9).map((_, i) => ({ key: String(i + 1), focus: `choice-${i}`, refuses: false }));
  return [];
}

/** The key a press names, or none: a letter either case, a digit, and Escape for the card's refusal. */
export function keyFor(keys: readonly RequestKey[], key: string): RequestKey | undefined {
  if (key === "Escape") return keys.find(k => k.refuses);
  return keys.find(k => k.key === key.toUpperCase());
}

/** Whether a key-down may answer at all: no modifier (the platform's own shortcuts stay theirs), not held, not typed in a field. */
export function answersByKey(e: { key: string; repeat: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean; isComposing?: boolean }, inField: boolean): boolean {
  return !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing && !inField;
}
