/**
 * A small menu under a button (a message's actions, a session row's): `aria-haspopup="menu"` on the button, a
 * `role="menu"` of `menuitem` buttons that Up, Down, Home and End move between, Escape closes back to the button, and a
 * click or Tab elsewhere closes. Opaque, still (it shows and goes without motion), drawn with the page's own controls.
 * Only one is open at a time.
 */
import { el } from "./dom";

export interface MenuItem { id: string; label: string; disabled?: boolean; run(): void }

let openMenu: { close(focusButton: boolean): void } | null = null;

/** The gap between a popup and what opened it. */
export const POPUP_OFFSET = 4;

/**
 * Put `popup` (fixed, so no scroller clips it) 4px under `anchor`, its end edge with the anchor's end by default, or above
 * the anchor where there is no room below, and kept inside the window with an 8px margin. Sizes come from the CSSOM,
 * which the page's CSP allows.
 */
export function placePopup(popup: HTMLElement, anchor: HTMLElement, align: "start" | "end" = "end"): void {
  const a = anchor.getBoundingClientRect();
  popup.style.position = "fixed";
  popup.style.top = "0px";
  popup.style.left = "0px";
  const p = popup.getBoundingClientRect();
  const below = a.bottom + POPUP_OFFSET;
  const top = below + p.height <= window.innerHeight - 8 || a.top - POPUP_OFFSET - p.height < 8 ? below : a.top - POPUP_OFFSET - p.height;
  const left = align === "end" ? a.right - p.width : a.left;
  popup.style.top = `${Math.max(8, Math.round(top))}px`;
  popup.style.left = `${Math.round(Math.min(window.innerWidth - p.width - 8, Math.max(8, left)))}px`;
  popup.style.maxHeight = `${Math.max(120, Math.round((top >= below ? window.innerHeight - top : a.top - POPUP_OFFSET) - 8))}px`;
}

/** A "…" button that opens `items()` (read each time it opens) as a menu; `label` names the button. */
export function menuButton(label: string, items: () => MenuItem[], opts: { className?: string; focus?: string; align?: "start" | "end" } = {}): HTMLElement {
  const button = el("button", { type: "button", className: `menu-btn${opts.className ? ` ${opts.className}` : ""}`, attrs: { "aria-label": label, title: label, "aria-haspopup": "menu", "aria-expanded": "false" }, data: { focus: opts.focus ?? "menu" } });
  const wrap = el("span", { className: "menu-wrap" }, button);
  let list: HTMLElement | null = null;
  const close = (focusButton: boolean) => {
    if (!list) return;
    list.remove();
    list = null;
    button.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", outside, true);
    document.removeEventListener("scroll", moved, true);
    window.removeEventListener("resize", moved);
    if (openMenu?.close === close) openMenu = null;
    if (focusButton) button.focus();
  };
  const outside = (e: Event) => { if (!wrap.contains(e.target as Node)) close(false); };
  // Fixed to where its button was: a scroll under it or a resize closes it rather than leave it adrift.
  const moved = (e: Event) => { if (!list || !(e.target instanceof Node) || !list.contains(e.target)) close(false); };
  const open = () => {
    openMenu?.close(false);
    const entries = items().map(it => {
      const b = el("button", { type: "button", className: "menu-item", textContent: it.label, disabled: !!it.disabled, attrs: { role: "menuitem" }, data: { item: it.id } });
      b.addEventListener("click", () => { close(true); it.run(); });
      return b;
    });
    list = el("div", { className: "menu", attrs: { role: "menu", "aria-label": label } }, ...entries);
    list.addEventListener("keydown", e => {
      const all = [...list!.querySelectorAll<HTMLButtonElement>(".menu-item:not(:disabled)")];
      const i = all.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); all[(i + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus(); }
      else if (e.key === "Home" || e.key === "End") { e.preventDefault(); all[e.key === "Home" ? 0 : all.length - 1]?.focus(); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); }
      else if (e.key === "Tab") close(false);
    });
    wrap.append(list);
    placePopup(list, button, opts.align ?? "start");
    button.setAttribute("aria-expanded", "true");
    openMenu = { close };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("scroll", moved, true);
    window.addEventListener("resize", moved);
    list.querySelector<HTMLButtonElement>(".menu-item:not(:disabled)")?.focus();
  };
  button.addEventListener("click", () => { if (list) close(true); else open(); });
  button.addEventListener("keydown", e => { if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !list) { e.preventDefault(); open(); } });
  return wrap;
}
