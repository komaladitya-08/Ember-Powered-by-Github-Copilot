/** The coding layer's path checks (app/main/code/paths.ts): a project folder, and Ember's paths by every spelling. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { codingWorkspace, protectedPath } from "../../app/main/code/paths";

const dir = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ember-code-paths-")));

describe("a coding session's project folder", () => {
  it("is taken only absolute, as its real path, and only as a folder", async () => {
    const root = dir();
    fs.mkdirSync(path.join(root, "app"));
    fs.writeFileSync(path.join(root, "file.txt"), "x");
    expect(await codingWorkspace(path.join(root, "app"))).toBe(path.join(root, "app"));
    await expect(codingWorkspace("relative/app")).rejects.toThrow("absolute");
    await expect(codingWorkspace(path.join(root, "file.txt"))).rejects.toThrow("folder");
    await expect(codingWorkspace(path.join(root, "missing"))).rejects.toThrow();
  });
});

describe("Ember's own paths, as the coding sandbox denies them", () => {
  it("are denied by the path as written and by its real path, also through a symlink and before the path exists", async () => {
    const root = dir();
    fs.mkdirSync(path.join(root, "real"));
    const link = path.join(root, "alias");
    let linked = true;
    try { fs.symlinkSync(path.join(root, "real"), link, "dir"); } catch { linked = false; /* no symlinks for this user (Windows without the right) */ }
    if (linked) expect(await protectedPath(path.join(link, "ember"))).toEqual([path.join(link, "ember"), path.join(root, "real", "ember")]);
    expect(await protectedPath(path.join(root, "real", "a", "b"))).toEqual([path.join(root, "real", "a", "b"), path.join(root, "real", "a", "b")]);
  });
});
