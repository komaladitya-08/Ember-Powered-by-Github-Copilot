/**
 * The "Keyboard shortcuts" sheet: every key the window holds, from the one list the palette names them from
 * (copy-session.ts `shortcutList`), as keycaps beside what each does. A modal dialog: Escape or Close shuts it and the
 * focus goes back where it was.
 */
import { SHORTCUTS_CLOSE, SHORTCUTS_TITLE, shortcutList } from "./copy-session";
import { byId, el } from "./dom";

export interface Sheet { open(): void; close(): void; isOpen(): boolean }

export function mountShortcutsSheet(mod: "Command" | "Ctrl"): Sheet {
  const dialog = byId<HTMLDialogElement>("shortcuts");
  const close = el("button", { type: "button", className: "btn quiet small", textContent: SHORTCUTS_CLOSE });
  const rows = shortcutList(mod).map(s => el("div", { className: "sc-row" },
    el("dt", { className: "sc-keys" }, ...s.keys.flatMap((k, i) => [i ? (/^\d$/.test(k) ? "–" : "+") : "", el("kbd", { textContent: k })]).filter(Boolean)),
    el("dd", { className: "sc-what", textContent: s.what })));
  const title = el("h2", { id: "shortcuts-title", className: "sc-title", textContent: SHORTCUTS_TITLE });
  dialog.setAttribute("aria-labelledby", "shortcuts-title");
  dialog.replaceChildren(el("div", { className: "sc" }, el("div", { className: "sc-head" }, title, close), el("dl", { className: "sc-list" }, ...rows)));
  let back: HTMLElement | null = null;
  const shut = () => { if (!dialog.open) return; dialog.close(); back?.focus(); };
  close.addEventListener("click", shut);
  dialog.addEventListener("cancel", e => { e.preventDefault(); shut(); });
  dialog.addEventListener("click", e => { if (e.target === dialog) shut(); });
  return {
    open() { if (dialog.open) return; back = document.activeElement as HTMLElement | null; dialog.showModal(); close.focus(); },
    close: shut,
    isOpen: () => dialog.open,
  };
}
