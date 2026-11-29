/**
 * Pickers as chips that open a command list (P1-3 of the front-end study: opencode's model chip; the shadcn agent
 * study's Model Selector, a filterable list in a popover): the chip shows only the value ("GPT-5.5") and is named with
 * its label ("Model: GPT-5.5"); it opens 4px under itself a list with a filter field on top (for longer lists), the
 * current choice ticked, Up, Down, Home, End, typing to filter or jump, Enter to choose, Escape (the top layer only)
 * back to the chip. The `<select>` stays as the source of truth: the chip mirrors it and choosing sets its value and
 * sends its own `change`, so the code that listens to it is unchanged. The select itself leaves the page's tab order
 * and the accessibility tree; forced colours give the list real edges.
 */
import { PICKER_FILTER, PICKER_NONE, pickerLabel } from "./copy-session";
import { el } from "./dom";
import { placePopup } from "./menu";

/** Lists at least this long get a filter field. */
const FILTER_FROM = 7;

/** The options a filter keeps: each word of it in the option's words, in any order. */
export function filterOptions<T extends { label: string }>(options: readonly T[], query: string): T[] {
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return options.filter(o => words.every(w => o.label.toLocaleLowerCase().includes(w)));
}

let openPicker: (() => void) | null = null;

/** Make `select` (inside a `.picker`) a chip with a command list; returns a function that draws the chip again. */
export function chipPicker(select: HTMLSelectElement, label: string): () => void {
  const chip = el("button", { type: "button", className: "pick-chip", attrs: { "aria-haspopup": "listbox", "aria-expanded": "false" }, data: { picker: select.id } });
  select.after(chip);
  select.tabIndex = -1;
  select.setAttribute("aria-hidden", "true");
  select.classList.add("pick-native");
  const host = select.closest(".picker") ?? select.parentElement!;
  host.querySelector("label")?.setAttribute("hidden", "");

  const draw = () => {
    const opt = select.selectedOptions[0];
    const value = opt?.textContent ?? "";
    chip.textContent = value;
    chip.setAttribute("aria-label", pickerLabel(label, value));
    chip.disabled = select.disabled;
    chip.title = pickerLabel(label, value);
  };

  let pop: HTMLElement | null = null;
  const close = (back: boolean) => {
    if (!pop) return;
    pop.remove();
    pop = null;
    chip.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", outside, true);
    window.removeEventListener("resize", onResize);
    if (openPicker === closeNow) openPicker = null;
    if (back) chip.focus();
  };
  const closeNow = () => close(false);
  const outside = (e: Event) => { if (pop && !pop.contains(e.target as Node) && e.target !== chip) close(false); };
  const onResize = () => close(false);

  function open(): void {
    if (select.disabled) return;
    openPicker?.();
    const all = [...select.options].map((o, i) => ({ i, value: o.value, label: o.textContent ?? "", group: o.parentElement instanceof HTMLOptGroupElement ? o.parentElement.label : "" }));
    const listId = `${select.id}-list`;
    const list = el("ul", { className: "pick-list", id: listId, attrs: { role: "listbox", "aria-label": label } });
    const filter = all.length >= FILTER_FROM ? el("input", { type: "text", className: "pick-filter", placeholder: PICKER_FILTER, autocomplete: "off", spellcheck: false, attrs: { role: "combobox", "aria-expanded": "true", "aria-controls": listId, "aria-autocomplete": "list", "aria-label": `${label}: ${PICKER_FILTER}` } }) : null;
    const none = el("p", { className: "pick-none", textContent: PICKER_NONE, hidden: true });
    let shown = all;
    let at = Math.max(0, all.findIndex(o => o.value === select.value));
    const focusTarget = () => filter ?? list;
    const drawList = () => {
      list.replaceChildren();
      let group = "";
      shown.forEach((o, n) => {
        if (o.group && o.group !== group) { group = o.group; list.append(el("li", { className: "pick-group", textContent: o.group, attrs: { role: "presentation" } })); }
        const li = el("li", { id: `${listId}-${n}`, className: `pick-opt${n === at ? " on" : ""}`, textContent: o.label, attrs: { role: "option", "aria-selected": String(o.value === select.value) } });
        li.addEventListener("mousedown", e => { e.preventDefault(); choose(o.value); });
        list.append(li);
      });
      none.hidden = shown.length > 0;
      const active = shown.length ? `${listId}-${at}` : undefined;
      if (active) focusTarget().setAttribute("aria-activedescendant", active); else focusTarget().removeAttribute("aria-activedescendant");
      list.querySelector(".pick-opt.on")?.scrollIntoView({ block: "nearest" });
    };
    const choose = (value: string) => {
      close(true);
      if (value === select.value) return;
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
      draw();
    };
    let typed = "", typedAt = 0;
    const keys = (e: KeyboardEvent) => {
      const n = shown.length;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (n) { at = (at + (e.key === "ArrowDown" ? 1 : -1) + n) % n; drawList(); } }
      else if ((e.key === "Home" || e.key === "End") && !filter) { e.preventDefault(); at = e.key === "Home" ? 0 : Math.max(0, n - 1); drawList(); }
      else if (e.key === "Enter") { e.preventDefault(); if (shown[at]) choose(shown[at].value); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); }
      else if (e.key === "Tab") close(false);
      else if (!filter && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Type-ahead: the letters typed in a moment jump to the first option they start.
        typed = performance.now() - typedAt > 700 ? e.key : typed + e.key;
        typedAt = performance.now();
        const k = shown.findIndex(o => o.label.toLocaleLowerCase().startsWith(typed.toLocaleLowerCase()));
        if (k >= 0) { at = k; drawList(); }
      }
    };
    filter?.addEventListener("input", () => { shown = filterOptions(all, filter.value); at = 0; drawList(); });
    filter?.addEventListener("keydown", keys);
    list.tabIndex = -1;
    list.addEventListener("keydown", keys);
    pop = el("div", { className: "pick-pop" }, filter, list, none);
    document.body.append(pop);
    drawList();
    placePopup(pop, chip, "start");
    chip.setAttribute("aria-expanded", "true");
    openPicker = closeNow;
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", onResize);
    focusTarget().focus();
  }

  chip.addEventListener("click", () => { if (pop) close(true); else open(); });
  chip.addEventListener("keydown", e => { if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !pop) { e.preventDefault(); open(); } });
  // The select's options and value change from the views' own drawing: the chip follows.
  new MutationObserver(draw).observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
  select.addEventListener("change", draw);
  draw();
  return draw;
}
