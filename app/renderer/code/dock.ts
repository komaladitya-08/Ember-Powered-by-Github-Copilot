/**
 * The shown session's waiting requests, docked in the composer's place (P0-3 of the front-end study: opencode's
 * permission dock, Codex's approval keys): the oldest first, "1 of 3" with Previous and Next when several wait, the
 * same card as ever (cards.ts `requestCard`, so exactly main's choices, its arming and its one answer through
 * `app.respond`), and keys that press a button the card offers (request-keys.ts). The transcript keeps a one-line link
 * to it while it waits, and its record once answered.
 *
 * What a key may do: answer only while the focus is in the dock and not in one of its fields (Y typed in the composer
 * is a letter), only once the card has been in view for AGREE_ARM_MS and seen whole (its scroller at its end), never
 * from a held key, and never in the moment after focus was moved here (a letter typed on would answer). A refusal's
 * key is never held back by the arming. Focus moves here by itself only when the composer has it, holds nothing typed
 * and wasn't typed in for a while: never into a granting button.
 */
import type { CodePendingRequest } from "../../shared/code";
import { heldPress } from "../../shared/provider";
import type { CodeApp, View } from "./app";
import { Arming, requestCard } from "./cards";
import { DOCK_NEXT, DOCK_PREVIOUS, KEYS_WAIT, dockCount, dockLabel } from "./copy-session";
import { byId, el, setText } from "./dom";
import { requestItemOf } from "./plan-model";
import { answersByKey, keyFor, requestKeys, type RequestKey } from "./request-keys";
import { questionCard } from "./requests";
import { pendingOf, type CodeState } from "./store";

/** The event the transcript's link sends to bring a waiting request up in the dock. */
export const FOCUS_DOCK_EVENT = "code:focus-dock";
/** How long after focus came here by itself a key answers nothing (a letter typed on). */
const SETTLE_MS = 700;
/** How long since a key in the composer counts as typing. */
const TYPING_MS = 2_000;

export interface Dock extends View { card(): HTMLElement | null; focusFirst(): void }

export function mountDock(app: CodeApp): Dock {
  const dock = byId("composer-dock");
  const text = byId<HTMLTextAreaElement>("composer-text");
  const arming = new Arming();
  let sessionId: string | null = null;
  let shown: { requestId: string; sig: unknown[] } | null = null;
  let at = 0;
  let card: HTMLElement | null = null;
  let keys: RequestKey[] = [];
  let movedAt = -Infinity, typedAt = -Infinity;
  /** Requests whose card has been seen whole (no overflow, or scrolled to its end). */
  const whole = new Set<string>();
  const note = el("p", { className: "dock-note", attrs: { role: "status" } });

  text.addEventListener("keydown", () => { typedAt = performance.now(); });
  const markWhole = () => {
    if (!shown) return;
    if (dock.scrollHeight - dock.scrollTop - dock.clientHeight <= 2) whole.add(shown.requestId);
  };
  dock.addEventListener("scroll", markWhole, { passive: true });

  dock.addEventListener("keydown", e => {
    if (!card || !shown) return;
    const t = e.target as HTMLElement;
    const inField = !!t.closest("textarea, input, select, [contenteditable]");
    if (heldPress(e) || !answersByKey(e, inField)) return;
    const k = keyFor(keys, e.key);
    if (!k) return;
    const b = card.querySelector<HTMLButtonElement>(`button[data-focus="${CSS.escape(k.focus)}"]`);
    if (!b || b.disabled) return;
    e.preventDefault();
    if (performance.now() - movedAt < SETTLE_MS) return;
    markWhole();
    if (!k.refuses && (!arming.armed(shown.requestId) || !whole.has(shown.requestId))) { setText(note, KEYS_WAIT); return; }
    setText(note, "");
    b.click();
  });

  document.addEventListener(FOCUS_DOCK_EVENT, e => {
    const id = (e as CustomEvent<string>).detail;
    if (!sessionId) return;
    const i = pendingOf(app.state, sessionId).findIndex(p => p.requestId === id);
    if (i >= 0 && i !== at) { at = i; shown = null; render(app.state); }
    focusLead();
  });

  function focusLead(): void {
    const lead = card?.querySelector<HTMLElement>(".card-title");
    if (!lead) return;
    lead.tabIndex = -1;
    lead.focus({ preventScroll: true });
    dock.scrollTop = 0;
  }

  function draw(s: CodeState, p: CodePendingRequest, n: number, total: number): void {
    arming.forget(card ?? dock);
    const item = requestItemOf(p);
    const c = requestCard(item, { app, sessionId: p.sessionId, arming, pending: p, answering: s.answering[p.requestId], idPrefix: "dock-" });
    keys = requestKeys(p.kind, p.choices, p.kind === "user-input" ? questionCard(p.data).choices : []);
    for (const k of keys) {
      const b = c.querySelector<HTMLButtonElement>(`button[data-focus="${CSS.escape(k.focus)}"]`);
      if (!b) continue;
      b.dataset.key = k.key;
      b.setAttribute("aria-keyshortcuts", k.key === "N" ? "N Escape" : k.key);
    }
    const nav: HTMLElement[] = [];
    if (total > 1) {
      const prev = el("button", { type: "button", className: "btn quiet small dock-nav", textContent: DOCK_PREVIOUS, disabled: n === 0 });
      const next = el("button", { type: "button", className: "btn quiet small dock-nav", textContent: DOCK_NEXT, disabled: n === total - 1 });
      prev.addEventListener("click", () => { at = n - 1; shown = null; render(app.state); focusLead(); });
      next.addEventListener("click", () => { at = n + 1; shown = null; render(app.state); focusLead(); });
      nav.push(el("div", { className: "dock-head" }, el("span", { className: "dock-count", textContent: dockCount(n + 1, total) }), prev, next));
    }
    const hadFocus = dock.contains(document.activeElement);
    const focusName = (document.activeElement as HTMLElement | null)?.dataset?.focus;
    dock.replaceChildren(...nav, c, note);
    card = c;
    dock.setAttribute("aria-label", dockLabel(total));
    if (hadFocus) {
      const same = focusName ? c.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focusName)}"]`) : null;
      if (same && !(same as HTMLButtonElement).disabled) same.focus({ preventScroll: true }); else focusLead();
    }
    // A card that doesn't overflow is seen whole as soon as it is drawn.
    requestAnimationFrame(markWhole);
  }

  function render(s: CodeState, prev?: CodeState | null): void {
    const id = s.view.kind === "session" ? s.view.id : null;
    if (id !== sessionId) { sessionId = id; at = 0; shown = null; }
    const waiting = id ? pendingOf(s, id) : [];
    if (!waiting.length) {
      if (card) { arming.forget(card); card = null; keys = []; shown = null; dock.replaceChildren(); setText(note, ""); }
      dock.hidden = true;
      return;
    }
    if (prev && prev.pending === s.pending && prev.answering === s.answering && prev.view === s.view && shown) return;
    at = Math.min(at, waiting.length - 1);
    const p = waiting[at];
    const sig = [p, s.answering[p.requestId], waiting.length, at];
    const fresh = !shown || shown.requestId !== p.requestId;
    if (!shown || shown.requestId !== p.requestId || sig.some((x, i) => x !== shown!.sig[i])) {
      dock.hidden = false;
      draw(s, p, at, waiting.length);
      shown = { requestId: p.requestId, sig };
      // A request that comes while the composer has the focus, empty and not being typed in, takes it (its lead, never a
      // button that grants); while someone types, it is said (the live region) and waits for them.
      if (fresh && document.activeElement === text && !text.value && performance.now() - typedAt > TYPING_MS) { focusLead(); movedAt = performance.now(); }
    }
  }

  return {
    render,
    card: () => card,
    focusFirst() {
      if (!card) return;
      dock.scrollTop = 0;
      (card.querySelector<HTMLElement>(".card-actions button:not(:disabled), textarea, input, select") ?? card).focus();
    },
  };
}
