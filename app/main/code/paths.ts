/**
 * The two path checks the coding layer takes from the retired native coding session (app/main/agent/coding-session.ts,
 * 28 November 2026): a project folder is absolute, real and a folder, and Ember's own paths are denied by every spelling
 * of them that exists (the lexical path and the real path of its nearest existing ancestor, so an ordinary symlink
 * alias of Ember's data is denied too). Plain Node, no Electron.
 */

import fs from "node:fs/promises";
import path from "node:path";

/** A project folder, validated: absolute, resolved to its real path, and a folder. A working directory, not a sandbox. */
export async function codingWorkspace(folder: string): Promise<string> {
  if (!path.isAbsolute(folder)) throw new Error("Choose an absolute project folder.");
  const resolved = await fs.realpath(folder);
  if (!(await fs.stat(resolved)).isDirectory()) throw new Error("Choose a project folder.");
  return resolved;
}

/** The lexical path and the real path of any existing ancestor, to cover ordinary symlink aliases. */
export async function protectedPath(input: string): Promise<string[]> {
  const absolute = path.resolve(input);
  let current = absolute;
  const tail: string[] = [];
  for (;;) {
    try { return [absolute, path.join(await fs.realpath(current), ...tail.reverse())]; }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const parent = path.dirname(current);
      if (parent === current) throw error;
      tail.push(path.basename(current));
      current = parent;
    }
  }
}
