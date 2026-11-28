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
