/**
 * The coding window (docs/CODING-APP.md §4): Ember as a coding agent on the GitHub Copilot SDK. It reaches main only
 * through the preload's `window.emberCode` (app/shared/code.ts's EmberCodeApi), keeps its state in store.ts's pure
 * reducers over the SDK's own events, and draws the sidebar, the start flow, the transcript with its request cards,
 * the composer, the panel, Customise and the command palette from that state. Without the API (a page opened on its
 * own) it says so and does nothing.
 *
 * Live regions as Home's chat: a new request is said assertively, a whole reply politely, each through a held line
 * (shared/held-live.ts) that says nothing while the microphone is open for a request: `setMicHeld` is the hook main's
 * voice will call through the preload once the window has that signal.
 */
import type { EmberCodeApi } from "../../shared/code";
import { heldLive } from "../shared/held-live";
import { CodeApp } from "./app";
import { requestTitle } from "./cards";
import { mountComposer } from "./composer";
import { CUSTOMISE, GO_TO_REQUEST, NEW_SESSION, PALETTE_ACTIONS, PALETTE_TITLE, SIDEBAR_RESIZE, TAB_NAMES, needsYouBar, paletteHint, paletteTab, pathTail, removeSessionAction, sandboxWords, sessionTitle } from "./copy";
import { branchWords } from "./copy-events";
import { EXPORT_ACTION, HANDOFF_ACTION } from "./copy-storage";
import { exportSession, handoff } from "./lifecycle";
import { mountCustomise, sectionId } from "./customise";
import "./customise-sections";
import { mountDock } from "./dock";
import { mountLane } from "./lane";
import { OPEN_TAB_EVENT, REWIND_AT_EVENT } from "./message-actions";
import { byId, setText } from "./dom";
import { mountPalette, primaryKey, slashAction, type PaletteAction } from "./palette";
import { mountPanel, panelTabs } from "./panel";
import "./panel-files";
import "./panel-terminal";
import "./panel-tasks";
import { adjacentSession, mountSidebar } from "./sidebar";
import { mountShortcutsSheet } from "./shortcuts-sheet";
import { JUMP_LATEST, NEXT_SESSION, PREVIOUS_SESSION, RENAME_SESSION, SHORTCUTS_TITLE, chordWords } from "./copy-session";
import { mountStart } from "./start";
import { allPending, setArchivedView, shownSession, type CodeState, type MainView } from "./store";
import { mountTranscript } from "./transcript-view";
import { mountWorkingLine } from "./working-line";

declare global { interface Window { emberCode?: EmberCodeApi; __emberCode?: { app: CodeApp; setMicHeld(on: boolean): void } } }

const api = window.emberCode;
if (!api) {
  document.body.classList.add("no-api");
} else start(api);

function start(api: EmberCodeApi): void {
  const app = new CodeApp(api);
  const asks = heldLive(byId("live-asks"), 300);
  const said = heldLive(byId("live-said"));
  app.onSaid = (kind, text) => (kind === "asks" ? asks : said).say(text);
  const setMicHeld = (on: boolean) => { asks.hold(on); said.hold(on); };
  window.__emberCode = { app, setMicHeld };
  // Main says whether the microphone is open for a request (Home's own rule, voiceHoldsLive): the lines hold meanwhile.
  api.onMicHeld(setMicHeld);
  // Main asks for a session to show (the companion's show_coding_session, or "Open it" on Ember's word of a request).
  // With a place, it opens a panel tab ("tasks" is the Agents tab) or a Customise section by its label too.
  api.onShow?.((id, place) => {
    if (id && app.state.sessions.byId[id]) void app.openSession(id);
    if (place?.tab) app.setUi({ panelTab: place.tab === "tasks" ? "agents" : place.tab, panelOpen: true });
    if (place?.customise) { app.showView({ kind: "customise", section: sectionId(place.customise) }); }
    app.draw();
  });

  const chord = `${primaryKey(navigator.userAgent)}+K`;
  let lastWork: MainView = { kind: "none" };

  const startView = mountStart(app);
  const customise = mountCustomise(app, () => lastWork);
  const composer = mountComposer(app);
  const panel = mountPanel(app);
  const transcript = mountTranscript(app, byId("transcript"));
  const dock = mountDock(app);

  const newSession = (projectId?: string) => { app.showView({ kind: "start", ...(projectId ? { projectId } : {}) }); app.draw(); startView.focus(); closeDrawer(); };
  const openCustomise = (section = sectionId("Models")) => { app.showView({ kind: "customise", section }); app.draw(); customise.focus(); closeDrawer(); };
  const sidebarView = mountSidebar(app, {
    onNewSession: newSession, onCustomise: () => openCustomise(),
    onFork: id => { void app.fork(id); },
    // Delete asks again in the palette, keeping it first (as the palette's own Delete does).
    onDelete: id => { removing = id; palette.open(); },
  });
  app.add(sidebarView);
  const mac = primaryKey(navigator.userAgent) === "Command";
  const modName = primaryKey(navigator.userAgent);
  const sheet = mountShortcutsSheet(modName);
  /** Show the session above or below in the sidebar's order (Alt+Up, Alt+Down). */
  const nextSession = (dir: 1 | -1) => {
    const v = app.state.view;
    const id = adjacentSession(app.state, v.kind === "session" ? v.id : null, dir);
    if (id) void app.openSession(id).then(() => app.draw());
  };
  app.add(startView);
  app.add(customise);
  app.add(composer);
  app.add(panel);
  app.add({ render: (s, prev) => transcript.render(s, prev) });
  const working = mountWorkingLine(byId("transcript"));
  app.add({ render: s => working.render(s) });
  app.add(dock);
  app.add(mountLane(app, { openTab: id => { panel.select(id); app.draw(); } }));

  // ───── The main area: which view is up, the session's header, the needs-you bar ─────
  const views = { session: byId("session-view"), start: byId("start-view"), customise: byId("customise-view"), none: byId("empty-view") };
  const title = byId("session-title"), where = byId("session-where");
  const bar = byId("needs-bar"), barWords = byId("needs-words"), barGo = byId<HTMLButtonElement>("needs-go");
  barGo.textContent = GO_TO_REQUEST;
  byId("empty-new").textContent = NEW_SESSION;
  byId("empty-new").addEventListener("click", () => newSession());
  byId("palette-button").textContent = PALETTE_TITLE;
  byId("palette-button").setAttribute("aria-keyshortcuts", chord.replace("Command", "Meta").replace("Ctrl", "Control"));
  byId("palette-button").title = paletteHint(chord);
  byId("sidebar-resize").setAttribute("aria-label", SIDEBAR_RESIZE);
  let shownId: string | null = null;
  let toldShown: string | null = null;
  app.add({
    render(s: CodeState) {
      const kind = s.view.kind;
      for (const [k, node] of Object.entries(views)) node.hidden = k !== kind;
      if (kind === "session" || kind === "none" || kind === "start") lastWork = s.view.kind === "start" ? { kind: "none" } : s.view;
      const row = shownSession(s);
      if (row) {
        setText(title, sessionTitle(row));
        const project = s.projects.byId[row.projectId];
        const box = sandboxWords(row.sandbox);
        // The branch the runtime says the session is on (`session.context_changed`), where it isn't a worktree's own.
        const branch = row.isolation === "worktree" ? undefined : s.transcripts[row.id]?.context?.branch;
        setText(where, [project?.name, row.isolation === "worktree" ? `worktree ${row.branch ?? ""}`.trim() : pathTail(row.folder), branch ? branchWords(branch) : "", box].filter(Boolean).join(" · "));
      }
      if (s.view.kind === "session" && s.view.id !== shownId) {
        shownId = s.view.id;
        // A session opened by the person: its name takes focus, so a screen reader hears where it is.
        if (document.activeElement?.closest("#sidebar, #palette") || document.activeElement === document.body) title.focus({ preventScroll: true });
      }
      // Main hears which session is shown, focused or not: the companion's "this session".
      const showing = s.view.kind === "session" ? s.view.id : null;
      if (showing !== toldShown) { toldShown = showing; try { api.shown?.(showing); } catch { /* main unreachable: told at the next change */ } }
      if (s.view.kind !== "session") { shownId = null; app.unmarkRead(); }
      // Shown with the focus: nothing in it is unread (main counts none while this window shows it).
      else if (document.hasFocus() && s.sessions.byId[s.view.id]) app.markRead(s.view.id);
      document.body.style.setProperty("--side-w", `${s.ui.sidebarWidth}px`);
      const waiting = allPending(s);
      bar.hidden = !waiting.length;
      if (waiting.length) setText(barWords, needsYouBar(waiting.length));
      const first = waiting[0];
      barGo.setAttribute("aria-label", first ? `${GO_TO_REQUEST}: ${requestTitle(first.kind, first.data)}` : GO_TO_REQUEST);
    },
  });
  barGo.addEventListener("click", () => {
    const first = allPending(app.state)[0];
    if (!first) return;
    void app.openSession(first.sessionId).then(() => {
      app.draw();
      // The request waits in the dock, in the composer's place.
      transcript.firstOpenRequest()?.scrollIntoView({ block: "nearest" });
      dock.focusFirst();
    });
  });
  byId("transcript").addEventListener("keydown", e => { if (e.key === "Escape") composer.focus(); });
  // A turn's "3 files changed" opens the panel on Changes.
  document.addEventListener(OPEN_TAB_EVENT, e => { const id = (e as CustomEvent<string>).detail; if (typeof id === "string") { panel.select(id); app.draw(); } });
  // A message's "Rewind to here": the panel opens on Changes, whose rewind then opens at that message.
  document.addEventListener(REWIND_AT_EVENT, e => {
    const d = (e as CustomEvent<{ sessionId: string; eventId: string; opened?: boolean }>).detail;
    if (!d || d.opened) return;
    panel.select("changes");
    app.draw();
    document.dispatchEvent(new CustomEvent(REWIND_AT_EVENT, { detail: { ...d, opened: true } }));
  });
  // The window coming back to the front with a session shown is a look at it; going behind, the next one marks again.
  window.addEventListener("focus", () => { const v = app.state.view; if (v.kind === "session") app.markRead(v.id); });
  window.addEventListener("blur", () => app.unmarkRead());

  // ───── Narrow windows: the sidebar is a drawer ─────
  const drawer = byId<HTMLButtonElement>("drawer-toggle");
  const sidebar = byId("sidebar");
  function closeDrawer(): void { if (document.body.classList.contains("drawer-open")) { document.body.classList.remove("drawer-open"); drawer.setAttribute("aria-expanded", "false"); } }
  drawer.addEventListener("click", () => {
    const open = !document.body.classList.contains("drawer-open");
    document.body.classList.toggle("drawer-open", open);
    drawer.setAttribute("aria-expanded", String(open));
    if (open) sidebar.querySelector<HTMLElement>("#side-search")?.focus();
  });
  sidebar.addEventListener("click", e => { if ((e.target as HTMLElement).closest(".s-open")) closeDrawer(); });
  sidebar.addEventListener("keydown", e => { if (e.key === "Escape" && document.body.classList.contains("drawer-open")) { closeDrawer(); drawer.focus(); } });

  // The sidebar's edge moves with the pointer or the arrow keys.
  const sideEdge = byId("sidebar-resize");
  const clampSide = (w: number) => Math.round(Math.min(480, Math.max(200, w)));
  sideEdge.setAttribute("aria-valuemin", "200");
  sideEdge.setAttribute("aria-valuemax", "480");
  sideEdge.addEventListener("pointerdown", e => {
    e.preventDefault();
    sideEdge.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => app.setUi({ sidebarWidth: clampSide(m.clientX) });
    const up = () => { sideEdge.removeEventListener("pointermove", move); sideEdge.removeEventListener("pointerup", up); };
    sideEdge.addEventListener("pointermove", move);
    sideEdge.addEventListener("pointerup", up);
  });
  sideEdge.addEventListener("keydown", e => {
    const w = app.state.ui.sidebarWidth;
    const next = e.key === "ArrowRight" ? w + 16 : e.key === "ArrowLeft" ? w - 16 : null;
    if (next === null) return;
    e.preventDefault();
    app.setUi({ sidebarWidth: clampSide(next) });
    sideEdge.setAttribute("aria-valuenow", String(clampSide(next)));
  });

  // ───── The command palette ─────
  /** The session whose deletion the palette asks about now (its second step), or null. */
  let removing: string | null = null;
  const actions = (): PaletteAction[] => {
    const s = app.state;
    const row = shownSession(s);
    const doomed = removing ? s.sessions.byId[removing] : undefined;
    if (doomed) {
      const id = doomed.id;
      // Keeping it comes first, so Enter pressed out of habit keeps it.
      return [
        { id: "keep", label: PALETTE_ACTIONS.keep, run: () => { removing = null; } },
        { id: "remove-now", label: removeSessionAction(sessionTitle(doomed), doomed.isolation === "worktree"), run: () => { removing = null; void app.remove(id); } },
      ];
    }
    const list: PaletteAction[] = [
      { id: "new", label: PALETTE_ACTIONS.newSession, run: () => newSession() },
      { id: "add", label: PALETTE_ACTIONS.addProject, run: () => { void app.addProject(); } },
      { id: "search", label: PALETTE_ACTIONS.search, run: () => { document.body.classList.add("drawer-open"); byId("side-search").focus(); } },
      { id: "archived", label: s.archivedView ? PALETTE_ACTIONS.sessions : PALETTE_ACTIONS.archived, run: () => app.set(st => setArchivedView(st, !st.archivedView)) },
      { id: "panel", label: PALETTE_ACTIONS.panel, run: () => panel.toggle() },
      ...panelTabs().map(t => ({ id: `tab:${t.id}`, label: paletteTab(TAB_NAMES[t.id] ?? t.label), run: () => panel.select(t.id) })),
      { id: "customise", label: CUSTOMISE, run: () => openCustomise() },
      { id: "stop-all", label: PALETTE_ACTIONS.stopAll, run: () => app.stopAll() },
      { id: "shortcuts", label: SHORTCUTS_TITLE, detail: chordWords([modName, "/"]), run: () => sheet.open() },
      { id: "prev-session", label: PREVIOUS_SESSION, detail: chordWords(["Alt", "Up"]), run: () => nextSession(-1) },
      { id: "next-session", label: NEXT_SESSION, detail: chordWords(["Alt", "Down"]), run: () => nextSession(1) },
    ];
    list[0] = { ...list[0], detail: chordWords([modName, "N"]) };
    if (row) {
      list.splice(1, 0, { id: "composer", label: PALETTE_ACTIONS.focusComposer, run: () => composer.focus() }, { id: "attach", label: PALETTE_ACTIONS.attach, run: () => composer.attach() });
      if (s.transcripts[row.id]?.busy || row.busy) list.push({ id: "stop", label: PALETTE_ACTIONS.stop, run: () => { void app.interrupt(row.id); } });
      list.push(
        { id: "rename", label: RENAME_SESSION, detail: chordWords(["F2"]), run: () => { closeDrawer(); sidebarView.rename(row.id); } },
        { id: "jump", label: JUMP_LATEST, detail: chordWords(["End"]), run: () => { byId("transcript").focus(); byId("transcript").dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true })); } },
        { id: "fork", label: PALETTE_ACTIONS.fork, run: () => { void app.fork(row.id); } },
        { id: "handoff", label: HANDOFF_ACTION, run: () => { void handoff(app, row).then(id => { if (id) composer.focus(); }); } },
        ...(app.api.exportSession ? [{ id: "export", label: EXPORT_ACTION, run: () => { void exportSession(app, row); } }] : []),
        { id: "remove", label: PALETTE_ACTIONS.remove, run: () => { removing = row.id; palette.open(); } },
      );
      for (const c of app.commands.get(row.id) ?? []) list.push(slashAction(c.name, c.description, words => composer.insert(words)));
    }
    return list;
  };
  const palette = mountPalette(app, actions);
  byId("palette-button").addEventListener("click", () => { removing = null; palette.open(); });
  document.addEventListener("keydown", e => {
    const mod = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
    if (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) { e.preventDefault(); if (palette.isOpen()) palette.close(); else { removing = null; palette.open(); } return; }
    if (palette.isOpen() || sheet.isOpen()) return;
    if (e.key === "/" && mod && !e.altKey && !e.shiftKey) { e.preventDefault(); sheet.open(); return; }
    if (e.key.toLowerCase() === "n" && mod && !e.altKey && !e.shiftKey) { e.preventDefault(); newSession(); return; }
    // Alt+Up and Alt+Down move between sessions, never while typing in a field (there the keys are the field's).
    const inField = !!(e.target as HTMLElement | null)?.closest?.("textarea, input, select, [contenteditable]");
    if ((e.key === "ArrowUp" || e.key === "ArrowDown") && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !inField) { e.preventDefault(); nextSession(e.key === "ArrowDown" ? 1 : -1); }
  });

  void app.refresh();
}
