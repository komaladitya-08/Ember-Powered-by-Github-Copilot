/**
 * The transcript's rows, worked out from its items: what the agent did between its words folds into one activity row
 * named by what it did ("Ran 2 commands · read 3 files, 1 search"), each call a line of its own once the row is open,
 * an edit is a file row and a sub-agent an event row (P0-1 and P0-2 of the front-end study: opencode's line, file and
 * event layouts and its context groups, Codex's "Explored" cells). Everything else stays a row of its own. Pure: no
 * DOM, no IPC, so the rules are unit-tested (test/unit/code-activity.test.ts); transcript-view.ts draws the rows.
 *
 * The constraints: a row's key never changes as its run grows (its first item's), so opening it survives a redraw;
 * a group's label counts commands and never quotes one; a failure is said in words and a symbol, never colour alone;
 * the person's own command (`userRequested`) is never folded away.
 */
import { diffRows } from "../shared/diff-rows";
import { pathTail, toolShape, type ToolShape } from "./copy";
import { stripAnsi } from "./terminal-model";
import type { Item, ToolItem } from "./transcript";

export type Row =
  /** Prose, the person's message, a request, a problem, a note, a reasoning fold: drawn as itself. */
  | { kind: "item"; key: string; item: Item }
  /** One call on its own: a line that opens to its detail. */
  | { kind: "line"; key: string; item: ToolItem }
  /** Two or more calls in a row (with the reasoning between them): one row named by what they did. */
  | { kind: "group"; key: string; items: Item[]; tools: ToolItem[]; live: boolean }
  /** An edit: one row per change, with its counts, opening to its diff. */
  | { kind: "file"; key: string; item: ToolItem }
  /** A sub-agent: one row opening to its own work. */
  | { kind: "event"; key: string; item: ToolItem };

/** Shapes that fold into an activity group. */
const GROUPABLE: ReadonlySet<ToolShape> = new Set(["view", "search", "fetch", "mcp", "other", "shell"]);

/** The rows of `items` (already filtered and windowed), in order. */
export function activityRows(items: readonly Item[]): Row[] {
  const out: Row[] = [];
  let run: Item[] = [];
  const flush = () => {
    // Reasoning after the run's last call belongs to what comes next: it goes out as itself.
    let end = run.length;
    while (end > 0 && run[end - 1].kind !== "tool") end--;
    const body = run.slice(0, end), tail = run.slice(end);
    const tools = body.filter((i): i is ToolItem => i.kind === "tool");
    if (tools.length === 1) for (const i of body) out.push(i.kind === "tool" ? { kind: "line", key: i.key, item: i } : { kind: "item", key: i.key, item: i });
    else if (tools.length > 1) out.push({ kind: "group", key: `g:${body[0].key}`, items: body, tools, live: tools.some(t => t.state === "running") });
    for (const i of tail) out.push({ kind: "item", key: i.key, item: i });
    run = [];
  };
  for (const i of items) {
    if (i.kind === "tool") {
      const shape = toolShape(i);
      if (shape === "edit") { flush(); out.push({ kind: "file", key: i.key, item: i }); continue; }
      if (shape === "agent") { flush(); out.push({ kind: "event", key: i.key, item: i }); continue; }
      if (GROUPABLE.has(shape) && !i.userRequested) { run.push(i); continue; }
      flush();
      out.push({ kind: "line", key: i.key, item: i });
      continue;
    }
    if ((i.kind === "reasoning" || i.kind === "hook") && run.length) { run.push(i); continue; }
    flush();
    out.push({ kind: "item", key: i.key, item: i });
  }
  flush();
  return out;
}

/** A line's words: the verb (quiet), what it acted on (bright), and a tag for how it ended when it didn't go well. */
export interface LineWords { verb: string; object: string; tag?: string }

const arg = (args: Record<string, unknown> | null, ...keys: string[]): string | undefined => {
  for (const k of keys) { const v = args?.[k]; if (typeof v === "string" && v) return v; }
  return undefined;
};
/** A command cut to one line for a row (the open row shows it whole). */
export function commandLine(command: string, max = 120): string {
  const first = command.trim().split("\n")[0] ?? "";
  const cut = first.length > max ? `${first.slice(0, max - 1)}…` : first;
  return command.trim().includes("\n") && !cut.endsWith("…") ? `${cut} …` : cut;
}

/** How a call ended, as a row's tag: only when it didn't succeed (an exit code other than 0, a failure). */
export function endTag(t: Pick<ToolItem, "state" | "exitCode">): string | undefined {
  if (t.state === "running") return undefined;
  if (t.exitCode !== undefined && t.exitCode !== 0) return `Exit ${t.exitCode}`;
  if (t.state === "failed") return "Failed";
  return undefined;
}

/** One call as a line of activity ("Read src/login.ts", "Searched “res.redirect” in src", "Ran npm test"). */
export function lineWords(t: ToolItem): LineWords {
  const running = t.state === "running";
  const tag = endTag(t);
  const path = arg(t.args, "path", "file_path", "filePath") ?? (t.fileEdits.length === 1 ? t.fileEdits[0].path : undefined);
  const w = (verb: string, object: string): LineWords => (tag ? { verb, object, tag } : { verb, object });
  switch (toolShape(t)) {
    case "shell": return w(running ? "Running" : "Ran", t.command ? commandLine(t.command) : "a command");
    case "view": return w(running ? "Reading" : "Read", path ? pathTail(path) : "a file");
    case "search": {
      const pattern = arg(t.args, "pattern", "query", "glob", "regex");
      const where = arg(t.args, "path", "cwd", "directory");
      return w(running ? "Searching for" : "Searched for", `${pattern ? `“${pattern}”` : "files"}${where ? ` in ${pathTail(where)}` : ""}`);
    }
    case "fetch": {
      const what = arg(t.args, "url", "query") ?? "a web address";
      if (t.tool.toLowerCase() === "web_search") return w(running ? "Searching the web for" : "Searched the web for", `“${what}”`);
      return w(running ? "Fetching" : "Fetched", what);
    }
    case "mcp": return w(running ? "Using" : "Used", `“${t.mcp!.tool}” from “${t.mcp!.server}”`);
    case "edit": {
      const create = t.tool.toLowerCase() === "create" || t.fileEdits.some(f => f.kind === "create");
      const what = path ? pathTail(path) : t.fileEdits.length > 1 ? `${t.fileEdits.length} files` : "a file";
      return w(running ? (create ? "Creating" : "Changing") : (create ? "Created" : "Changed"), what);
    }
    case "agent": return w(t.agent!.displayName, t.agent!.description ?? "");
    default: return w(running ? "Using" : "Used", t.title ?? t.tool);
  }
}

const count = (n: number, one: string, many: string) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
/** Two names or fewer are named; past that, counted. */
const namesOr = (names: readonly string[], one: string, many: string) => {
  const unique = [...new Set(names)];
  return unique.length && unique.length <= 2 ? unique.join(", ") : count(names.length, one, many);
};

/** A group's label: what it did most (run > tool > explore), the rest after it, and how many failed. */
export interface GroupLabel { verb: string; object: string; rest: string; failed: number; /** What it did most, for its icon. */ kind: "run" | "tool" | "search" }

export function groupLabel(tools: readonly ToolItem[], live = false): GroupLabel {
  const by = (s: ToolShape | ToolShape[]) => tools.filter(t => ([] as ToolShape[]).concat(s).includes(toolShape(t)));
  const commands = by("shell"), used = by(["mcp", "other"]), reads = by("view"), searches = by(["search", "fetch"]);
  const readNames = reads.map(t => { const p = arg(t.args, "path", "file_path", "filePath"); return p ? pathTail(p) : ""; }).filter(Boolean);
  const readPart = reads.length ? (readNames.length === reads.length ? namesOr(readNames, "file", "files") : count(reads.length, "file", "files")) : "";
  const searchPart = searches.length ? count(searches.length, "search", "searches") : "";
  const servers = [...new Set(used.map(t => (t.mcp ? `“${t.mcp.server}”` : "")).filter(Boolean))];
  const usedPart = used.length ? (servers.length === 1 && used.every(t => t.mcp) ? servers[0] : count(used.length, "tool", "tools")) : "";
  const failed = tools.filter(t => t.state === "failed" || (t.exitCode !== undefined && t.exitCode !== 0)).length;
  const join = (parts: string[]) => parts.filter(Boolean).join(", ");
  if (commands.length) {
    return { verb: live ? "Running" : "Ran", object: count(commands.length, "command", "commands"), rest: join([usedPart && `used ${usedPart}`, readPart && `read ${readPart}`, searchPart]), failed, kind: "run" };
  }
  if (used.length) return { verb: live ? "Using" : "Used", object: usedPart, rest: join([readPart && `read ${readPart}`, searchPart]), failed, kind: "tool" };
  return { verb: live ? "Exploring" : "Explored", object: join([readPart, searchPart]), rest: "", failed, kind: "search" };
}

/** How much of a command's output an open row shows before its "more lines" (Codex's preview: 5 first, 15 last). */
export const OUTPUT_HEAD = 5;
export const OUTPUT_TAIL = 15;

/** A command's output as a console shows it: colour codes gone, the first and last lines with how many between. */
export function foldOutput(text: string, whole = false): { head: string; hidden: number; tail: string } {
  const clean = stripAnsi(text).replace(/\n+$/, "");
  const lines = clean.split("\n");
  if (whole || lines.length <= OUTPUT_HEAD + OUTPUT_TAIL + 1) return { head: clean, hidden: 0, tail: "" };
  return { head: lines.slice(0, OUTPUT_HEAD).join("\n"), hidden: lines.length - OUTPUT_HEAD - OUTPUT_TAIL, tail: lines.slice(-OUTPUT_TAIL).join("\n") };
}

/** An edit's counts from its diff, and only their non-zero sides as a row shows them ("+3 −1", "+4"). */
export function editCounts(diff: string | undefined): { added: number; removed: number } | null {
  if (!diff) return null;
  const d = diffRows(diff);
  return { added: d.added, removed: d.removed };
}
export function countParts(c: { added: number; removed: number }): { add?: string; del?: string; said: string } {
  const n = (k: number) => k.toLocaleString("en-GB");
  const lines = (k: number) => `${n(k)} ${k === 1 ? "line" : "lines"}`;
  const said = [c.added ? `${lines(c.added)} added` : "", c.removed ? `${lines(c.removed)} removed` : ""].filter(Boolean).join(", ");
  return { ...(c.added ? { add: `+${n(c.added)}` } : {}), ...(c.removed ? { del: `−${n(c.removed)}` } : {}), said };
}
/** Whether an edit made the file (its lines are all new, so they aren't tinted as added). */
export function createsFile(t: Pick<ToolItem, "tool" | "fileEdits">): boolean {
  return t.tool.toLowerCase() === "create" || (t.fileEdits.length > 0 && t.fileEdits.every(f => f.kind === "create"));
}

/** A sub-agent's state as its row says it after its task: how long and how many steps, or how it ended. */
export function agentLine(a: { state: string; totalToolCalls?: number; durationMs?: number }): string {
  if (a.state === "running") return "Working…";
  if (a.state === "failed") return "Failed";
  if (a.state === "cancelled") return "Cancelled";
  const parts = [a.durationMs !== undefined ? elapsedWords(a.durationMs) : "", a.totalToolCalls !== undefined ? count(a.totalToolCalls, "step", "steps") : ""].filter(Boolean);
  return parts.join(" · ") || "Done";
}

/** A span of time as a row says it: "4 s", "1 min 12 s", "1 h 3 min". */
export function elapsedWords(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60), r = s % 60;
  if (m < 60) return r ? `${m} min ${r} s` : `${m} min`;
  const h = Math.floor(m / 60), rm = m % 60;
  return rm ? `${h} h ${rm} min` : `${h} h`;
}

/** A group's whole label as one line (its summary's words, and what a screen reader hears). */
export function groupWords(l: GroupLabel): string {
  return `${l.verb} ${l.object}${l.rest ? ` · ${l.rest}` : ""}${l.failed ? ` · ${l.failed.toLocaleString("en-GB")} failed` : ""}`;
}
