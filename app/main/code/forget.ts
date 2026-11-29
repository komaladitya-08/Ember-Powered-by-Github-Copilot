/**
 * Forget everything, for coding sessions (main's memoryForgetAll; docs/CODING-APP.md §3): what Ember keeps of them on
 * this computer goes. Each session the coding runtime keeps is deleted through the runtime (`deleteSession`: its
 * history, plan, files and checkpoints in the coding state folder), whatever is left in the state folder's
 * `session-state` is removed, every worktree Ember made is removed, and its `ember/*` branch with it only where the
 * branch holds no commit its base lacks (a branch with work of its own stays, and is counted, so the person is told), and
 * the index of projects and sessions is emptied. Sign-out and an account change never call this: they only stop and
 * let sessions go (hub.ts `accountEnded`).
 *
 * The constraint behind it: Forget everything says what it couldn't do and can be pressed again, so nothing here throws
 * and every part is tried whatever another part did; the result names the parts that failed. It removes only what
 * Ember made: folders inside its own worktrees folder and the runtime's own state folder, never a project's folder.
 * Plain Node: the runtime, git and the file system are passed in.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { isInside } from "./guards";
import type { IndexSession, SessionIndex } from "./session-index";
import { removeWorktree, worktreesDir, type GitRunner } from "./workspaces";

/** A part of what Forget everything erases of coding sessions. */
export type CodeForgetPart = "sessions" | "state" | "worktrees" | "index";

/** What Forget everything did: the parts that failed (none: everything went), and the branches kept for their work. */
export interface CodeForgetResult {
  failed: CodeForgetPart[];
  /** `ember/*` branches that hold commits their base lacks: kept, so no work is lost. */
  keptBranches: number;
}

/** The part of the runtime's client this uses. */
export interface ForgetClient {
  listSessions(): Promise<{ sessionId: string }[]>;
  deleteSession(id: string): Promise<unknown>;
}

/** What `forgetCodeSessions` works through. */
export interface ForgetDeps {
  index: SessionIndex;
  /** The coding runtime's client; a rejection counts as the sessions part failing. */
  client(): Promise<ForgetClient>;
  git: GitRunner;
  /** Ember's coding folder (`<userData>/code`), which holds the index and the worktrees. */
  codeDir: string;
  /** The coding runtime's state folder (COPILOT_HOME), beside the data folder. */
  runtimeHome: string;
  log?: { warn(event: string, fields?: Record<string, unknown>): void };
}

/** Does `branch` hold no commit `base` lacks (git rev-list base..branch is empty)? False when git can't tell. */
async function merged(git: GitRunner, gitRoot: string, branch: string, base: string): Promise<boolean> {
  try { return (await git(["rev-list", "--count", `${base}..${branch}`, "--"], gitRoot)).trim() === "0"; }
  catch { return false; }
}

/** A branch Ember made for a session: `ember/` and a plain name (workspaces.ts worktreePlan). */
const embersBranch = (b: string | undefined): b is string => !!b && /^ember\/[A-Za-z0-9._-]{1,60}$/.test(b);

/** Erases what Ember keeps of coding sessions. Sessions must be stopped and closed first (the hub does). Never rejects. */
export async function forgetCodeSessions(d: ForgetDeps): Promise<CodeForgetResult> {
  const failed = new Set<CodeForgetPart>();
  const warn = (event: string, err: unknown) => d.log?.warn(event, { err: err instanceof Error ? err.name : "unknown" });
  const records: [string, IndexSession][] = d.index.sessionIds().map(id => [id, d.index.session(id)!]);

  // The runtime's sessions: each one it keeps, whether the index knew it or not.
  try {
    const client = await d.client();
    const kept = await client.listSessions();
    for (const { sessionId } of kept) {
      try { await client.deleteSession(sessionId); } catch (err) { failed.add("sessions"); warn("code.forget_session_failed", err); }
    }
  } catch (err) { failed.add("sessions"); warn("code.forget_sessions_failed", err); }

  // Whatever the runtime left of a session in its state folder (a session it no longer lists).
  const states = path.join(d.runtimeHome, "session-state");
  try {
    for (const name of await fs.readdir(states)) {
      const p = path.join(states, name);
      if (!isInside(p, states)) continue;
      try { await fs.rm(p, { recursive: true, force: true }); } catch (err) { failed.add("state"); warn("code.forget_state_failed", err); }
    }
  } catch (err) { if ((err as NodeJS.ErrnoException).code !== "ENOENT") { failed.add("state"); warn("code.forget_state_failed", err); } }

  // The worktrees Ember made, and a branch with them only where it holds nothing its base lacks.
  let keptBranches = 0;
  for (const [, r] of records) {
    if (!r.worktree) continue;
    try { await removeWorktree({ codeDir: d.codeDir, folder: r.worktree, ...(r.gitRoot ? { gitRoot: r.gitRoot } : {}), git: d.git }); }
    catch (err) { failed.add("worktrees"); warn("code.forget_worktree_failed", err); continue; }
    if (!r.gitRoot || !embersBranch(r.branch)) continue;
    if (r.baseBranch && await merged(d.git, r.gitRoot, r.branch, r.baseBranch)) {
      try { await d.git(["branch", "-D", "--", r.branch], r.gitRoot); } catch (err) { keptBranches++; warn("code.forget_branch_failed", err); }
    } else keptBranches++;
  }
  // A worktree folder the index no longer names (a session that didn't finish starting): only Ember's own folder.
  const trees = worktreesDir(d.codeDir);
  try {
    for (const name of await fs.readdir(trees)) {
      try { await removeWorktree({ codeDir: d.codeDir, folder: path.join(trees, name), git: d.git }); } catch (err) { failed.add("worktrees"); warn("code.forget_worktree_failed", err); }
    }
  } catch (err) { if ((err as NodeJS.ErrnoException).code !== "ENOENT") { failed.add("worktrees"); warn("code.forget_worktree_failed", err); } }

  // The index: every session, then every project, and it must then be empty on disk.
  try {
    for (const [id] of records) d.index.removeSession(id);
    for (const p of d.index.projects()) d.index.removeProject(p.id);
    await d.index.flushed();
    const file = path.join(d.codeDir, "index.json");
    const left = await fs.readFile(file, "utf8").then(t => JSON.parse(t) as { projects?: unknown[]; sessions?: Record<string, unknown> }, (err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return { projects: [], sessions: {} };
      throw err;
    });
    if ((left.projects?.length ?? 0) > 0 || Object.keys(left.sessions ?? {}).length > 0) throw new Error("index not empty");
  } catch (err) { failed.add("index"); warn("code.forget_index_failed", err); }

  return { failed: (["sessions", "state", "worktrees", "index"] as const).filter(p => failed.has(p)), keptBranches };
}

/** What each part is called when it couldn't be erased. */
const PART_WORDS: Readonly<Record<CodeForgetPart, string>> = {
  sessions: "saved coding sessions", state: "coding sessions' files", worktrees: "coding worktrees", index: "list of coding projects and sessions",
};

/**
 * The sentence Forget everything shows when a part couldn't be erased: it starts as Home's other Forget failures do
 * ("Ember couldn't finish deleting …", copy.ts memoryDeleteFailedText) and ends with the retry. Null when nothing failed.
 */
export function codeForgetFailedText(failed: readonly CodeForgetPart[]): string | null {
  if (!failed.length) return null;
  const names = failed.map(p => PART_WORDS[p]);
  const list = names.length < 2 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `Ember couldn't finish deleting its ${list} on this computer. Try Forget again.`;
}

/** What Home says after Forget everything kept branches with work of their own, or null when it kept none. */
export function keptBranchesText(n: number): string | null {
  if (n <= 0) return null;
  return n === 1
    ? "Everything else is forgotten. Ember kept 1 coding branch in its repository, because it has commits of its own. Delete it with git if you don't need it."
    : `Everything else is forgotten. Ember kept ${n} coding branches in their repositories, because they have commits of their own. Delete them with git if you don't need them.`;
}
