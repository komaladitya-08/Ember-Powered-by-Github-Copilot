/**
 * One line under the working turn (P0-6 of the front-end study: opencode's status lane, Codex's "Working (12s • Esc to
 * interrupt)"): the still working symbol, what Copilot says it is doing (its intent) or the call running now, how long
 * the turn has taken, and "Esc stops". It keeps its height while the turn runs, so rows don't jump, and takes none
 * after. A screen reader hears only the intent, as it changes (a status line written only when its words change); the
 * running call, the clock and the key are aria-hidden, so nothing is said every second. The clock is text set by one
 * one-second tick that runs only while a turn runs: no animation, no redraw of the transcript.
 */
import { elapsedWords, lineWords } from "./activity";
import { retryingLine } from "./copy-events";
import { ESC_STOPS, workingWords } from "./copy-session";
import { el, setText } from "./dom";
import type { CodeState } from "./store";
import type { Item, ToolItem, Transcript } from "./transcript";

/** How far back a turn's own start time is believed (a clock that disagrees with this one uses when the window saw it). */
const BELIEVE_MS = 6 * 3_600_000;

/** The call running now in the turn (the newest), if any. */
export function runningCall(items: readonly Item[]): ToolItem | undefined {
  for (let n = items.length - 1; n >= 0; n--) { const i = items[n]; if (i.kind === "tool" && i.state === "running" && !i.agent) return i; }
  return undefined;
}

/** When the turn started, as this window's clock counts: the event's time where it is believable, else `seen`. */
export function turnStart(t: Pick<Transcript, "turnStartedAt">, seen: number, now: number): number {
  const at = t.turnStartedAt ? Date.parse(t.turnStartedAt) : NaN;
  return Number.isFinite(at) && at <= now && now - at < BELIEVE_MS ? at : seen;
}

export function mountWorkingLine(root: HTMLElement): { render(s: CodeState): void } {
  const live = el("span", { className: "wl-words", attrs: { role: "status" } });
  const call = el("span", { className: "wl-call", attrs: { "aria-hidden": "true" } });
  const clock = el("span", { className: "wl-clock", attrs: { "aria-hidden": "true" } });
  const lane = el("div", { className: "working-line idle", id: "working-line" },
    el("span", { className: "wl-mark", data: { status: "running" }, attrs: { "aria-hidden": "true" } }), live, call, clock);
  root.append(lane);
  let sessionId: string | null = null;
  let seen = 0;
  let start = 0;
  let tick = 0;
  let words = "";
  let lastSaid = 0;
  let pendingWords: ReturnType<typeof setTimeout> | null = null;

  const drawClock = () => setText(clock, ` · ${elapsedWords(Date.now() - start)} · ${ESC_STOPS}`);
  /** The words a screen reader hears, at most once a second and only when they change. */
  const say = (w: string) => {
    if (pendingWords) { clearTimeout(pendingWords); pendingWords = null; }
    const wait = 1_000 - (performance.now() - lastSaid);
    if (wait <= 0 || !w) { setText(live, w); lastSaid = performance.now(); return; }
    pendingWords = setTimeout(() => { pendingWords = null; setText(live, w); lastSaid = performance.now(); }, wait);
  };

  function render(s: CodeState): void {
    const id = s.view.kind === "session" ? s.view.id : null;
    const t = id ? s.transcripts[id] : undefined;
    const busy = !!t?.busy || !!(id && s.sessions.byId[id]?.busy);
    if (id !== sessionId) { sessionId = id; seen = Date.now(); }
    if (!busy || !t) {
      if (tick) { clearInterval(tick); tick = 0; }
      lane.classList.add("idle");
      words = "";
      say("");
      setText(call, "");
      setText(clock, "");
      seen = Date.now();
      return;
    }
    lane.classList.remove("idle");
    start = turnStart(t, seen, Date.now());
    const running = runningCall(t.items);
    const w = t.retrying ? retryingLine(t.retrying.attempt) : workingWords(t.intent);
    if (w !== words) { words = w; say(w); }
    const l = running ? lineWords(running) : null;
    setText(call, l ? ` · ${l.verb} ${l.object}` : "");
    drawClock();
    if (!tick) tick = window.setInterval(drawClock, 1_000);
  }

  return { render };
}
