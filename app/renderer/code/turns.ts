/**
 * What a turn did, read from the transcript alone (no call to the SDK): the diffs each edit carried, the files the
 * turn changed and their counts, and how long it took. The composer's capsule ("3 files changed +12 −4 · Review", P1-2
 * of the front-end study) and the turn's summary line (P1-7: Codex's "Worked for 2m 5s") read them. Pure:
 * test/unit/code-turns.test.ts.
 */
import { diffRows } from "../shared/diff-rows";
import { permissionCard } from "./requests";
import { str, sub } from "./sdk";
import type { Item, ToolItem } from "./transcript";

/** The diff each tool call's write request carried, so the edit's row shows what changed once the card is a record. */
export function diffsByTool(t: { items: readonly Item[] }): Map<string, string> {
  const out = new Map<string, string>();
  for (const i of t.items) {
    if (i.kind !== "request" || i.request !== "permission") continue;
    const r = sub(i.data, "permissionRequest");
    const tool = str(r, "toolCallId") ?? str(i.data, "toolCallId");
    const v = permissionCard(i.data).view;
    if (tool && v.kind === "write" && v.diff) out.set(tool, v.diff);
  }
  return out;
}

/**
 * Where no write request carried a diff (the session allowed the edit without asking), the edit's own arguments as one:
 * the text it replaced and the text it put in its place (`old_str`/`new_str`), or a new file's text. Its line numbers
 * aren't the file's, so the view leaves them out.
 */
export function editDiff(item: ToolItem): string | undefined {
  const before = str(item.args, "old_str", true), after = str(item.args, "new_str", true);
  const lines = (s: string, sign: string) => s.replace(/\n$/, "").split("\n").map(l => sign + l);
  if (before !== undefined && after !== undefined) return ["@@ -1 +1 @@", ...lines(before, "-"), ...lines(after, "+")].join("\n");
  const text = str(item.args, "file_text", true) ?? str(item.args, "content", true);
  if (text !== undefined && item.tool.toLowerCase() === "create") return ["@@ -0,0 +1 @@", ...lines(text, "+")].join("\n");
  return undefined;
}

/** The items since the person's last message to the main agent (the turn under way, or the last one). */
export function lastTurn(items: readonly Item[]): Item[] {
  for (let n = items.length - 1; n >= 0; n--) { const i = items[n]; if (i.kind === "user" && !i.owner) return items.slice(n + 1); }
  return items.slice();
}

/** The files some items changed (each once, in order) and their counts where every edit's diff is known. */
export interface Changes { files: string[]; added: number; removed: number; counted: boolean }
export function changesIn(items: readonly Item[], diffs: ReadonlyMap<string, string>): Changes {
  const files: string[] = [];
  let added = 0, removed = 0, counted = true;
  for (const i of items) {
    if (i.kind !== "tool" || i.state !== "done" || !i.fileEdits.length) continue;
    for (const f of i.fileEdits) if (!files.includes(f.path)) files.push(f.path);
    const d = diffs.get(i.toolCallId) ?? editDiff(i);
    if (!d) { counted = false; continue; }
    const r = diffRows(d);
    added += r.added;
    removed += r.removed;
  }
  return { files, added, removed, counted: counted && files.length > 0 };
}

/** A finished turn, as its summary line tells it. */
export interface TurnSummary { after: string; ms: number | null; stopped: boolean; changes: Changes; endedAt: number | null }

const time = (s: string | undefined): number => (s ? Date.parse(s) : NaN);

/**
 * Each finished turn of the main agent, keyed by its last item's key (the summary goes after it): a turn is what came
 * between two of the person's messages, finished when another message follows it or the session isn't busy. Its time
 * runs from the person's message to the last thing it did; it was stopped where a Stop's note is in it.
 */
export function turnSummaries(top: readonly Item[], all: readonly Item[], busy: boolean, diffs: ReadonlyMap<string, string>): Map<string, TurnSummary> {
  const out = new Map<string, TurnSummary>();
  const starts: number[] = [];
  top.forEach((i, n) => { if (i.kind === "user" && !i.owner) starts.push(n); });
  starts.forEach((s, k) => {
    const end = k + 1 < starts.length ? starts[k + 1] : top.length;
    if (end === top.length && busy) return;
    const seg = top.slice(s + 1, end).filter(i => !(i.kind === "user"));
    if (!seg.some(i => i.kind === "tool" || i.kind === "assistant")) return;
    const user = top[s] as Extract<Item, { kind: "user" }>;
    // Its sub-agents' own items count too (their edits are the turn's).
    const keys = new Set(seg.filter((i): i is ToolItem => i.kind === "tool").map(i => i.toolCallId));
    const nested = all.filter(i => i.owner && keys.has(i.owner));
    let last = NaN;
    for (const i of [...seg, ...nested]) {
      const t = i.kind === "tool" ? time(i.endedAt) : i.kind === "assistant" ? time(i.at) : NaN;
      if (Number.isFinite(t) && !(last >= t)) last = t;
    }
    const from = time(user.at);
    out.set(seg[seg.length - 1].key, {
      after: seg[seg.length - 1].key,
      ms: Number.isFinite(from) && Number.isFinite(last) && last >= from ? last - from : null,
      stopped: seg.some(i => i.kind === "note" && i.note === "abort"),
      changes: changesIn([...seg, ...nested], diffs),
      endedAt: Number.isFinite(last) ? last : null,
    });
  });
  return out;
}

/**
 * What the last turn's error offers (P1-8: opencode's retry, Cline's failed request): sending the person's message
 * again (its words; attachments can't be sent again from here), only for the error that ended the last turn, and not
 * while a turn runs. `changed`: the turn changed files before it stopped, so the button says "Send again".
 */
export function retryOf(top: readonly Item[], busy: boolean, diffs: ReadonlyMap<string, string>): { problemKey: string; text: string; attachments: number; changed: boolean } | null {
  if (busy) return null;
  let u = -1;
  for (let n = top.length - 1; n >= 0; n--) { const i = top[n]; if (i.kind === "user" && !i.owner) { u = n; break; } }
  if (u < 0) return null;
  const user = top[u] as Extract<Item, { kind: "user" }>;
  const after = top.slice(u + 1);
  const problem = [...after].reverse().find(i => i.kind === "problem" && i.level === "error");
  if (!problem || !user.text.trim()) return null;
  return { problemKey: problem.key, text: user.text, attachments: user.attachments.length, changed: changesIn(after, diffs).files.length > 0 };
}

/** How long some items took, from the first's start to the last's end (null where the events carry no times). */
export function spanOf(items: readonly Item[], startedAt?: string): number | null {
  let from = startedAt ? Date.parse(startedAt) : NaN, to = NaN;
  for (const i of items) {
    if (i.kind !== "tool") continue;
    const a = i.startedAt ? Date.parse(i.startedAt) : NaN, b = i.endedAt ? Date.parse(i.endedAt) : NaN;
    if (Number.isFinite(a) && !(from <= a)) from = a;
    if (Number.isFinite(b) && !(to >= b)) to = b;
  }
  return Number.isFinite(from) && Number.isFinite(to) && to >= from ? to - from : null;
}
