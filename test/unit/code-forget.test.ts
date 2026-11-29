/**
 * Forget everything for coding sessions (app/main/code/forget.ts, CodeHub.forgetAll): the runtime's sessions deleted
 * through it, what is left in the state folder removed, the worktrees Ember made removed with their branches only where
 * those hold nothing their base lacks, and the index emptied; each failure named for a retry; sign-out never erases.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CodeHub, type CodeHubDeps } from "../../app/main/code/hub";
import { codeForgetFailedText, forgetCodeSessions, keptBranchesText, type ForgetClient } from "../../app/main/code/forget";
import { SessionIndex, indexFile } from "../../app/main/code/session-index";
import { createWorktree, gitRunner } from "../../app/main/code/workspaces";
import type { AuditEntry } from "../../app/main/policy/audit";

const hasGit = (() => { try { execFileSync("git", ["--version"], { stdio: "ignore" }); return true; } catch { return false; /* no git here: the worktree cases skip */ } })();
const quiet = { info() {}, warn() {} };

let dir: string, userData: string, codeDir: string, stateHome: string, repo: string;
beforeEach(() => {
  dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ember-code-forget-")));
  userData = path.join(dir, "userdata");
  codeDir = path.join(userData, "code");
  stateHome = path.join(dir, "userdata-code");
  repo = path.join(dir, "repo");
  fs.mkdirSync(codeDir, { recursive: true });
  fs.mkdirSync(path.join(stateHome, "session-state", "left-over"), { recursive: true });
  fs.writeFileSync(path.join(stateHome, "session-state", "left-over", "plan.md"), "an old plan");
  fs.mkdirSync(repo);
});
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

/** A repository with one commit on main. */
function initRepo(): void {
  const git = (...a: string[]) => execFileSync("git", a, { cwd: repo, stdio: "ignore", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" } });
  git("init", "-q", "-b", "main");
  fs.writeFileSync(path.join(repo, "a.txt"), "a\n");
  git("add", "a.txt");
  git("commit", "-q", "-m", "first");
}
const branches = () => execFileSync("git", ["branch", "--format=%(refname:short)"], { cwd: repo, encoding: "utf8" }).split("\n").filter(Boolean).sort();

/** A runtime client that keeps the sessions it is told of. */
function runtime(ids: string[], o: { failList?: boolean; failDelete?: string } = {}) {
  const deleted: string[] = [];
  const client: ForgetClient = {
    listSessions: async () => { if (o.failList) throw new Error("runtime gone"); return ids.filter(id => !deleted.includes(id)).map(sessionId => ({ sessionId })); },
    deleteSession: async id => { if (id === o.failDelete) throw new Error("busy"); deleted.push(id); },
  };
  return { client, deleted };
}

describe("Forget everything, for coding sessions", () => {
  it.skipIf(!hasGit)("deletes every session through the runtime, removes Ember's worktrees and the branches that hold no work of their own, and empties the index", async () => {
    initRepo();
    const git = gitRunner();
    const index = new SessionIndex(indexFile(codeDir)).load();
    const project = index.addProject({ folder: repo, name: "repo", gitRoot: repo });
    const clean = await createWorktree({ codeDir, sessionId: "clean-1", gitRoot: repo, git });
    const worked = await createWorktree({ codeDir, sessionId: "worked-1", gitRoot: repo, git });
    fs.writeFileSync(path.join(worked.folder, "b.txt"), "work\n");
    execFileSync("git", ["add", "b.txt"], { cwd: worked.folder });
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "work"], { cwd: worked.folder });
    for (const [id, t] of [["clean-1", clean], ["worked-1", worked]] as const) {
      index.addSession(id, { projectId: project.id, folder: t.folder, isolation: "worktree", createdBy: "user", branch: t.branch, baseBranch: t.baseBranch, worktree: t.folder, gitRoot: repo });
    }
    index.addSession("folder-1", { projectId: project.id, folder: repo, isolation: "folder", createdBy: "user" });
    const r = runtime(["clean-1", "worked-1", "folder-1", "unindexed-1"]);
    const result = await forgetCodeSessions({ index, client: async () => r.client, git, codeDir, runtimeHome: stateHome, log: quiet });
    expect(result).toEqual({ failed: [], keptBranches: 1 });
    // The runtime deletes every session it keeps, one the index no longer named too.
    expect(r.deleted.sort()).toEqual(["clean-1", "folder-1", "unindexed-1", "worked-1"]);
    expect(fs.readdirSync(path.join(stateHome, "session-state"))).toEqual([]);
    expect(fs.existsSync(clean.folder) || fs.existsSync(worked.folder)).toBe(false);
    // The branch with a commit of its own stays; the other goes; the project's folder and its own branch stay.
    expect(branches()).toEqual(["main", worked.branch].sort());
    expect(fs.readFileSync(path.join(repo, "a.txt"), "utf8")).toBe("a\n");
    expect(index.sessionIds()).toEqual([]);
    expect(index.projects()).toEqual([]);
    const onDisk = JSON.parse(fs.readFileSync(indexFile(codeDir), "utf8")) as { projects: unknown[]; sessions: Record<string, unknown> };
    expect(onDisk.projects).toEqual([]);
    expect(onDisk.sessions).toEqual({});
  });

  it("names each part it couldn't erase, tries every other part, and says so in a sentence that leaves a retry", async () => {
    const index = new SessionIndex(indexFile(codeDir)).load();
    const project = index.addProject({ folder: repo, name: "repo" });
    index.addSession("s-1", { projectId: project.id, folder: repo, isolation: "folder", createdBy: "user" });
    const r = runtime(["s-1", "s-2"], { failDelete: "s-2" });
    const result = await forgetCodeSessions({ index, client: async () => r.client, git: async () => "", codeDir, runtimeHome: stateHome, log: quiet });
    expect(result.failed).toEqual(["sessions"]);
    // The rest went all the same.
    expect(r.deleted).toEqual(["s-1"]);
    expect(index.sessionIds()).toEqual([]);
    expect(fs.readdirSync(path.join(stateHome, "session-state"))).toEqual([]);
    const gone = await forgetCodeSessions({ index, client: async () => { throw new Error("no runtime"); }, git: async () => "", codeDir, runtimeHome: stateHome, log: quiet });
    expect(gone.failed).toEqual(["sessions"]);
    expect(codeForgetFailedText(["sessions"])).toBe("Ember couldn't finish deleting its saved coding sessions on this computer. Try Forget again.");
    expect(codeForgetFailedText(["sessions", "worktrees", "index"])).toBe("Ember couldn't finish deleting its saved coding sessions, coding worktrees and list of coding projects and sessions on this computer. Try Forget again.");
    expect(codeForgetFailedText([])).toBeNull();
  });

  it("says when it kept a branch for its work, as Home shows it after the rest went", () => {
    expect(keptBranchesText(0)).toBeNull();
    expect(keptBranchesText(1)).toBe("Everything else is forgotten. Ember kept 1 coding branch in its repository, because it has commits of its own. Delete it with git if you don't need it.");
    expect(keptBranchesText(3)).toBe("Everything else is forgotten. Ember kept 3 coding branches in their repositories, because they have commits of their own. Delete them with git if you don't need them.");
  });
});

describe("the hub's Forget everything, beside sign-out", () => {
  function hub(r: ReturnType<typeof runtime>) {
    const audit: AuditEntry[] = [];
    const sent: { channel: string; payload: unknown }[] = [];
    const index = new SessionIndex(indexFile(codeDir)).load();
    const deps: CodeHubDeps = {
      hasConsent: () => true, enabled: () => true, policy: () => ({ managedSettings: {}, permissionModes: ["manual"], standing: true }), vaultFilled: () => false,
      access: () => null, client: async () => r.client as never, userData, runtimeHome: () => stateHome, protectedPaths: () => [userData],
      place: () => ({ os: "linux", home: dir }), audit: () => ({ write: e => audit.push(e) }), emit: (channel, payload) => sent.push({ channel, payload }),
      pickFolder: async () => null, pickFiles: async () => null, log: quiet, git: async () => "", index,
    };
    return { hub: new CodeHub(deps), index, audit, sent };
  }

  it("erases every session at Forget everything, telling the coding window each row went and recording it, while sign-out only lets them go", async () => {
    const r = runtime(["a-1", "b-1"]);
    const h = hub(r);
    const project = h.index.addProject({ folder: repo, name: "repo" });
    for (const id of ["a-1", "b-1"]) h.index.addSession(id, { projectId: project.id, folder: repo, isolation: "folder", createdBy: "user" });
    await h.hub.accountEnded();
    // Sign-out and an account change: nothing deleted, the index kept.
    expect(r.deleted).toEqual([]);
    expect(h.index.sessionIds().sort()).toEqual(["a-1", "b-1"]);
    expect(await h.hub.forgetAll()).toEqual({ failed: [], keptBranches: 0 });
    expect(r.deleted.sort()).toEqual(["a-1", "b-1"]);
    expect(h.index.sessionIds()).toEqual([]);
    expect(h.sent.filter(s => s.channel === "code:row").map(s => s.payload)).toEqual(expect.arrayContaining([{ removed: "a-1" }, { removed: "b-1" }]));
    expect(h.audit).toContainEqual(expect.objectContaining({ event: "code", phase: "forget", failed: [], keptBranches: 0 }));
    const listed = await h.hub.dispatch({ type: "list" }, "user");
    expect(listed.sessions).toEqual([]);
    expect(listed.projects).toEqual([]);
  });
});
