/**
 * The shown session's transcript, drawn from its reduced items (transcript.ts): messages with markdown, folded
 * reasoning, tool rows by shape (a command with its live output and exit code, an edit with its diff, a read, a
 * search, a fetch, an MCP tool, others by name with their arguments folded), sub-agent rows that open on their own
 * nested transcript, notes, errors with the remedy the SDK names, unknown events folded, and request cards (cards.ts).
 *
 * Windowed: only the last WINDOW top-level items are in the page until "Show earlier" asks for more, and an item is
 * drawn again only when it (or what its drawing reads: its card's pending state, its nested items) changed. The app
 * draws at most once an animation frame, so streamed words are too. Focus inside a redrawn item goes back to the same
 * control. What is said: a new request assertively, a finished reply politely (live.ts).
 */
import { activityRows, agentLine, countParts, createsFile, editCounts, foldOutput, groupLabel, groupWords, lineWords, type Row } from "./activity";
import type { CodeApp } from "./app";
import { Arming, requestCard, requestTitle } from "./cards";
import {
  CATCHING_UP, COPIED, COPILOT, OUTPUT_CUT, PROBLEM_DETAILS, QUEUED_TAG, REASONING, SANDBOXED_TAG, STEERED_TAG, THINKING, TOOL_ARGS, TOOL_DETAILS, TOOL_RESULT, UNSANDBOXED_TAG, YOU,
  agentState, agentWork, asksSaid, attachedNames, earlierItems, eventSummary, hookWords, noteWords, notSent, outputLabel, pathTail, problemLead, remedy,
  replySaid, sessionTitle, toolEnd, toolShape, toolTitle, transcriptEmpty,
} from "./copy";
import { SOURCES, pictureLabel, picturesWithheld, remedyAction, remedyButton, sourcesSummary } from "./copy-events";
import { ANSWER_IT, COPY_REPLY, COPY_REPLY_LABEL, MESSAGE_ACTIONS, agentModel, answerLabel, jumpWords, moreLines, retryNote, reviewLabel, SEND_AGAIN, TRY_AGAIN, turnWords, waitingLine } from "./copy-session";
import { FOLLOWING, UP_KEYS, atEnd, detach, grew, reattach, type Follow } from "./follow";
import { FOCUS_DOCK_EVENT } from "./dock";
import { menuButton } from "./menu";
import { EDIT_MESSAGE_EVENT, OPEN_TAB_EVENT, REWIND_AT_EVENT, messageActions, type MessageAction } from "./message-actions";
import { diffView } from "./diff-view";
import { copyText, el, idPart, setText } from "./dom";
import { linkKind, streamBlocks } from "./markdown";
import { copyTarget, linkTarget, markdownNodes } from "./markdown-dom";
import { diffsByTool, editDiff, retryOf, turnSummaries, type TurnSummary } from "./turns";
import { shown as shownValue, str } from "./sdk";
import type { CodeState } from "./store";
import type { Item, RequestItem, Source, ToolItem, UserItem } from "./transcript";

/** Notes about the session's settings, drawn as quiet separators between turns ("Agent mode is now “Plan”."). */
const SEPARATOR_NOTES: ReadonlySet<string> = new Set(["mode", "permissions", "model", "agent", "skill"]);
/** Notes whose state has its own place (the Plan tab, the to-do capsule over the composer): not in the transcript. */
const ELSEWHERE_NOTES: ReadonlySet<string> = new Set(["plan", "todos"]);

/** Top-level items in the page at first, and how many more "Show earlier" adds. */
export const WINDOW = 150;

interface Drawn { sig: unknown[]; li: HTMLLIElement }

export function mountTranscript(app: CodeApp, root: HTMLElement): { render(s: CodeState, prev: CodeState | null): void; firstOpenRequest(): HTMLElement | null } {
  const list = el("ol", { className: "items" });
  const earlier = el("button", { type: "button", className: "btn quiet small earlier", hidden: true });
  const empty = el("p", { className: "transcript-empty" });
  const catching = el("p", { className: "hint catching", textContent: CATCHING_UP, hidden: true });
  root.replaceChildren(earlier, empty, list, catching);
  const arming = new Arming();
  const drawn = new Map<string, Drawn>();
  let sessionId: string | null = null;
  let windowSize = WINDOW;
  /** Items said already, so a redraw says nothing twice. */
  const told = new Set<string>();
  /** Rows and nested work a person opened or closed themselves, kept so across redraws (else the row's own default). */
  const opened = new Map<string, boolean>();
  /** Commands whose whole output the person asked to see. */
  const wholeOutput = new Set<string>();
  const isOpen = (key: string, auto = false) => opened.get(key) ?? auto;
  /** Each streaming reply's drawn finished blocks: their source and how many nodes they made. */
  const streaming = new WeakMap<HTMLElement, { done: string; count: number }>();
  /** The newest top-level row of a running turn: an edit there is drawn open as it lands. */
  let liveKey: string | null = null;
  /** What the last turn's error offers to send again, if anything. */
  let retry: ReturnType<typeof retryOf> = null;

  /** Whether the transcript follows what comes (follow.ts): it stops on the reader's intent, never as content grows. */
  let follow: Follow = FOLLOWING;
  let rowsSeen = 0;
  /** The person's own messages seen: a new one takes the transcript to its end, wherever it was. */
  const sentSeen = new Set<string>();
  const jumpBtn = el("button", { type: "button", className: "btn quiet small jump-latest", hidden: true, data: { focus: "jump" } });
  root.append(jumpBtn);
  const calm = () => document.documentElement.classList.contains("calm") || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const drawJump = () => {
    jumpBtn.hidden = follow.following;
    setText(jumpBtn, jumpWords(follow.unseen));
  };
  function jump(): void {
    follow = reattach(follow);
    drawJump();
    root.scrollTo({ top: root.scrollHeight, behavior: calm() ? "auto" : "smooth" });
  }
  jumpBtn.addEventListener("click", () => { jump(); root.focus({ preventScroll: true }); });
  const leave = () => { if (follow.following) { follow = detach(follow); drawJump(); } };
  root.addEventListener("wheel", e => { if (e.deltaY < 0) leave(); }, { passive: true });
  root.addEventListener("keydown", e => {
    const t = e.target as HTMLElement;
    if (t.closest("textarea, input, select") || e.ctrlKey || e.metaKey || e.altKey) return;
    if (UP_KEYS.has(e.key)) leave();
    else if (e.key === "End") { e.preventDefault(); jump(); }
  });
  // A drag on the scrollbar (a press beyond the content box) is the reader's own scrolling.
  root.addEventListener("pointerdown", e => { if (e.target === root && e.offsetX > root.clientWidth) leave(); });
  root.addEventListener("scroll", () => {
    if (!follow.following && atEnd(root.scrollHeight, root.scrollTop, root.clientHeight)) { follow = reattach(follow); drawJump(); }
  }, { passive: true });
  /** A row the reader opens stays where it was (its summary's top), and the transcript stops following meanwhile. */
  let anchor: { el: HTMLElement; top: number } | null = null;
  root.addEventListener("click", e => {
    const sum = (e.target as HTMLElement).closest("summary");
    if (sum && root.contains(sum)) anchor = { el: sum, top: sum.getBoundingClientRect().top };
  }, true);
  root.addEventListener("keydown", e => {
    const sum = (e.target as HTMLElement).closest("summary");
    if (sum && (e.key === "Enter" || e.key === " ")) anchor = { el: sum, top: sum.getBoundingClientRect().top };
  }, true);
  earlier.addEventListener("click", () => { windowSize += WINDOW; app.draw(); });
  root.addEventListener("click", e => {
    // A link opens in the person's browser through main (CODE_IPC.openLink); the window itself never navigates.
    const href = linkTarget(e.target as HTMLElement);
    if (href) { e.preventDefault(); if (sessionId) void app.openLink(sessionId, href); return; }
    const b = (e.target as HTMLElement).closest("button[data-copy]");
    if (!b) return;
    const text = copyTarget(b);
    if (text === null) return;
    void copyText(text).then(ok => { if (ok) { const was = b.textContent; b.textContent = COPIED; setTimeout(() => { b.textContent = was; }, 1500); } });
  });
  root.addEventListener("toggle", e => {
    const d = e.target as HTMLElement;
    const key = d.dataset?.work;
    if (!key) return;
    // Only the person's own opening or closing is kept: a row drawn open fires a toggle too, in the state it was drawn.
    const open = (d as HTMLDetailsElement).open;
    if (String(open) !== d.dataset.drawn) { opened.set(key, open); d.dataset.drawn = String(open); }
    if (anchor && d.contains(anchor.el)) {
      const a = anchor;
      anchor = null;
      leave();
      root.scrollTop += a.el.getBoundingClientRect().top - a.top;
    }
  }, true);

  function render(s: CodeState, prev: CodeState | null): void {
    const id = s.view.kind === "session" ? s.view.id : null;
    const t = id ? s.transcripts[id] : undefined;
    if (id !== sessionId) {
      for (const d of drawn.values()) arming.forget(d.li);
      drawn.clear();
      list.replaceChildren();
      sessionId = id;
      windowSize = WINDOW;
      follow = FOLLOWING;
      rowsSeen = 0;
      drawJump();
    }
    if (!id || !t) { empty.hidden = !id; catching.hidden = !id; if (id) empty.textContent = ""; return; }
    if (prev && prev.view === s.view && prev.transcripts[id] === t && prev.pending === s.pending && prev.answering === s.answering) return;
    catching.hidden = !t.stale;
    const project = s.sessions.byId[id] ? s.projects.byId[s.sessions.byId[id].projectId]?.name : undefined;
    empty.textContent = transcriptEmpty(project);
    empty.hidden = t.items.length > 0;

    let toEnd = false;
    const focused = document.activeElement as HTMLElement | null;
    const children = new Map<string | undefined, Item[]>();
    for (const i of t.items) { const k = i.owner; const arr = children.get(k); if (arr) arr.push(i); else children.set(k, [i]); }
    const diffs = diffsByTool(t);
    // A message queued from here waits in the queue strip once main has taken it; it shows here when the SDK sends it.
    for (const i of t.items) if (i.kind === "user" && i.local && !sentSeen.has(i.key)) { sentSeen.add(i.key); toEnd = true; }
    // Hooks show only when one failed (they run around every tool call).
    const top = (children.get(undefined) ?? []).filter(i => !(i.kind === "user" && i.local && i.delivery === "enqueue" && i.messageId && !i.problem) && !(i.kind === "hook" && i.state !== "failed") && !(i.kind === "note" && ELSEWHERE_NOTES.has(i.note)));
    const from = Math.max(0, top.length - windowSize);
    earlier.hidden = from === 0;
    earlier.textContent = earlierItems(from);
    liveKey = t.busy && top.length ? top[top.length - 1].key : null;
    const keep = new Set<string>();
    let at = 0;
    const sums = turnSummaries(top.slice(from), t.items, t.busy, diffs);
    const r = retryOf(top, t.busy || !!s.sessions.byId[id]?.busy, diffs);
    retry = r && retry && r.problemKey === retry.problemKey && r.text === retry.text && r.changed === retry.changed ? retry : r;
    for (const row of activityRows(top.slice(from))) {
      keep.add(row.key);
      const sig = rowSig(row, s, children, diffs, id);
      const had = drawn.get(row.key);
      let li = had?.li;
      // A reply still streaming: only its live block is drawn again, in place (P1-5).
      if (had && !same(had.sig, sig) && row.kind === "item" && row.item.kind === "assistant" && row.item.streaming && streamPatch(had.li, row.item.text)) {
        had.sig = sig;
      } else if (!had || !same(had.sig, sig)) {
        const kind = row.kind === "item" ? row.item.kind : row.kind === "group" ? "activity" : row.kind === "event" ? "agent" : row.kind;
        const fresh = el("li", { className: `item k-${kind}`, data: { key: row.key } }, drawRow(row, s, id, children, diffs));
        if (had) {
          arming.forget(had.li);
          const was = focused && had.li.contains(focused) ? focused : null;
          had.li.replaceWith(fresh);
          if (was) refocus(fresh, was);
        }
        li = fresh;
        drawn.set(row.key, { sig, li });
        if (row.kind === "item") announce(row.item, s, id);
      }
      if (list.children[at] !== li) list.insertBefore(li!, list.children[at] ?? null);
      at++;
      // A finished turn's summary line after its last row (P1-7).
      const last = row.kind === "group" ? row.items[row.items.length - 1].key : row.item.key;
      const sum = sums.get(last);
      if (sum) {
        const key = `sum:${last}`;
        keep.add(key);
        const sumSig = [sum.ms, sum.stopped, sum.changes.files.length, sum.changes.added, sum.changes.removed, sum.endedAt];
        const had = drawn.get(key);
        let sli = had?.li;
        if (!had || !same(had.sig, sumSig)) {
          const fresh = el("li", { className: "item k-turn", data: { key } }, drawSummary(sum));
          had?.li.replaceWith(fresh);
          sli = fresh;
          drawn.set(key, { sig: sumSig, li: fresh });
        }
        if (list.children[at] !== sli) list.insertBefore(sli!, list.children[at] ?? null);
        at++;
      }
    }
    for (const [k, d] of drawn) if (!keep.has(k)) { arming.forget(d.li); d.li.remove(); drawn.delete(k); }
    // Followed, the view keeps to the end as content grows; otherwise what came is counted for "Jump to latest".
    if (toEnd) follow = reattach(follow);
    if (rowsSeen) follow = grew(follow, top.length - rowsSeen);
    rowsSeen = top.length;
    if (follow.following) {
      root.scrollTop = root.scrollHeight;
      // A session just opened is drawn before its view is shown (the main area's view switches after this draw): keep
      // to the end once it has a size too.
      requestAnimationFrame(() => { if (follow.following) root.scrollTop = root.scrollHeight; });
    }
    drawJump();
  }

  /** A finished turn's quiet line: how long it worked (or that it was stopped), what it changed (opening Changes), when. */
  function drawSummary(sum: TurnSummary): HTMLElement {
    const clock = sum.endedAt !== null ? new Date(sum.endedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
    const w = turnWords({ ms: sum.ms, stopped: sum.stopped, files: sum.changes.files.length, added: sum.changes.added, removed: sum.changes.removed, counted: sum.changes.counted }, clock);
    const files = w.files ? el("button", { type: "button", className: "link turn-files", textContent: w.files, attrs: { "aria-label": reviewLabel(sum.changes.files.length) } }) : null;
    files?.addEventListener("click", () => document.dispatchEvent(new CustomEvent(OPEN_TAB_EVENT, { detail: "changes" })));
    const parts: (Node | string)[] = [];
    for (const p of [w.lead, files, w.clock]) if (p) { if (parts.length) parts.push(" · "); parts.push(p); }
    return el("p", { className: "turn-sum" }, ...parts);
  }

  /**
   * Draw a streaming reply's new words in place: the finished blocks since the last draw are added once, and the live
   * block (with the caret) replaced. False where it can't (a rewrite of what was finished): the row is drawn whole.
   */
  function streamPatch(li: HTMLElement, text: string): boolean {
    const body = li.querySelector<HTMLElement>(".msg.copilot > .md");
    const st = body ? streaming.get(body) : undefined;
    if (!body || !st) return false;
    const { done, live } = streamBlocks(text);
    if (!done.startsWith(st.done)) return false;
    while (body.childNodes.length > st.count) body.lastChild!.remove();
    if (done.length > st.done.length) {
      const fresh = markdownNodes(done.slice(st.done.length));
      body.append(...fresh);
      st.count += fresh.length;
      st.done = done;
    }
    body.append(...markdownNodes(live), el("span", { className: "caret", attrs: { "aria-hidden": "true" } }));
    return true;
  }

  /** What a new or changed item says: a request as it comes (assertive), a reply once it is whole (polite). */
  function announce(item: Item, s: CodeState, sessionId: string): void {
    const title = sessionTitle(s.sessions.byId[sessionId] ?? { name: "" });
    if (item.kind === "request" && !item.done && !told.has(item.key)) {
      told.add(item.key);
      app.onSaid?.("asks", asksSaid(requestTitle(item.request, item.data), title));
    }
    if (item.kind === "assistant" && !item.streaming && item.text.trim() && !told.has(item.key)) {
      told.add(item.key);
      app.onSaid?.("said", replySaid(item.text));
    }
    if (item.kind === "assistant" && item.streaming) told.delete(item.key);
  }

  /** What an item's drawing reads, so it is drawn again when any of it changes. */
  function sigOf(item: Item, s: CodeState, children: Map<string | undefined, Item[]>, diffs: Map<string, string>, sessionId: string): unknown[] {
    if (item.kind === "request") return [item, s.pending[item.requestId], s.answering[item.requestId]];
    if (item.kind === "tool") {
      const kids = children.get(item.toolCallId) ?? [];
      return [item, diffs.get(item.toolCallId), opened.get(item.key), wholeOutput.has(item.key), ...kids.flatMap((k): unknown[] => (k.kind === "request" ? [k, s.pending[k.requestId], s.answering[k.requestId]] : [k]))];
    }
    if (item.kind === "user") return [item, sessionId, !!s.transcripts[sessionId]?.busy || !!s.sessions.byId[sessionId]?.busy];
    if (item.kind === "problem") return [item, retry?.problemKey === item.key ? retry : null];
    return [item];
  }

  /** One of a sent message's actions: each through the SDK's own methods, by its own view (composer, Changes, app). */
  function messageAction(id: MessageAction, item: UserItem, sessionId: string): void {
    const ref = { sessionId, eventId: item.eventId ?? "", text: item.text };
    if (id === "edit") document.dispatchEvent(new CustomEvent(EDIT_MESSAGE_EVENT, { detail: ref }));
    else if (id === "rewind") document.dispatchEvent(new CustomEvent(REWIND_AT_EVENT, { detail: ref }));
    else if (id === "fork") void app.fork(sessionId, item.eventId, item.text);
    else void copyText(item.text).then(ok => { if (ok) app.onSaid?.("said", COPIED); });
  }

  /** What a row's drawing reads: its items, and whether the person opened it or any line in it. */
  function rowSig(row: Row, s: CodeState, children: Map<string | undefined, Item[]>, diffs: Map<string, string>, sessionId: string): unknown[] {
    if (row.kind === "item") return sigOf(row.item, s, children, diffs, sessionId);
    if (row.kind === "group") return [opened.get(row.key), ...row.items.flatMap(i => [i, opened.get(i.key), wholeOutput.has(i.key)])];
    return [opened.get(row.key), row.key === liveKey, ...sigOf(row.item, s, children, diffs, sessionId)];
  }

  function drawRow(row: Row, s: CodeState, sessionId: string, children: Map<string | undefined, Item[]>, diffs: Map<string, string>): HTMLElement {
    switch (row.kind) {
      case "item": return drawItem(row.item, s, sessionId, children, diffs);
      case "line": return drawLine(row.item, s, sessionId, children, diffs);
      case "group": return drawGroup(row, s, sessionId, children, diffs);
      case "file": return drawFile(row.item, s, sessionId, children, diffs);
      case "event": return drawAgent(row.item, s, sessionId, children, diffs);
    }
  }

  /**
   * An edit as a file row: its name and the non-zero sides of its counts, opening to its diff. It is open while it is the
   * newest row of a running turn, so a change is seen as it lands, and closed once the turn has moved on (unless the
   * person opened it themselves).
   */
  function drawFile(t: ToolItem, s: CodeState, sessionId: string, children: Map<string | undefined, Item[]>, diffs: Map<string, string>): HTMLElement {
    const w = lineWords(t);
    const counts = editCounts(diffs.get(t.toolCallId) ?? editDiff(t));
    const parts = counts ? countParts(counts) : null;
    const summary = el("summary", { className: "act-sum", data: { focus: `sum:${t.key}` } },
      ...mark(stateOf(t), "edit"),
      el("span", { className: "act-verb", textContent: w.verb }), " ", el("span", { className: "act-object file-name", textContent: w.object }),
      parts && (parts.add || parts.del) ? el("span", { className: "act-counts" },
        el("span", { className: "sr", textContent: `, ${parts.said}` }),
        parts.add && !createsFile(t) ? el("span", { className: "c-add", textContent: parts.add, attrs: { "aria-hidden": "true" } }) : null,
        parts.del ? el("span", { className: "c-del", textContent: parts.del, attrs: { "aria-hidden": "true" } }) : null) : null,
      w.tag ? el("span", { className: "act-tag", textContent: w.tag }) : null);
    const d = fold(t.key, isOpen(t.key, t.key === liveKey), "act-line file-row", summary, drawTool(t, s, sessionId, children, diffs, true));
    d.dataset.shape = "edit";
    return d;
  }

  /** A sub-agent as one row: its name, what it was asked, how it went; open, its own work as activity rows. */
  function drawAgent(t: ToolItem, s: CodeState, sessionId: string, children: Map<string | undefined, Item[]>, diffs: Map<string, string>): HTMLElement {
    const a = t.agent!;
    const summary = el("summary", { className: "act-sum", data: { focus: `sum:${t.key}` } },
      ...mark(a.state === "running" ? "running" : a.state === "failed" ? "failed" : "done", "agent"),
      el("span", { className: "act-verb agent-name", textContent: a.displayName }), " ",
      el("span", { className: "act-object", textContent: a.description ?? "" }),
      el("span", { className: "act-rest", textContent: ` · ${agentLine(a)}` }));
    const d = fold(t.key, isOpen(t.key), "act-line agent-row", summary, drawTool(t, s, sessionId, children, diffs, true));
    d.dataset.shape = "agent";
    return d;
  }

  /** A `<details>` that keeps the person's own opening across redraws (`data-work`), drawn open or not. */
  function fold(key: string, open: boolean, className: string, summary: HTMLElement, ...body: (Node | null)[]): HTMLDetailsElement {
    return el("details", { className: `disclose ${className}`, open, data: { work: key, drawn: String(open) } }, summary, ...body);
  }
  /**
   * A step's icon (what kind of step: read, search, run, edit, fetch, tool, agent), which becomes the state's symbol
   * while it runs or after it failed, with that state's words for a screen reader (never colour alone).
   */
  function mark(state: "running" | "failed" | "done", kind = "tool"): HTMLElement[] {
    const icon = el("span", { className: "act-icon", attrs: { "aria-hidden": "true" }, data: { kind, ...(state === "done" ? {} : { status: state }) } });
    if (state === "done") return [icon];
    return [icon, el("span", { className: "sr", textContent: state === "running" ? "Working: " : "Failed: " })];
  }
  /** The icon a call's shape takes. */
  const kindOf = (t: ToolItem): string => {
    const s = toolShape(t);
    return s === "view" ? "read" : s === "shell" ? "run" : s === "mcp" || s === "other" ? "tool" : s;
  };
  const stateOf = (t: ToolItem): "running" | "failed" | "done" => (t.state === "running" ? "running" : t.state === "failed" || (t.exitCode !== undefined && t.exitCode !== 0) ? "failed" : "done");

  /** One call as a line of activity that opens to its detail (a command's output, a call's arguments and result). */
  function drawLine(t: ToolItem, s: CodeState, sessionId: string, children: Map<string | undefined, Item[]>, diffs: Map<string, string>, auto = false): HTMLElement {
    const w = lineWords(t);
    const summary = el("summary", { className: "act-sum", data: { focus: `sum:${t.key}` } },
      ...mark(stateOf(t), kindOf(t)),
      el("span", { className: "act-verb", textContent: w.verb }), " ", el("span", { className: "act-object", textContent: w.object }),
      w.tag ? el("span", { className: "act-tag", textContent: w.tag }) : null);
    const d = fold(t.key, isOpen(t.key, auto), "act-line", summary, drawTool(t, s, sessionId, children, diffs, true));
    d.dataset.shape = toolShape(t);
    return d;
  }

  /** Calls in a row as one row named by what they did, each a line once it is open. */
  function drawGroup(row: Extract<Row, { kind: "group" }>, s: CodeState, sessionId: string, children: Map<string | undefined, Item[]>, diffs: Map<string, string>): HTMLElement {
    const l = groupLabel(row.tools, row.live);
    const summary = el("summary", { className: "act-sum", data: { focus: `sum:${row.key}` } },
      ...mark(row.live ? "running" : "done", l.kind),
      el("span", { className: "act-verb", textContent: l.verb }), " ", el("span", { className: "act-object", textContent: l.object }),
      l.rest ? el("span", { className: "act-rest", textContent: ` · ${l.rest}` }) : null,
      l.failed ? el("span", { className: "act-failed" }, el("span", { className: "act-rest", textContent: " · " }), el("span", { className: "act-mark", data: { status: "failed" }, attrs: { "aria-hidden": "true" } }), `${l.failed.toLocaleString("en-GB")} failed`) : null);
    const lines = el("ol", { className: "act-lines", attrs: { "aria-label": groupWords(l) } }, ...row.items.map(i => el("li", { className: `act-item k-${i.kind}`, data: { key: i.key } },
      i.kind === "tool" ? drawLine(i, s, sessionId, children, diffs) : drawItem(i, s, sessionId, children, diffs))));
    return fold(row.key, isOpen(row.key), "activity", summary, lines);
  }

  function drawItem(item: Item, s: CodeState, sessionId: string, children: Map<string | undefined, Item[]>, diffs: Map<string, string>): HTMLElement {
    switch (item.kind) {
      case "user": {
        const tags = item.delivery === "enqueue" ? QUEUED_TAG : item.delivery === "immediate" ? STEERED_TAG : "";
        const busy = !!s.transcripts[sessionId]?.busy || !!s.sessions.byId[sessionId]?.busy;
        // Its actions sit before it in a menu: Edit and resend, Rewind to here, Fork from here, Copy (message-actions.ts).
        const actions = item.owner ? null : menuButton(MESSAGE_ACTIONS, () => messageActions(item, busy).map(a => ({ id: a.id, label: a.label, disabled: a.disabled, run: () => messageAction(a.id, item, sessionId) })), { className: "msg-menu", focus: "msg-menu" });
        return el("div", { className: "msg you" },
          // Who wrote it is said, not shown (the block's place and look say it): only a delivery tag shows.
          el("p", { className: "who" }, el("span", { className: "sr", textContent: `${YOU}: ` }), tags ? el("span", { className: "tag quiet", textContent: tags }) : null),
          el("div", { className: "you-row" }, actions, el("div", { className: "bubble", textContent: item.text })),
          item.attachments.length ? el("p", { className: "hint", textContent: attachedNames(item.attachments) }) : null,
          item.problem ? el("p", { className: "problem-line", textContent: notSent(item.problem) }) : null);
      }
      case "assistant": {
        const body = el("div", { className: "md" });
        if (item.streaming) {
          // Streaming: its finished blocks are kept as they are drawn, and only the live one is drawn again (streamPatch).
          const { done, live } = streamBlocks(item.text);
          const doneNodes = markdownNodes(done);
          body.append(...doneNodes, ...markdownNodes(live), el("span", { className: "caret", attrs: { "aria-hidden": "true" } }));
          streaming.set(body, { done, count: doneNodes.length });
        } else body.append(...markdownNodes(item.text, { highlight: true }));
        // A whole reply can be copied as written (its markdown), from a row under it.
        const copy = !item.streaming && item.text.trim() ? el("button", { type: "button", className: "btn quiet small msg-copy", textContent: COPY_REPLY, attrs: { "aria-label": COPY_REPLY_LABEL }, data: { focus: "copy-reply" } }) : null;
        copy?.addEventListener("click", () => { void copyText(item.text).then(ok => { if (ok) { copy.textContent = COPIED; setTimeout(() => { copy.textContent = COPY_REPLY; }, 1500); } }); });
        return el("div", { className: `msg copilot${item.streaming ? " streaming" : ""}` }, el("span", { className: "sr", textContent: `${COPILOT}: ` }), body, item.sources?.length ? sourcesView(item.sources) : null, copy ? el("div", { className: "msg-actions" }, copy) : null);
      }
      case "image": return el("figure", { className: "picture" }, ...pictureView(item.picture, 1, 1));
      case "reasoning": {
        const d = el("details", { className: "disclose reasoning" }, el("summary", { textContent: item.streaming ? THINKING : REASONING }), el("p", { className: "reasoning-text", textContent: item.text }));
        return d;
      }
      case "tool": return drawTool(item, s, sessionId, children, diffs);
      case "note": if (SEPARATOR_NOTES.has(item.note)) return el("p", { className: `note-sep n-${item.note}` }, el("span", { textContent: noteWords(item.note, item.fields) }));
        return el("p", { className: `note n-${item.note}`, textContent: noteWords(item.note, item.fields), data: { status: noteStatus(item.note, item.fields) } });
      case "hook": return el("p", { className: "note n-hook", textContent: hookWords(item), data: { status: item.state === "running" ? "running" : item.state === "failed" ? "failed" : "done" } });
      case "problem": {
        const fix = remedy(item.remediation);
        const lead = problemLead(item.level, item.type);
        const act = remedyControl(item.remediation);
        if (item.level === "warning") {
          return el("div", { className: "problem warning", attrs: { role: "note" } }, el("p", { className: "problem-lead", textContent: `${lead}: ${item.message}` }), fix ? el("p", { className: "remedy", textContent: fix }) : null, act);
        }
        // The error that ended the last turn offers to send the person's message again (its words: P1-8).
        const again = retry && retry.problemKey === item.key ? retry : null;
        const button = again ? el("button", { type: "button", className: "btn quiet small", textContent: again.changed ? SEND_AGAIN : TRY_AGAIN, data: { focus: "retry" } }) : null;
        const note = again ? retryNote(again.changed, again.attachments) : "";
        button?.addEventListener("click", () => { button.disabled = true; void app.send(sessionId, again!.text, []); });
        if (button && note) { button.setAttribute("aria-describedby", `retry-${idPart(item.key)}`); }
        return el("div", { className: "problem error" },
          el("p", { className: "problem-lead", textContent: lead, data: { status: "failed" } }),
          fix ? el("p", { className: "remedy", textContent: fix }) : null, act,
          button ? el("div", { className: "problem-actions" }, button, note ? el("p", { className: "hint", id: `retry-${idPart(item.key)}`, textContent: note }) : null) : null,
          item.message ? el("details", { className: "disclose" }, el("summary", { textContent: PROBLEM_DETAILS }), el("pre", { className: "detail", textContent: item.message })) : null);
      }
      case "request": {
        const pending = s.pending[item.requestId];
        // While it waits, the request is answered in the dock (dock.ts); here a line says so and takes you there.
        if (!item.done && (pending || !item.by)) {
          const title = requestTitle(item.request, item.data);
          const go = el("button", { type: "button", className: "btn quiet small", textContent: ANSWER_IT, disabled: !pending, attrs: { "aria-label": answerLabel(title) }, data: { focus: "answer-it" } });
          go.addEventListener("click", () => document.dispatchEvent(new CustomEvent(FOCUS_DOCK_EVENT, { detail: item.requestId })));
          return el("div", { className: "request-link", data: { request: item.requestId } },
            el("span", { className: "act-mark", data: { status: "waiting" }, attrs: { "aria-hidden": "true" } }),
            el("span", { className: "request-words", textContent: waitingLine(title) }), go);
        }
        return requestCard(item, { app, sessionId, arming, pending, answering: s.answering[item.requestId] });
      }
      case "event": return el("details", { className: "disclose event" }, el("summary", { textContent: eventSummary(item.type) }), el("pre", { className: "detail", textContent: shownValue(item.data, 8_000) }));
    }
  }

  /** A call's detail: a card of its own, or (`bare`) under its line, whose summary already says what it did. */
  function drawTool(item: ToolItem, s: CodeState, sessionId: string, children: Map<string | undefined, Item[]>, diffs: Map<string, string>, bare = false): HTMLElement {
    const shape = toolShape(item);
    const title = toolTitle(item);
    const tag = item.sandboxed === true ? el("span", { className: "tag quiet", textContent: SANDBOXED_TAG }) : item.sandboxed === false ? el("span", { className: "tag quiet", textContent: UNSANDBOXED_TAG }) : null;
    const head = bare ? (tag ? el("p", { className: "tool-meta" }, tag) : null)
      : el("p", { className: "tool-title", data: { status: item.state === "running" ? "running" : item.state === "failed" ? "failed" : "done" } }, el("span", { className: "tool-name", textContent: title }), tag);
    const box = el("div", { className: `tool s-${shape}${bare ? " bare" : ""}` }, head);
    if (shape === "shell") {
      if (item.command) box.append(el("pre", { className: "tool-command", textContent: item.command }));
      const intent = str(item.args, "description");
      if (intent) box.append(el("p", { className: "hint", textContent: intent }));
    }
    if (shape === "fetch") { const url = str(item.args, "url"); if (url) box.append(el("p", { className: "tool-address", textContent: url })); }
    if (item.progress) box.append(el("p", { className: "hint", textContent: item.progress }));
    if (shape === "agent" && item.agent && bare) {
      // Its own work as activity rows, as the main agent's: words, folded calls, lines.
      if (item.agent.model) box.append(el("p", { className: "hint", textContent: agentModel(item.agent.model) }));
      box.append(el("p", { className: "tool-end", textContent: agentState(item.agent) }));
      const kids = children.get(item.toolCallId) ?? [];
      if (kids.length) box.append(el("ol", { className: "items nested" }, ...activityRows(kids).map(r => el("li", { className: `item k-${r.kind === "item" ? r.item.kind : r.kind}`, data: { key: r.key } }, drawRow(r, s, sessionId, children, diffs)))));
      return box;
    }
    if (shape === "agent" && item.agent) {
      if (item.agent.description) box.append(el("p", { className: "hint", textContent: item.agent.description }));
      box.append(el("p", { className: "tool-end", textContent: agentState(item.agent) }));
      const kids = children.get(item.toolCallId) ?? [];
      if (kids.length) {
        const nested = el("ol", { className: "items nested" }, ...kids.map(k => el("li", { className: `item k-${k.kind}`, data: { key: k.key } }, drawItem(k, s, sessionId, children, diffs))));
        const d = fold(item.key, isOpen(item.key), "work", el("summary", { textContent: agentWork(kids.length, isOpen(item.key)) }), nested);
        box.append(d);
      }
      return box;
    }
    const diff = diffs.get(item.toolCallId) ?? editDiff(item);
    if (shape === "edit" && diff) { const v = diffView(diff, title, { numbered: diffs.has(item.toolCallId), file: item.fileEdits[0]?.path ?? str(item.args, "path") }); if (createsFile(item)) v.classList.add("created"); box.append(v); }
    else if (shape === "edit" && item.fileEdits.length > 1) box.append(el("p", { className: "hint", textContent: item.fileEdits.map(f => pathTail(f.path)).join(", ") }));
    if (item.pictures?.length) {
      const of = item.pictures.length;
      box.append(el("div", { className: "pictures" }, ...item.pictures.map((p, i) => el("figure", { className: "picture" }, ...pictureView(p, i + 1, of)))));
    }
    if (item.picturesWithheld) box.append(el("p", { className: "hint", textContent: picturesWithheld(item.picturesWithheld) }));
    const out = item.output || item.partial || "";
    if (out && shape === "shell") {
      // A console: colour codes gone, the first 5 and last 15 lines with how many between, all of them on asking.
      if (item.outputCut) box.append(el("p", { className: "hint", textContent: OUTPUT_CUT }));
      const f = foldOutput(out, wholeOutput.has(item.key));
      const pre = el("pre", { className: "tool-output console", tabIndex: 0, attrs: { "aria-label": outputLabel(title) } }, f.head);
      if (f.hidden) {
        const more = el("button", { type: "button", className: "link out-more", textContent: moreLines(f.hidden), data: { focus: `more:${item.key}` } });
        more.addEventListener("click", () => { wholeOutput.add(item.key); render(app.state, null); });
        pre.append("\n", more, "\n", f.tail);
      }
      box.append(pre);
      // While it runs, its newest lines are in view.
      if (item.state === "running") requestAnimationFrame(() => { pre.scrollTop = pre.scrollHeight; });
    } else if (out && item.state !== "done") {
      if (item.outputCut) box.append(el("p", { className: "hint", textContent: OUTPUT_CUT }));
      box.append(el("pre", { className: "tool-output", textContent: out, tabIndex: 0, attrs: { "aria-label": outputLabel(title) } }));
    }
    if (item.error?.message) {
      box.append(el("pre", { className: "tool-output error", textContent: item.error.message, tabIndex: 0, attrs: { "aria-label": outputLabel(title) } }));
      const fix = remedy(item.error.remediation);
      if (fix) box.append(el("p", { className: "remedy", textContent: fix }));
    }
    if (shape !== "shell" && shape !== "edit" && (item.args || item.argsText || item.result)) {
      const fold = el("details", { className: "disclose tool-more" }, el("summary", { textContent: TOOL_DETAILS }));
      if (item.args || item.argsText) fold.append(el("p", { className: "card-sub", textContent: TOOL_ARGS }), el("pre", { className: "detail", textContent: item.argsText ?? shownValue(item.args, 8_000) }));
      if (item.result) fold.append(el("p", { className: "card-sub", textContent: TOOL_RESULT }), el("pre", { className: "detail", textContent: item.result.length > 8_000 ? `${item.result.slice(0, 8_000)}…` : item.result }));
      box.append(fold);
    }
    // Reads, searches and edits that went well need no ending line, nor a command that ended with 0 (as a console shows
    // it: the exit code only when it isn't 0).
    const shellFine = shape === "shell" && item.state === "done" && (item.exitCode ?? 0) === 0;
    const end = !shellFine && (shape === "shell" || item.state === "failed" || shape === "other" || shape === "mcp") ? toolEnd(item) : "";
    if (end) box.append(el("p", { className: "tool-end", textContent: end }));
    return box;
  }

  /**
   * The button under a problem for the remedy the SDK names, where the window can do it: sign-in opens Ember's settings
   * at Copilot's sign-in (main: CODE_IPC.openSignIn), the sandbox's opens Customise › Sandbox, a rewind the Changes
   * tab's rewind points. None where the stand-in or main has no way (the words above still say what to do).
   */
  function remedyControl(remediation: string | undefined): HTMLElement | null {
    const a = remedyAction(remediation);
    if (!a || (a === "sign-in" && !app.api.openSignIn)) return null;
    const b = el("button", { type: "button", className: "btn quiet small remedy-act", textContent: remedyButton(a), data: { focus: `remedy-${a}` } });
    b.addEventListener("click", () => {
      if (a === "sign-in") app.api.openSignIn?.();
      else if (a === "sandbox") app.showView({ kind: "customise", section: "sandbox" });
      else app.setUi({ panelOpen: true, panelTab: "changes" });
    });
    return el("div", { className: "remedy-actions" }, b);
  }

  return {
    render,
    firstOpenRequest: () => list.querySelector<HTMLElement>(".request-link"),
  };
}

/** The state symbol a note carries: under way, failed, stopped or done. */
function noteStatus(note: string, f: Readonly<Record<string, string | number | boolean | undefined>>): string {
  if (note === "compaction" || note === "workflow") return f.state === "running" ? "running" : f.state === "failed" || f.state === "errored" ? "failed" : f.state === "cancelled" ? "stopped" : "done";
  if (note === "task") return f.outcome === "blocked" ? "failed" : "done";
  if (note === "reconnect" || note === "deselected" || note === "tier") return "failed";
  return note === "abort" ? "stopped" : "done";
}

/**
 * A picture: an <img> of the data URL images.ts built and checked (never a URL from the payload), with its words as its
 * text alternative; it neither navigates nor loads anything (the page's CSP allows data: images only).
 */
function pictureView(p: { src: string; description?: string }, n: number, of: number): Node[] {
  const label = pictureLabel(p.description, n, of);
  const img = el("img", { className: "picture-img", attrs: { alt: label, src: p.src, draggable: "false", decoding: "async", loading: "lazy" } });
  return [img, p.description ? el("figcaption", { className: "hint", textContent: p.description }) : null].filter((x): x is HTMLElement => !!x);
}

/** A reply's cited sources, folded: each a web link (opened by main) or a file named, never a navigation of the window. */
function sourcesView(sources: readonly Source[]): HTMLElement {
  const items = sources.map(s => {
    if (s.url && linkKind(s.url) === "web") {
      const a = el("a", { className: "md-link", textContent: s.title, attrs: { href: s.url, title: s.url } });
      a.dataset.href = s.url;
      return el("li", {}, a);
    }
    return el("li", {}, el("span", { textContent: s.title }), s.path && s.path !== s.title ? el("span", { className: "md-href", textContent: ` (${pathTail(s.path)})` }) : null);
  });
  return el("details", { className: "disclose sources" }, el("summary", { textContent: `${SOURCES}: ${sourcesSummary(sources.length)}` }), el("ul", { className: "source-list" }, ...items));
}

/** Focus that was in a redrawn item goes to the same control in its new drawing, or to the item itself. */
function refocus(fresh: HTMLElement, was: HTMLElement): void {
  const name = was.dataset.focus;
  const same = name ? fresh.querySelector<HTMLElement>(`[data-focus="${CSS.escape(name)}"]`) : null;
  const target = same && !(same as HTMLButtonElement).disabled ? same : fresh;
  if (target === fresh) fresh.tabIndex = -1;
  target.focus({ preventScroll: true });
}

const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);


export type { RequestItem };
/** Kept here for the views that read it from the transcript's module. */
export { editDiff };
