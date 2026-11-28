/**
 * What a message offers (P0-7 of the front-end study: opencode's message actions, Cline's edit with "restore files and
 * chat"): a reply is copied; a message you sent can be edited and sent again (the session goes back to before it
 * first, and its files too where you choose and the SDK can), rewound to (Changes' own rewind, opened at it), forked
 * from (a new session with what came before it, the message waiting in its box) or copied. Each acts through the SDK's
 * own methods (`history.*`, `fork` with `toEventId`); nothing here goes back by itself. The rules are pure:
 * test/unit/code-message-actions.test.ts.
 */
import { COPY_MESSAGE, EDIT_RESEND, FORK_HERE, REWIND_HERE } from "./copy-session";
import type { UserItem } from "./transcript";

/** Sent by a message's Edit and resend: the composer takes its words and goes back to before it on sending. */
export const EDIT_MESSAGE_EVENT = "code:edit-message";
/** Sent by a message's Rewind to here: the Changes tab opens its rewind at that message. */
export const REWIND_AT_EVENT = "code:rewind-at";
/** Sent to open the panel on a tab (its id in `detail`): a turn's "3 files changed" opens Changes. */
export const OPEN_TAB_EVENT = "code:open-tab";

export interface MessageRef { sessionId: string; eventId: string; text: string }
export type MessageAction = "edit" | "rewind" | "fork" | "copy";

/** The actions a message you sent offers, and which can't be taken now (a turn runs: the SDK refuses to go back then). */
export function messageActions(item: Pick<UserItem, "eventId" | "local" | "problem">, busy: boolean): { id: MessageAction; label: string; disabled: boolean }[] {
  // Only a message the SDK has (its event's id): one still on its way, or refused, names nothing to go back to.
  const known = !!item.eventId && !item.local && !item.problem;
  return [
    { id: "edit", label: EDIT_RESEND, disabled: !known || busy },
    { id: "rewind", label: REWIND_HERE, disabled: !known || busy },
    { id: "fork", label: FORK_HERE, disabled: !known },
    { id: "copy", label: COPY_MESSAGE, disabled: false },
  ];
}

/** The rewind mode a resend goes back with: the files too only where asked and the SDK can put them back. */
export function resendMode(wantFiles: boolean, canRestoreFiles: boolean): "conversation" | "conversation-and-files" {
  return wantFiles && canRestoreFiles ? "conversation-and-files" : "conversation";
}
