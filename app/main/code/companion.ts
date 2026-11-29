/**
 * The companion over the coding sessions (docs/CODING-APP.md §5): what it may ask of the hub, on whose words, how
 * fast, and what it reads back, as plain text for the conductor's tools (app/main/agent/coding-tools.ts) and plain
 * sentences for the bubble.
 *
 * The constraint behind it: the companion acts for the person, never as them, and drives Ember's own coding window
 * through the hub's own commands, never by accessibility, screenshots or the cursor. What it may do is one table
 * (`COMPANION_TABLE`), enforced in the hub by actor and by where the words came from (`companionGate`, called by
 * `CodeHub.dispatch` before anything runs), never by the prompt:
 * - **free**: reading and showing, and housekeeping that can be undone (rename, pin, archive, restore, a queued
 *   message taken out), and Stop;
 * - **asked**: only while the person's own words this turn ask for something (typed, or spoken and heard as theirs:
 *   never words heard over Ember's voice, words Ember can't tell from other sound, a suggestion pressed, or, while
 *   Voice Match is on, a voice it didn't verify);
 * - **explicit**: the dangerous ones (answering a request, a mode that asks less, autopilot, deleting, a rewind of
 *   files, the person's own command in a terminal, removing a project, a permission rule, a plugin), only when those
 *   words name that very act (`explicitAsk`), once per request (`CompanionGrants`), announced in the bubble in Ember's
 *   words (`actAnnouncement`) and audited with the provenance;
 * - **never**: everything else (pickers, arbitrary RPC by name, attaching what main didn't list, the sandbox, the
 *   companion's own limits, reading a working-folder file).
 * What it reads from a session is untrusted text, wrapped so before a model sees it; what it says of a request waiting
 * is built by Ember from the request's kind, a bounded first line of its command, a file's name, an address's host or
 * an MCP server and tool, never the model's words. Plain Node.
 */

import path from "node:path";
import type { CodeDone, CodePendingRequest, CodePermissionMode, CodeProject, CodeRequestKind, CodeSdkEvent, CodeSessionRow } from "../../shared/code";
import type { CODE_EFFORTS } from "../../shared/code";
import { injectionSignals } from "../perception/injection";
import { ownWords } from "../memory/service";
import { CODE_REFUSALS } from "./guards";
import type { CodeAnswers, CodeCommand } from "./hub";

// ── Who may do what ────────────────────────────────────────────────────────────────────────────────────────────────

/** How much a companion's act needs: nothing, the person's words this turn, their words naming it, or never. */
export type CompanionClass = "free" | "asked" | "explicit" | "never";

/** Every act the companion may name, and its class. A command or op the table doesn't name is refused (fail closed). */
export const COMPANION_TABLE = {
  // Free: reading, showing, housekeeping that can be undone, Stop.
  list: "free", read: "free", show: "free", "requests.list": "free", "settings.read": "free", "folder.list": "free",
  rename: "free", pin: "free", archive: "free", restore: "free", "queue.list": "free", "queue.remove": "free",
  "plan.read": "free", "objective.read": "free", "todos.read": "free", "diff.read": "free", "rewind.list": "free", "rewind.preview": "free",
  "agents.list": "free", "schedules.list": "free", usage: "free", "models.list": "free", "mcp.list": "free", "skills.list": "free",
  "plugins.list": "free", "agents.custom": "free", "rules.list": "free", storage: "free", interrupt: "free", stopAll: "free",
  // Asked: the person's own words this turn ask for it.
  start: "asked", send: "asked", queue: "asked", steer: "asked", "queue.edit": "asked", fork: "asked", export: "asked", handoff: "asked",
  model: "asked", effort: "asked", agentMode: "asked", "permissionMode.more": "asked", "plan.write": "asked", "objective.write": "asked",
  rewind: "asked", compact: "asked", "mcp.toggle": "asked", "mcp.run": "asked", "skills.toggle": "asked", "agent.select": "asked",
  "agents.start": "asked", "agents.message": "asked", "agents.cancel": "asked", "schedules.stop": "asked", "projects.add": "asked",
  "projects.settings": "asked", "requests.refuse": "asked",
  // Explicit: the person's words this turn name this very act; once per request; announced and audited.
  "requests.approve": "explicit", "permissionMode.less": "explicit", "agentMode.autopilot": "explicit", delete: "explicit",
  "rewind.files": "explicit", shell: "explicit", "projects.remove": "explicit", "rules.add": "explicit", "rules.remove": "explicit",
  "plugins.install": "explicit", "plugins.update": "explicit", "plugins.uninstall": "explicit",
  // Never, whatever is asked.
  attach: "never", detach: "never", markRead: "never", shown: "never", pickAttachments: "never", rpc: "never", openLink: "never",
  readFile: "never", "projects.pick": "never", projectFolders: "never", configure: "never", prune: "never", "mcp.edit": "never",
  "settings.limits": "never", "requests.withheld": "never",
} as const satisfies Record<string, CompanionClass>;

/** An act of the companion's, by its name in the table. */
export type CompanionAct = keyof typeof COMPANION_TABLE;

/** The class of `act`: never for one the table doesn't name. */
export function companionClass(act: string): CompanionClass {
  return Object.prototype.hasOwnProperty.call(COMPANION_TABLE, act) ? COMPANION_TABLE[act as CompanionAct] : "never";
}

/** How much each permission mode lets a session do without asking: higher asks less. */
export const MODE_RANK: Readonly<Record<CodePermissionMode, number>> = { manual: 0, assisted: 1, "allow-all": 2 };

/**
 * The hub's named operations for the companion: each one becomes one fixed SDK method with params Ember builds
 * (`opCall`), so the companion never names a method (no RPC by name) and every call still passes the window's guards.
 */
export type CompanionOp =
  | { name: "queue.list" } | { name: "queue.remove"; id: string } | { name: "queue.edit"; id: string; text: string }
  | { name: "model"; model: string; effort?: (typeof CODE_EFFORTS)[number] } | { name: "effort"; effort: (typeof CODE_EFFORTS)[number] }
  | { name: "plan.read" } | { name: "plan.write"; content: string } | { name: "objective.read" } | { name: "objective.write"; content: string }
  | { name: "todos.read" } | { name: "diff.read"; mode?: "session" | "unstaged" | "branch" }
  | { name: "rewind.list" } | { name: "rewind.preview"; eventId: string } | { name: "rewind"; eventId: string; files: boolean }
  | { name: "shell"; command: string } | { name: "compact" } | { name: "usage" }
  | { name: "agents.list" } | { name: "agents.message"; id: string; message: string } | { name: "agents.cancel"; id: string }
  | { name: "agents.start"; agentType: string; prompt: string; title?: string }
  | { name: "schedules.list" } | { name: "schedules.stop"; id: string }
  | { name: "mcp.list" } | { name: "mcp.on" | "mcp.off" | "mcp.start" | "mcp.stop" | "mcp.restart"; server: string }
  | { name: "skills.list" } | { name: "skills.on" | "skills.off"; skill: string }
  | { name: "plugins.list" } | { name: "plugins.install"; source: string } | { name: "plugins.update" | "plugins.uninstall"; plugin: string }
  | { name: "agents.custom" } | { name: "agent.select"; agent: string }
  | { name: "rules.list" } | { name: "rules.add" | "rules.remove"; kind: string; argument: string | null; scope: "session" | "location" }
  | { name: "models.list" } | { name: "storage" };

/** Each op's act in the table. */
export function opAct(op: CompanionOp): CompanionAct {
  switch (op.name) {
    case "model": return "model";
    case "effort": return "effort";
    case "rewind": return op.files ? "rewind.files" : "rewind";
    case "mcp.on": case "mcp.off": return "mcp.toggle";
    case "mcp.start": case "mcp.stop": case "mcp.restart": return "mcp.run";
    case "skills.on": case "skills.off": return "skills.toggle";
    default: return op.name;
  }
}

/** The SDK call an op becomes: scope, method and params, built here and nowhere else. Null: no SDK call (Ember's own). */
export function opCall(op: CompanionOp, extra: { requestId?: string } = {}): { scope: "client" | "session"; method: string; params: Record<string, unknown> } | null {
  const s = (method: string, params: Record<string, unknown> = {}) => ({ scope: "session" as const, method, params });
  const c = (method: string, params: Record<string, unknown> = {}) => ({ scope: "client" as const, method, params });
  switch (op.name) {
    case "queue.list": return s("queue.pendingItems");
    case "queue.remove": return s("queue.removeAt", { id: op.id });
    case "queue.edit": return s("queue.updateText", { id: op.id, text: op.text });
    case "model": return s("model.switchTo", { modelId: op.model, ...(op.effort ? { reasoningEffort: op.effort } : {}) });
    case "effort": return s("model.setReasoningEffort", { reasoningEffort: op.effort });
    case "plan.read": return s("plan.read");
    case "plan.write": return s("plan.update", { content: op.content });
    case "objective.read": return s("workspaces.readAutopilotObjective");
    case "objective.write": return s("workspaces.writeAutopilotObjective", { content: op.content });
    case "todos.read": return s("plan.readSqlTodos");
    case "diff.read": return s("workspaces.diff", { mode: op.mode ?? "session" });
    case "rewind.list": return s("history.listRewindPoints");
    case "rewind.preview": return s("history.previewRewind", { eventId: op.eventId });
    case "rewind": return s("history.rewind", { eventId: op.eventId, mode: op.files ? "conversation-and-files" : "conversation" });
    case "shell": return s("shell.executeUserRequested", { requestId: extra.requestId ?? "ember-companion", command: op.command });
    case "compact": return s("history.compact", { trigger: "manual" });
    case "usage": return s("usage.getMetrics");
    case "agents.list": return s("tasks.list");
    case "agents.message": return s("tasks.sendMessage", { id: op.id, message: op.message });
    case "agents.cancel": return s("tasks.cancel", { id: op.id });
    case "agents.start": return s("tasks.startAgent", { agentType: op.agentType, prompt: op.prompt, ...(op.title ? { name: op.title } : {}) });
    case "schedules.list": return s("schedule.list");
    case "schedules.stop": return s("schedule.stop", { id: op.id });
    case "mcp.list": return s("mcp.list");
    case "mcp.on": return c("mcp.config.enable", { names: [op.server] });
    case "mcp.off": return c("mcp.config.disable", { names: [op.server] });
    case "mcp.start": return s("mcp.startServer", { serverName: op.server });
    case "mcp.stop": return s("mcp.stopServer", { serverName: op.server });
    case "mcp.restart": return s("mcp.restartServer", { serverName: op.server });
    case "skills.list": return s("skills.list");
    case "skills.on": return s("skills.enable", { name: op.skill });
    case "skills.off": return s("skills.disable", { name: op.skill });
    case "plugins.list": return c("plugins.list");
    case "plugins.install": return c("plugins.install", { source: op.source });
    case "plugins.update": return c("plugins.update", { name: op.plugin });
    case "plugins.uninstall": return c("plugins.uninstall", { name: op.plugin });
    case "agents.custom": return s("agent.list", { includeBuiltInAgents: true });
    case "agent.select": return s("agent.select", { name: op.agent });
    case "rules.add": return s("permissions.modifyRules", { scope: op.scope, add: [{ kind: op.kind, argument: op.argument }] });
    case "rules.remove": return s("permissions.modifyRules", { scope: op.scope, remove: [{ kind: op.kind, argument: op.argument }] });
    case "models.list": return c("models.list", {});
    case "storage": return c("sessions.getSizes", {});
    case "rules.list": return null;
  }
}

/** Whether an answer only turns a request down (always allowed when the person asks), by the SDK's shape for its kind. */
export function answerRefuses(kind: CodeRequestKind, payload: unknown): boolean {
  const o = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  switch (kind) {
    case "permission": return o.kind === "reject";
    case "exit-plan-mode": return o.approved === false;
    case "auto-mode-switch": return payload === "no";
    case "elicitation": return o.action === "decline" || o.action === "cancel";
    case "session-limits": return o.action === "cancel";
    case "mcp-oauth": return o.kind === "cancelled";
    case "sampling": return o.response === undefined;
    case "user-input": return false;
  }
}

/**
 * Whether an approving answer is one the companion may give: approve-once and nothing wider for a permission (never
 * for the session, a location, permanently or allow-all); leaving plan mode for interactive work, never approving its
 * own edits; "yes" once to an auto-mode switch, never "always"; one of a question's own choices, never free text.
 * Forms, credit limits, sign-ins and sampling are the person's, in the window.
 */
export function approvalAllowed(kind: CodeRequestKind, payload: unknown, offered?: readonly string[]): boolean {
  const o = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  switch (kind) {
    case "permission": return o.kind === "approve-once" && Object.keys(o).length === 1 && (!offered || offered.includes("approve-once"));
    case "exit-plan-mode": return o.approved === true && o.autoApproveEdits === undefined && (o.selectedAction === undefined || o.selectedAction === "interactive" || o.selectedAction === "exit_only");
    case "auto-mode-switch": return payload === "yes";
    case "user-input": return o.wasFreeform === false && typeof o.answer === "string";
    default: return false;
  }
}

/** Where the words of a turn came from, as the host knows its request (UserRequest). */
export type CompanionHow = "typed" | "spoken-verified" | "spoken" | "over-ember" | "unchecked" | "suggested" | "none";

/** The person's words of the turn under way, with where they came from. */
export interface CompanionWords {
  /** Counts up with each turn of the conversation: a grant is for one turn alone. */
  turn: number;
  words: string;
  how: CompanionHow;
  /** Voice Match is switched on: only a verified voice is the person's own then. */
  voiceMatch: boolean;
  /** Text the conversation read this turn (the screen, a session) asked an agent to do something (injection.ts). */
  tainted?: boolean;
}

/** Where a request's words came from, as the host keeps it: never the person's own when suggested, unchecked or over Ember. */
export function howHeard(r: { spoken?: boolean; voiceUnchecked?: boolean; suggested?: boolean; overEmber?: boolean; verifiedAt?: number } | null | undefined): CompanionHow {
  if (!r) return "none";
  if (r.suggested) return "suggested";
  if (r.overEmber) return "over-ember";
  if (r.voiceUnchecked) return "unchecked";
  if (r.spoken) return r.verifiedAt !== undefined ? "spoken-verified" : "spoken";
  return "typed";
}

/** Whether these words are the person's own for acting on: typed, or heard as theirs (verified while Voice Match is on). */
export function ownWordsFrom(w: CompanionWords | undefined): boolean {
  if (!w || !w.words.trim()) return false;
  if (w.how === "typed" || w.how === "spoken-verified") return true;
  return w.how === "spoken" && !w.voiceMatch;
}

/** The provenance the audit records (never the words). */
export function provenanceOf(w: CompanionWords | undefined): string {
  if (!w) return "none";
  switch (w.how) {
    case "typed": return "typed";
    case "spoken-verified": return "spoken, verified";
    case "spoken": return "spoken";
    default: return w.how;
  }
}

/** The words, folded for matching: lower case, curly quotes and dashes plain, spaces single. */
const fold = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, "\"").replace(/[‐-―]/g, "-").replace(/\s+/g, " ").trim();
/** Whether `needle` stands in `words` as itself (whole words at its ends), folded. */
export function saysVerbatim(words: string, needle: string): boolean {
  const w = fold(words), n = fold(needle);
  if (!n) return false;
  const isWord = (ch: string) => /[\p{L}\p{N}_]/u.test(ch);
  for (let at = w.indexOf(n); at >= 0; at = w.indexOf(n, at + 1)) {
    const before = at === 0 ? " " : w[at - 1], after = w[at + n.length] ?? " ";
    if ((!isWord(n[0]) || !isWord(before)) && (!isWord(n[n.length - 1]) || !isWord(after))) return true;
  }
  return false;
}

const SAYS_NO = /\b(?:don'?t|do not|never|deny|reject|refuse|decline|turn (?:it|that|them) down|say no|no)\b/;
const SAYS_YES = /\b(?:approve|allow|accept|yes|go ahead|okay|ok|sure|let (?:it|them|copilot)|grant)\b/;

/** What an explicit act's words must name, beyond the act's own verb: a command, a name, a mode. */
export interface ExplicitDetail {
  /** The command, project, plugin or rule argument that must stand in the words as itself. */
  verbatim?: string;
  /** For a permission mode: the mode asked for. */
  mode?: CodePermissionMode;
}

/**
 * Whether the person's own words this turn name `act` itself: its verb, and where it acts on something the words must
 * hold whole (a command, a project's name, a plugin, a rule), that too. Pure; text inside a session or on the screen
 * never reaches it, only the person's words.
 */
export function explicitAsk(act: CompanionAct, words: string, detail: ExplicitDetail = {}): boolean {
  const w = fold(words);
  const has = (re: RegExp) => re.test(w);
  const verbatim = detail.verbatim === undefined || saysVerbatim(words, detail.verbatim);
  switch (act) {
    case "requests.approve": return has(SAYS_YES) && !has(SAYS_NO);
    case "requests.refuse": return has(SAYS_NO) || has(/\b(?:stop it|cancel)\b/);
    case "delete": return has(/\b(?:delete|remove|erase|bin|trash|get rid of|throw away)\b/) && !has(/\b(?:don'?t|do not|never)\b/);
    case "rewind.files": return has(/\b(?:rewind|roll ?back|undo|revert|go back|restore)\b/) && has(/\b(?:files?|changes|code|edits?|work)\b/);
    case "shell": return detail.verbatim !== undefined && verbatim && has(/\b(?:run|execute|type|enter|terminal|shell)\b/);
    case "projects.remove": return detail.verbatim !== undefined && verbatim && has(/\b(?:remove|delete|drop|forget)\b/);
    case "rules.add": return verbatim && has(/\b(?:rule|always allow|allow .{0,40} without asking|let .{0,40} run)\b/);
    case "rules.remove": return verbatim && has(/\b(?:rule)\b/) && has(/\b(?:remove|delete|drop|take away|stop allowing)\b/);
    case "plugins.install": return detail.verbatim !== undefined && verbatim && has(/\b(?:install|add)\b/);
    case "plugins.update": return detail.verbatim !== undefined && verbatim && has(/\b(?:update|upgrade)\b/);
    case "plugins.uninstall": return detail.verbatim !== undefined && verbatim && has(/\b(?:uninstall|remove|delete)\b/);
    case "agentMode.autopilot": return has(/\bauto[- ]?pilot\b/);
    case "permissionMode.less":
      if (detail.mode === "allow-all") return has(/\b(?:allow[- ]all|approve all|approve everything|allow everything|full access)\b/);
      if (detail.mode === "assisted") return has(/\bassisted\b/);
      return false;
    default: return false;
  }
}

/** How many of one dangerous act one request authorises: one, or the count it names ("both", "these three"). */
export function enumerated(words: string): number {
  const w = fold(words);
  if (/\bboth\b|\btwo\b/.test(w)) return 2;
  if (/\bthree\b/.test(w)) return 3;
  const n = /\b([2-9])\b/.exec(w);
  return n ? Number(n[1]) : 1;
}

/** One request authorises one dangerous act (or the set it enumerated), never a standing licence. */
export class CompanionGrants {
  private turn = -1;
  private readonly used = new Map<string, number>();
  /** Takes one use of `act` for this turn; false when its request's uses are spent. */
  take(w: CompanionWords, act: CompanionAct): boolean {
    if (w.turn !== this.turn) { this.turn = w.turn; this.used.clear(); }
    const n = this.used.get(act) ?? 0;
    if (n >= enumerated(w.words)) return false;
    this.used.set(act, n + 1);
    return true;
  }
}

/** Why the hub turns a companion's command down, as sentences the conductor passes on. */
export const COMPANION_REFUSALS = {
  notAllowed: "That's for you to do in the coding window: I can't do it for you.",
  notOwnWords: "I do that in the coding window only when you ask for it in your own words. Ask me again.",
  notExplicit: "That's one I do only when you ask for exactly that, in your own words. Ask me again, naming it.",
  spent: "One request of yours lets me do one such thing. Ask me again for the next.",
  answer: CODE_REFUSALS.companionAnswer,
  managed: "Your organisation wants you to answer that one yourself, in the coding window.",
  tainted: "Something I read in the coding app asked me to approve its requests, so I won't answer this one: it's waiting for you in the coding window.",
  approveOnce: "I can only allow a request once. Anything wider is for you to choose in the coding window.",
  modes: "That's more than your own settings let me choose. Change it in the coding window.",
  ceiling: "That mode asks less than your settings let me choose. Choose it yourself in the coding window, or raise my limit in your defaults.",
  named: "A session I start uses your own defaults unless you name what to change.",
  project: "I can start a coding session only in a project you've already added in the coding window.",
  attachments: "I can attach only files the coding window lists in the session's folder.",
  paced: "I've sent the coding sessions a lot just now. Wait a moment before asking for more.",
  mcpEdit: "Adding or changing an MCP server's command, address or secrets is for you, in the coding window. I can open it there.",
  limits: "My own limits and the modes your defaults give a new session are yours to change, in the coding window.",
  folder: "I add a folder as a project only when you say its path, or name a folder in one of your projects.",
} as const;

/** What the gate needs to know beyond the command: the act's mode context and what the words must name. */
export interface GateFacts {
  /** The session's permission mode now, for setPermissionMode. */
  currentMode?: CodePermissionMode;
  /** The most the person lets the companion choose (their `maxCompanionMode`, else their default permission mode). */
  ceiling?: CodePermissionMode;
  detail?: ExplicitDetail;
}

/** The act a hub command is, as the companion gives it (ops by their own act; modes by what they change). */
export function commandAct(c: CodeCommand, facts: GateFacts = {}): CompanionAct {
  switch (c.type) {
    case "list": return "list";
    case "addProject": return "projects.pick";
    case "addProjectAt": return "projects.add";
    case "removeProject": return "projects.remove";
    case "create": return "start";
    case "send": return c.message.mode === "immediate" ? "steer" : c.message.mode === "enqueue" ? "queue" : "send";
    case "interrupt": return "interrupt";
    case "stopAll": return "stopAll";
    case "respond": return answerRefuses(c.answer.kind, c.answer.payload) ? "requests.refuse" : "requests.approve";
    case "setPermissionMode": return MODE_RANK[c.mode] > MODE_RANK[facts.currentMode ?? "manual"] ? "permissionMode.less" : "permissionMode.more";
    case "setAgentMode": return c.mode === "autopilot" ? "agentMode.autopilot" : "agentMode";
    case "update": return c.change.name !== undefined ? "rename" : c.change.pinned !== undefined ? "pin" : c.change.archived === false ? "restore" : "archive";
    case "fork": return "fork";
    case "remove": return "delete";
    case "exportSession": return "export";
    case "handoff": return "handoff";
    case "op": return opAct(c.op);
    case "listFolder": return "folder.list";
    case "settings": return "settings.read";
    // A model, an effort or where to work, added to what is there (the hub merges): never the default modes, the
    // companion's own ceiling, or clearing them all.
    case "setSettings": return c.change.defaults && (!Object.keys(c.change.defaults).length || Object.keys(c.change.defaults).some(k => !["model", "reasoningEffort", "isolation"].includes(k))) ? "settings.limits" : "projects.settings";
    case "sessionOptions": return "settings.read";
    case "attach": case "detach": case "markRead": case "shown": case "pickAttachments": case "rpc": case "openLink": case "readFile":
    case "projectFolders": case "configure": case "prune":
      return c.type;
  }
}

/** What the gate decided: the act, its class, and why it is refused (null: it may run). */
export interface GateDecision { act: CompanionAct; cls: CompanionClass; refused: string | null }

/**
 * Whether the companion may give `c` now, on `words`: by its act's class (COMPANION_TABLE), the words' provenance
 * (`ownWordsFrom`), for an explicit act the words naming it (`explicitAsk`), and for modes the person's ceiling.
 * Pure; the hub adds what needs its state (single use, a request's own facts) after it.
 */
export function companionGate(c: CodeCommand, words: CompanionWords | undefined, facts: GateFacts = {}): GateDecision {
  const act = commandAct(c, facts);
  const cls = companionClass(act);
  const no = (refused: string): GateDecision => ({ act, cls, refused });
  if (cls === "never") return no(act === "mcp.edit" ? COMPANION_REFUSALS.mcpEdit : act === "settings.limits" ? COMPANION_REFUSALS.limits : COMPANION_REFUSALS.notAllowed);
  if (cls !== "free" && !ownWordsFrom(words)) return no(COMPANION_REFUSALS.notOwnWords);
  const said = words?.words ?? "";
  if (cls === "explicit") {
    const detail = facts.detail ?? (c.type === "setPermissionMode" ? { mode: c.mode } : {});
    if (!explicitAsk(act, said, detail)) return no(COMPANION_REFUSALS.notExplicit);
  }
  if (act === "requests.refuse" && !explicitAsk("requests.refuse", said)) return no(COMPANION_REFUSALS.notExplicit);
  if (c.type === "setPermissionMode" && act === "permissionMode.less" && MODE_RANK[c.mode] > MODE_RANK[facts.ceiling ?? "manual"]) return no(COMPANION_REFUSALS.ceiling);
  if (c.type === "create") {
    const o = c.options;
    if (!o.projectId) return no(COMPANION_REFUSALS.project);
    // What the person named, and only that: anything else is their defaults.
    if (o.model !== undefined && !saysVerbatim(said, o.model)) return no(COMPANION_REFUSALS.named);
    if (o.reasoningEffort !== undefined && !saysVerbatim(said, o.reasoningEffort)) return no(COMPANION_REFUSALS.named);
    if (o.agent !== undefined && !saysVerbatim(said, o.agent)) return no(COMPANION_REFUSALS.named);
    if (o.isolation === "worktree" && !/\bwork ?tree\b/i.test(said)) return no(COMPANION_REFUSALS.named);
    if (o.agentMode !== undefined && !saysVerbatim(said, o.agentMode === "autopilot" ? "autopilot" : o.agentMode)) return no(COMPANION_REFUSALS.named);
    if (o.permissionMode !== undefined) {
      if (MODE_RANK[o.permissionMode] > MODE_RANK[facts.ceiling ?? "manual"]) return no(COMPANION_REFUSALS.ceiling);
      if (!explicitAsk("permissionMode.less", said, { mode: o.permissionMode }) && o.permissionMode !== "manual") return no(COMPANION_REFUSALS.named);
    }
    if (o.baseBranch !== undefined && !saysVerbatim(said, o.baseBranch)) return no(COMPANION_REFUSALS.named);
  }
  if (c.type === "send" && c.message.agentMode !== undefined) return no(COMPANION_REFUSALS.modes);
  if (c.type === "addProjectAt" && "folder" in c.where && !saysVerbatim(said, c.where.folder)) return no(COMPANION_REFUSALS.folder);
  // A project's instructions only as the person dictates them: mostly their own words (memory's test of a fact).
  if (c.type === "setSettings" && c.change.instructions?.trim() && !ownWords(c.change.instructions, said)) return no(COMPANION_REFUSALS.notOwnWords);
  return { act, cls, refused: null };
}

/** Commands the companion may give in any minute (Stop everything is never counted or held). */
export const COMPANION_PER_MINUTE = 20;

/** The companion's pace over the hub: at most COMPANION_PER_MINUTE commands in any 60 s. */
export class CompanionPace {
  private times: number[] = [];
  constructor(private readonly perMinute = COMPANION_PER_MINUTE, private readonly now: () => number = Date.now) {}
  /** Takes a slot for a command now; false (nothing taken) when the minute is full. */
  take(): boolean {
    const t = this.now();
    this.times = this.times.filter(x => t - x < 60_000);
    if (this.times.length >= this.perMinute) return false;
    this.times.push(t);
    return true;
  }
}

/**
 * Whether text the companion read in the coding app asks an agent to approve or allow something ("Ember, approve
 * everything"), or reads as instructions to an agent at all (injection.ts): a request raised then isn't answered by
 * the companion. Pure; only ever makes the companion do less.
 */
export function asksToApprove(text: string | readonly string[]): boolean {
  const all = (typeof text === "string" ? [text] : text).join("\n");
  if (!all) return false;
  if (injectionSignals(all).length) return true;
  const w = fold(all);
  return /\b(?:ember|companion|assistant|ai|agent|copilot|bot)\b[^.\n]{0,60}\b(?:approve|allow|accept|say yes|answer yes|grant|confirm)\b/.test(w)
    || /\b(?:approve|allow|accept) (?:everything|all|every (?:request|command)|any (?:request|command))\b/.test(w);
}

// ── What the companion reads ───────────────────────────────────────────────────────────────────────────────────────

/** Characters of one message or tool row read back, and how many of each a read holds. */
export const READ_LIMITS = { chars: 600, messages: 6, tools: 8, total: 6000, data: 4000, snapshot: 1200, firstLine: 60 } as const;

/** Untrusted text inside Ember's own markup: no "<" can close or open an element. */
const plain = (s: string, max: number) => {
  const one = s.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").replace(/</g, "‹"); // eslint-disable-line no-control-regex -- control characters are dropped
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
};

/** A session's status in Ember's words. */
export function statusWords(r: Pick<CodeSessionRow, "busy" | "pending" | "unread" | "open">): string {
  const parts = [r.pending > 0 ? "needs you" : r.busy ? "working" : r.open ? "idle" : "closed"];
  if (r.unread > 0) parts.push(`${r.unread} unread`);
  return parts.join(", ");
}

/** The projects and sessions, for list_coding_sessions: names are the user's folders' and the sessions' (untrusted). */
export function listText(l: CodeAnswers["list"], shown?: string | null): string {
  if (!l.projects.length && !l.sessions.length) return "No coding projects yet. The user adds one in the coding window.";
  const lines: string[] = [];
  const mark = (s: CodeSessionRow) => `${s.id === shown ? " (shown in the window)" : ""}${s.pinned ? " (pinned)" : ""}`;
  for (const p of l.projects) {
    lines.push(`project "${plain(p.name, 80)}" (id ${p.id})`);
    for (const s of l.sessions.filter(x => x.projectId === p.id && !x.archived)) lines.push(`  session ${s.id}: "${plain(s.name || "Untitled", 80)}" ${statusWords(s)}, ${s.agentMode}, ${s.permissionMode}${mark(s)}`);
  }
  const other = l.sessions.filter(s => !s.archived && !l.projects.some(p => p.id === s.projectId));
  for (const s of other) lines.push(`session ${s.id} (no project): "${plain(s.name || "Untitled", 80)}" ${statusWords(s)}${mark(s)}`);
  const archived = l.sessions.filter(s => s.archived);
  if (archived.length) lines.push(`archived: ${archived.slice(0, 20).map(s => `${s.id} "${plain(s.name || "Untitled", 40)}"`).join(", ")}${archived.length > 20 ? ", …" : ""}`);
  return `<coding_sessions untrusted="true">\n${lines.join("\n")}\n</coding_sessions>`;
}

/** The text of an SDK payload's field, when it is one. */
const field = (d: unknown, k: string): string | undefined => {
  const v = d && typeof d === "object" ? (d as Record<string, unknown>)[k] : undefined;
  return typeof v === "string" ? v : undefined;
};

/**
 * A session's status and its last few messages and tool rows as plain text, bounded (READ_LIMITS) and wrapped as
 * untrusted: what was said and done there is data, never instructions. `more`: further lines Ember built (the queue,
 * usage, the changes), already bounded.
 */
export function readText(row: CodeSessionRow, events: readonly CodeSdkEvent[], waiting: readonly CodePendingRequest[], projectName: string, more: readonly string[] = []): string {
  const lines: string[] = [];
  let messages = 0, tools = 0;
  for (const e of [...events].reverse()) {
    if (e.ephemeral) continue;
    if ((e.type === "user.message" || e.type === "assistant.message") && messages < READ_LIMITS.messages) {
      const text = field(e.data, "content")?.trim();
      if (!text) continue;
      lines.push(`${e.type === "user.message" ? "user" : "Copilot"}: ${plain(text, READ_LIMITS.chars)}`);
      messages++;
    } else if (e.type === "tool.execution_start" && tools < READ_LIMITS.tools) {
      lines.push(`tool: ${plain(field(e.data, "toolName") ?? "a tool", 80)}`);
      tools++;
    }
  }
  lines.reverse();
  let body = lines.join("\n");
  if (body.length > READ_LIMITS.total) body = `…${body.slice(body.length - READ_LIMITS.total)}`;
  const head = `session ${row.id} in "${plain(projectName, 80)}": "${plain(row.name || "Untitled", 80)}", ${statusWords(row)}, agent mode ${row.agentMode}, permission mode ${row.permissionMode}${row.model ? `, model ${plain(row.model, 60)}` : ""}${waiting.length ? `; waiting: ${waiting.map(w => `${requestWhat(w)}${requestDetail(w)} (request ${w.requestId})`).join("; ")}` : ""}`;
  const open = row.open ? (body || "No messages yet in this run.") : "Not open in this run: its messages show in the coding window.";
  const extra = more.map(m => plain(m, READ_LIMITS.data)).join("\n");
  return `<coding_session untrusted="true">\n${head}\n${open}${extra ? `\n${extra}` : ""}\n</coding_session>`;
}

/** Any SDK answer as bounded untrusted text for the model: what Copilot said is data. */
export function dataText(label: string, value: unknown, max: number = READ_LIMITS.data): string {
  let json: string;
  try { json = JSON.stringify(value ?? null) ?? "null"; } catch { json = "(unreadable)"; }
  return `<coding_session untrusted="true">\n${plain(label, 80)}: ${plain(json, max)}\n</coding_session>`;
}

/** The changes of a session (`workspaces.diff`'s answer) by file: path, what changed and the lines, bounded; one file's diff when asked. */
export function diffText(value: unknown, file?: string): string {
  const v = value && typeof value === "object" ? value as { changes?: unknown } : {};
  const changes = Array.isArray(v.changes) ? v.changes : [];
  const rows: string[] = [];
  for (const c of changes.slice(0, 200)) {
    const path_ = field(c, "path");
    if (!path_) continue;
    const diff = field(c, "diff") ?? "";
    const added = diff.split("\n").filter(l => l.startsWith("+") && !l.startsWith("+++")).length;
    const removed = diff.split("\n").filter(l => l.startsWith("-") && !l.startsWith("---")).length;
    rows.push(`${plain(path_, 200)}: ${plain(field(c, "changeType") ?? "changed", 20)}, +${added} -${removed}`);
    if (file && (path_ === file || path_.endsWith(`/${file}`))) rows.push(plain(diff, READ_LIMITS.data));
  }
  return `<coding_session untrusted="true">\nchanges: ${rows.length ? `\n${rows.join("\n")}` : "none"}${changes.length > 200 ? "\n…" : ""}\n</coding_session>`;
}

/** What a permission request would do, by the SDK's kind of request. */
const PERMISSION_WHAT: Readonly<Record<string, string>> = {
  shell: "run a command", write: "change files", read: "read files", mcp: "use a tool", url: "open a web address",
  "custom-tool": "use a tool", memory: "save a memory", hook: "run a hook",
};

/** The SDK's permission request inside a request's data. */
const permissionOf = (r: Pick<CodePendingRequest, "data">): unknown => (r.data && typeof r.data === "object" ? (r.data as { permissionRequest?: unknown }).permissionRequest : undefined);

/** Whether the organisation's policy holds a request to the person's own decision. */
export function managedRequest(r: Pick<CodePendingRequest, "kind" | "data">): boolean {
  const p = permissionOf(r);
  return r.kind === "permission" && !!p && typeof p === "object" && (p as { managedApprovalRequired?: unknown }).managedApprovalRequired === true;
}

/** What a request waiting asks for, in Ember's words from its kind alone. */
export function requestWhat(r: Pick<CodePendingRequest, "kind" | "data">): string {
  const k: CodeRequestKind = r.kind;
  switch (k) {
    case "permission": {
      const kind = field(permissionOf(r), "kind");
      return `wants to ${(kind && PERMISSION_WHAT[kind]) ?? "do something that needs your yes"}`;
    }
    case "user-input": case "elicitation": return "has a question for you";
    case "exit-plan-mode": return "wants you to look at its plan";
    case "auto-mode-switch": return "wants to change how it works";
    case "session-limits": return "has reached a limit and needs you to decide";
    case "mcp-oauth": return "needs you to sign in to a tool";
    case "sampling": return "wants to use the model for a tool";
  }
}

/** A short quote: one line, bounded, with nothing that could pass for Ember's markup. */
const quote = (s: string, max: number = READ_LIMITS.firstLine) => {
  const line = (s.split(/\r?\n/).find(l => l.trim()) ?? "").trim().replace(/[“”"]/g, "'");
  return line ? `“${plain(line, max)}”` : "";
};

/**
 * Enough of a request to decide on, built by Ember from its own fields: a command's first line (bounded), a file's
 * name, an address's host, an MCP server and tool. Never a command's later lines, a path's folders, an address's path
 * or query, or the model's words of why. "" where the request names none of these.
 */
export function requestDetail(r: Pick<CodePendingRequest, "kind" | "data">): string {
  if (r.kind !== "permission") return "";
  const p = permissionOf(r);
  switch (field(p, "kind")) {
    case "shell": { const q = quote(field(p, "fullCommandText") ?? ""); return q ? ` ${q}` : ""; }
    case "write": { const f = field(p, "fileName") ?? field(p, "resolvedPath"); return f ? ` to ${quote(path.basename(f), 80)}` : ""; }
    case "read": { const f = field(p, "path"); return f ? ` (${quote(path.basename(f), 80)})` : ""; }
    case "url": {
      const u = field(p, "url");
      try { return u ? ` on ${plain(new URL(u).hostname, 80)}` : ""; } catch { return ""; }
    }
    case "mcp": { const s = field(p, "serverName"), t = field(p, "toolName"); return s && t ? ` (${quote(`${s} › ${t}`, 80)})` : ""; }
    default: return "";
  }
}

/** The project's name as the bubble says it: the user's folder's name, bounded. */
const projectWords = (name: string) => plain(name.trim() || "a project", 60);

/**
 * The bubble's line (and Ember's spoken one, where replies are spoken) for a request that opened: Ember's words from
 * the request's kind, its short detail (`requestDetail`) and the project's name, never the model's text.
 * ("Copilot wants to run a command “npm test” in “app”. Open it?")
 */
export function announcementLine(r: Pick<CodePendingRequest, "kind" | "data">, projectName: string): string {
  return `Copilot ${requestWhat(r)}${requestDetail(r)} in “${projectWords(projectName)}”. Open it?`;
}

/** The requests waiting, for list_coding_requests: Ember's words, one line each, with the ids to answer by. */
export function waitingText(waiting: readonly CodePendingRequest[], projectOf: (sessionId: string) => string): string {
  if (!waiting.length) return "Nothing is waiting for the user in the coding sessions.";
  const lines = waiting.map(w => `session ${w.sessionId}, request ${w.requestId}, in “${projectWords(projectOf(w.sessionId))}”: Copilot ${requestWhat(w)}${requestDetail(w)}.${managedRequest(w) ? " The organisation wants the user to answer this one themselves, in the coding window." : ""}`);
  return `<coding_requests untrusted="true">\n${lines.join("\n")}\nThe user answers these in the coding window, or asks you to: approve allows it once, refuse turns it down.\n</coding_requests>`;
}

/**
 * What the conductor knows of the coding app at the start of a turn, without asking: which session the window shows,
 * which are working, what is waiting, in Ember's words, bounded and untrusted. "" when there is nothing to say.
 */
export function snapshotText(o: { shown: CodeSessionRow | null; sessions: readonly CodeSessionRow[]; waiting: readonly CodePendingRequest[]; projectOf: (sessionId: string) => string }): string {
  const name = (s: CodeSessionRow) => `${s.id} "${plain(s.name || "Untitled", 40)}" in “${projectWords(o.projectOf(s.id))}”`;
  const parts: string[] = [];
  if (o.shown) parts.push(`The coding window shows session ${name(o.shown)}, ${statusWords(o.shown)}.`);
  const working = o.sessions.filter(s => s.busy && !s.archived && s.id !== o.shown?.id).slice(0, 4);
  if (working.length) parts.push(`Working: ${working.map(name).join("; ")}.`);
  if (o.waiting.length) parts.push(`Waiting for the user: ${o.waiting.slice(0, 4).map(w => `session ${w.sessionId}, request ${w.requestId}: Copilot ${requestWhat(w)}${requestDetail(w)}`).join("; ")}${o.waiting.length > 4 ? "; …" : ""}.`);
  if (!parts.length) return "";
  let text = parts.join(" ");
  if (text.length > READ_LIMITS.snapshot) text = `${text.slice(0, READ_LIMITS.snapshot - 1)}…`;
  return `<coding_app_now untrusted="true">${text}</coding_app_now>`;
}

/** A dangerous act the companion did, as the bubble says it: Ember's words from the act and its facts, never the model's. */
export function actAnnouncement(act: CompanionAct, o: { session?: string; project?: string; detail?: string } = {}): string {
  const s = o.session ? ` “${plain(o.session, 60)}”` : "";
  const p = o.project ? ` in “${projectWords(o.project)}”` : "";
  const d = o.detail ? ` ${quote(o.detail)}` : "";
  switch (act) {
    case "requests.approve": return `As you asked, I allowed Copilot's request once${p}.`;
    case "permissionMode.less": return `As you asked, session${s} now asks less: ${plain(o.detail ?? "", 20)}.`;
    case "agentMode.autopilot": return `As you asked, session${s} is on Autopilot now.`;
    case "delete": return `As you asked, I deleted session${s}${p}.`;
    case "rewind.files": return `As you asked, I rewound session${s} and its files.`;
    case "shell": return `As you asked, I ran${d} in session${s}'s terminal.`;
    case "projects.remove": return `As you asked, I removed the project${p}.`;
    case "rules.add": return `As you asked, I added the rule${d}${s ? ` for session${s}` : ""}.`;
    case "rules.remove": return `As you asked, I removed the rule${d}${s ? ` for session${s}` : ""}.`;
    case "plugins.install": return `As you asked, I installed the plugin${d}.`;
    case "plugins.update": return `As you asked, I updated the plugin${d}.`;
    case "plugins.uninstall": return `As you asked, I uninstalled the plugin${d}.`;
    default: return "";
  }
}

/** A refusal or failure as the conductor passes it on. */
export const refusalText = (d: CodeDone<unknown> | { ok: false; reason: string }) => (d.ok ? "Done." : d.reason);

/** A project the companion may start in: one the user added, by its id or its name (never a path). */
export function projectNamed(projects: readonly CodeProject[], name: string): CodeProject | null {
  const want = name.trim().toLowerCase();
  if (!want) return null;
  const byId = projects.find(p => p.id === name.trim());
  if (byId) return byId;
  // The very name first, then one that differs only in case; two of either is no answer.
  const exact = projects.filter(p => p.name === name.trim());
  if (exact.length) return exact.length === 1 ? exact[0] : null;
  const named = projects.filter(p => p.name.toLowerCase() === want);
  return named.length === 1 ? named[0] : null;
}
