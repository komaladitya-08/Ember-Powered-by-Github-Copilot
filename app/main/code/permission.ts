/**
 * The one piece of host logic the Copilot SDK leaves to the host in a coding session's permission request: which of
 * the SDK's own decisions it may be answered with, and the exact runtime result a person's choice becomes. Nothing here
 * decides for anyone (owner decision: "GitHub Copilot SDK first"): a request waits for the person, except where the SDK
 * itself decided and where the SDK's assisted-approval judge recommends approving it, which is approved once and
 * marked as the judge's. Ember's classifier, PolicyEngine and Confirmer are not in this path. Pure: no SDK calls, no
 * I/O. Moved here from the retired native chat (app/main/agent/chat-permission.ts, 28 November 2026).
 */

import type { CopilotSession, PermissionDecisionContext, PermissionRequest, PermissionRequestedData } from "@github/copilot-sdk";

/** The SDK's permission modes (`session.rpc.permissions.setMode`). */
export const CHAT_PERMISSION_MODES = ["manual", "assisted", "allow-all"] as const;
export type ChatPermissionMode = (typeof CHAT_PERMISSION_MODES)[number];

/** The SDK's decisions a person may choose for a permission request, as the runtime names them. */
export const CHAT_DECISIONS = [
  "approve-once", "approve-for-session", "approve-read-only-for-session", "approve-for-location", "approve-permanently", "reject",
] as const;
export type ChatDecisionKind = (typeof CHAT_DECISIONS)[number];

/** A person's answer to a permission request: one of the request's choices, and for a rejection what the model is told. */
export interface ChatDecision {
  kind: ChatDecisionKind;
  /** With "reject" only: the person's words to the model (at most CHAT_LIMITS.feedback characters). */
  feedback?: string;
}

/** The SDK's assisted-approval judge's note on a request (only in assisted mode). */
export interface ChatAssisted {
  recommendation: "approve" | "requireApproval" | "excluded" | "error";
  reason?: string;
  model?: string;
}

/** The most main takes from a window of each kind of text. */
export const CHAT_LIMITS = {
  /** A rejection's words to the model. */
  feedback: 2_000,
  /** An answer to the model's question. */
  answer: 10_000,
  /** Any other text. */
  text: 20_000,
} as const;

/** A decision as the runtime takes it (`session.rpc.permissions.handlePendingPermissionRequest`'s `result`). */
export type PermissionDecision = Parameters<CopilotSession["rpc"]["permissions"]["handlePendingPermissionRequest"]>[0]["result"];

/** What a mapping needs beyond the request: whether the organisation lets people approve for longer than once. */
export interface ChatPermissionContext {
  /** false: only approve-once and reject (the admin's `allowGrants: false` or `confirmEveryAction`). */
  standing: boolean;
}

/** Text cut to `max` characters. */
function capped(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max);
}

/** The folder a path is in, by either separator (OS-neutral: the runtime's own paths). */
function folderOf(p: string): string | null {
  const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  if (i < 0) return null;
  return i === 0 ? p.slice(0, 1) : p.slice(0, i);
}

/** A URL's host, or null when it has none. */
function hostOf(url: string): string | null {
  try { return new URL(url).hostname || null; } catch { return null; }
}

/** Does managed policy (the organisation's) require an explicit decision for this request? */
export function managedApproval(request: PermissionRequest): boolean {
  return (request as { managedApprovalRequired?: unknown }).managedApprovalRequired === true;
}

/**
 * The SDK decisions `request` may be answered with: always approve-once and reject; then, unless managed policy
 * requires an explicit decision or the organisation allows nothing standing, what the SDK offers for that kind (a
 * session approval only where the request says it can be offered, `canOfferSessionApproval`, for a command or a
 * write; for a read, read-only access to its folder for the session; for a URL, its domain for the session or for
 * good; for MCP, memory and a custom tool, that server's tool, memory or that tool for the session).
 */
export function permissionChoices(request: PermissionRequest, ctx: ChatPermissionContext): ChatDecisionKind[] {
  const once: ChatDecisionKind[] = ["approve-once", "reject"];
  if (!ctx.standing || managedApproval(request)) return once;
  switch (request.kind) {
    case "shell": return request.canOfferSessionApproval && request.commands?.length ? ["approve-once", "approve-for-session", "reject"] : once;
    case "write": return request.canOfferSessionApproval ? ["approve-once", "approve-for-session", "reject"] : once;
    case "read": return folderOf(request.path) ? ["approve-once", "approve-read-only-for-session", "reject"] : once;
    case "url": return hostOf(request.url) ? ["approve-once", "approve-for-session", "approve-permanently", "reject"] : once;
    case "mcp": case "memory": case "custom-tool": return ["approve-once", "approve-for-session", "reject"];
    default: return once;
  }
}

/** The assisted-approval judge's note on a request, from the event (where the SDK attaches it). */
export function assistedOf(data: Pick<PermissionRequestedData, "permissionRequest"> & { promptRequest?: unknown }): ChatAssisted | undefined {
  const fromPrompt = (data.promptRequest as { assistedApproval?: unknown } | undefined)?.assistedApproval;
  const fromRequest = (data.permissionRequest as { assistedApproval?: unknown }).assistedApproval;
  const a = (fromPrompt ?? fromRequest) as { recommendation?: unknown; reason?: unknown; model?: unknown } | undefined;
  if (!a || typeof a !== "object") return undefined;
  const rec = a.recommendation;
  if (rec !== "approve" && rec !== "requireApproval" && rec !== "excluded" && rec !== "error") return undefined;
  return { recommendation: rec, ...(typeof a.reason === "string" ? { reason: capped(a.reason, CHAT_LIMITS.text) } : {}),
    ...(typeof a.model === "string" ? { model: capped(a.model, 200) } : {}) };
}

/**
 * Does the SDK's judge say this request is acceptable? Only its "approve", and never for a request managed policy
 * holds to an explicit decision (the SDK says hosts must present their confirmation there).
 */
export function judgeApproves(data: Pick<PermissionRequestedData, "permissionRequest"> & { promptRequest?: unknown }): boolean {
  return assistedOf(data)?.recommendation === "approve" && !managedApproval(data.permissionRequest);
}

/** Thrown when a decision isn't one this request offers: nothing is sent to the runtime. */
export class NotOffered extends Error {
  constructor() { super("That choice isn't offered for this request."); }
}

/**
 * The exact runtime result a person's choice becomes, built from the request itself (never from the window): the
 * session approval's command identifiers or kind, the read's folder, the URL's domain. A choice the request doesn't
 * offer throws NotOffered. This is the one place the SDK's typed `approved` becomes the runtime's `approve-once`: the
 * runtime's built-in tools take `approve-once` (runtime 1.0.97), custom tools the SDK's documented `approved`.
 */
export function runtimeDecision(request: PermissionRequest, decision: ChatDecision, ctx: ChatPermissionContext): PermissionDecision {
  if (!permissionChoices(request, ctx).includes(decision.kind)) throw new NotOffered();
  switch (decision.kind) {
    case "approve-once": return wireApproval(request);
    case "reject": {
      const feedback = typeof decision.feedback === "string" ? decision.feedback.trim().slice(0, CHAT_LIMITS.feedback) : "";
      return feedback ? { kind: "reject", feedback } : { kind: "reject" };
    }
    case "approve-read-only-for-session": {
      const folder = request.kind === "read" ? folderOf(request.path) : null;
      if (!folder) throw new NotOffered();
      return { kind: "approve-read-only-for-session", directories: [folder] };
    }
    case "approve-permanently": {
      const domain = request.kind === "url" ? hostOf(request.url) : null;
      if (!domain) throw new NotOffered();
      return { kind: "approve-permanently", domain };
    }
    case "approve-for-session":
      switch (request.kind) {
        case "shell": return { kind: "approve-for-session", approval: { kind: "commands", commandIdentifiers: request.commands.map(c => c.identifier) } };
        case "write": return { kind: "approve-for-session", approval: { kind: "write" } };
        case "mcp": return { kind: "approve-for-session", approval: { kind: "mcp", serverName: request.serverName, toolName: request.toolName } };
        case "memory": return { kind: "approve-for-session", approval: { kind: "memory" } };
        case "custom-tool": return { kind: "approve-for-session", approval: { kind: "custom-tool", toolName: request.toolName } };
        case "url": {
          const domain = hostOf(request.url);
          if (!domain) throw new NotOffered();
          return { kind: "approve-for-session", domain };
        }
        default: throw new NotOffered();
      }
    default: throw new NotOffered();
  }
}

/** An approval for once, in the wire form the runtime takes for `request`'s kind (the shim, here only). */
export function wireApproval(request: Pick<PermissionRequest, "kind">): PermissionDecision {
  return request.kind === "custom-tool" ? { kind: "approved" } : { kind: "approve-once" };
}

/** The context Ember attaches to the judge's approval, so the runtime attributes it to assisted approval. */
export const JUDGE_CONTEXT: PermissionDecisionContext = { outcome: "auto_approved", source: "assisted_approval", surface: "sdk" };

/** The rejection sent for every pending request when Ember's Stop is pulled. */
export const STOPPED_DECISION: PermissionDecision = { kind: "reject", feedback: "The person stopped this session." };
