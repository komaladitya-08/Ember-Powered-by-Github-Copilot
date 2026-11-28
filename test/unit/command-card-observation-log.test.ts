/** Private-log and CI numeric projection contracts; no app, model, commands, desktop input or native proof. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { createLogger } from "../../app/main/logger";
import { parseCommandCardObservationLog, readCommandCardObservationLog } from "../fixtures/command-card-observation-log";

const data = { schema: 1, card: 2, sample: 3, source: 1, model: 7, ui: 27, geometry: 215, arm: 2, capped: 0, host: 1 };
const row = (fields: object = data) => JSON.stringify({ ...fields, t: "PRIVATE timestamp", level: "info", msg: "commands.card_observation", scope: "command-window" }) + "\n";
const parse = (text: string) => parseCommandCardObservationLog(Buffer.from(text));
const dirs: string[] = [];
afterEach(() => { vi.restoreAllMocks(); for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true }); });
function profile() { const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "ember-card-observation-"))); dirs.push(dir); fs.mkdirSync(path.join(dir, "logs")); return dir; }

it("projects only numeric fields from the actual private Logger format", () => {
  const dir = profile(), log = createLogger({ dir: path.join(dir, "logs") }).child("command-window");
  const main = fs.readFileSync("app/main/main.ts", "utf8");
  expect(main).toContain('const log = createLogger({\n  dir: path.join(userData, "logs"),');
  log.info("unrelated", { text: "PRIVATE code and transcript" }); log.info("commands.card_observation", data);
  const value = readCommandCardObservationLog(dir);
  expect(value).toEqual({ ...data, known: 1, visibility: 3, under: 0, px: 0, py: 0, fx: 0, fy: 0, fw: 0, fh: 0, ox: 0, oy: 0, ow: 0, oh: 0, stack: 0 }); expect(Object.isFrozen(value)).toBe(true);
  expect(JSON.stringify(value)).not.toContain("PRIVATE"); expect(value).not.toHaveProperty("t"); expect(value).not.toHaveProperty("scope");
});
it("keeps last ordered observations and accepts identical duplicate lines without inventing a new sample", () => {
  expect(parse(row({ ...data, sample: 2 }) + row() + row())).toEqual({ ...data, known: 1, visibility: 3, under: 0, px: 0, py: 0, fx: 0, fy: 0, fw: 0, fh: 0, ox: 0, oy: 0, ow: 0, oh: 0, stack: 0 });
  expect(parse(row() + row({ ...data, card: 3, sample: 1 }))).toMatchObject({ known: 1, card: 3, sample: 1 });
});
it.each([
  row({ ...data, schema: 2 }), row({ ...data, source: 0 }), row({ ...data, model: 128 }), row({ ...data, ui: 32 }),
  row({ ...data, geometry: 512 }), row({ ...data, arm: 3 }), row({ ...data, sample: 0 }), row({ ...data, host: 8 }),
  row({ ...data, card: 41 }), row({ ...data, extra: "PRIVATE" }), row({ ...data, capped: "PRIVATE" }),
  '{"msg":"commands.card_observation","PRIVATE":\n', row().trimEnd(),
  row() + row({ ...data, ui: 15 }), row() + row({ ...data, card: 1 }), row() + row({ ...data, sample: 2 }),
])("leaves malformed, partial or conflicting records unknown %#", text => {
  const value = parse(text); expect(value.known).toBe(0); expect(JSON.stringify(value)).not.toContain("PRIVATE");
});
it("treats renderer/host budgets and excessive record counts as unknown rather than current state", () => {
  expect(parse(row({ ...data, capped: 1 }))).toMatchObject({ known: 0, capped: 1, model: 0 });
  expect(parse(row({ ...data, sample: 16 }))).toMatchObject({ known: 0, capped: 1 });
  const many = Array.from({ length: 65 }, (_, index) => row({ ...data, card: Math.floor(index / 15) + 1, sample: index % 15 + 1 })).join("");
  expect(parse(many)).toMatchObject({ known: 0, capped: 1 });
});
it("does not read proxy/getter traps, malformed byte strings or oversized buffers", () => {
  let reads = 0; const trap = () => { reads++; throw new Error("PRIVATE"); };
  const value = new Proxy({}, { get: trap, getPrototypeOf: trap, getOwnPropertyDescriptor: trap });
  expect(parseCommandCardObservationLog(value).known).toBe(0);
  const bytes = Buffer.from(row()); Object.defineProperty(bytes, "toString", { get: trap });
  expect(parseCommandCardObservationLog(bytes).known).toBe(0); expect(reads).toBe(0);
  expect(parseCommandCardObservationLog(Buffer.from([0xff])).known).toBe(0);
  expect(parseCommandCardObservationLog(Buffer.alloc(256 * 1024 + 1)).known).toBe(0);
});
it("reads one bounded complete tail and refuses links without consuming their targets", () => {
  const dir = profile(), file = path.join(dir, "logs", "ember.log");
  fs.writeFileSync(file, "x".repeat(256 * 1024) + "\n" + row()); expect(readCommandCardObservationLog(dir).known).toBe(1);
  const other = path.join(dir, "other.log"); fs.renameSync(file, other);
  let linked = false;
  try { fs.symlinkSync(other, file); linked = true; }
  catch (error) { if (process.platform !== "win32" || (error as NodeJS.ErrnoException).code !== "EPERM") throw error; }
  if (linked) {
    const read = vi.spyOn(fs, "readSync"); expect(readCommandCardObservationLog(dir).known).toBe(0); expect(read).not.toHaveBeenCalled(); read.mockRestore(); fs.unlinkSync(file);
  }
  fs.linkSync(other, file); expect(readCommandCardObservationLog(dir).known).toBe(0);
});
it("keeps missing/read/close uncertainty unknown and always attempts to close the held descriptor", () => {
  const dir = profile(); expect(readCommandCardObservationLog(dir).known).toBe(0);
  fs.writeFileSync(path.join(dir, "logs", "ember.log"), row());
  const close = vi.spyOn(fs, "closeSync"), read = vi.spyOn(fs, "readSync").mockImplementationOnce(() => { throw new Error("PRIVATE read"); });
  expect(readCommandCardObservationLog(dir).known).toBe(0); expect(close).toHaveBeenCalledOnce(); read.mockRestore(); close.mockRestore();
  const original = fs.closeSync;
  const failedClose = vi.spyOn(fs, "closeSync").mockImplementationOnce(fd => { original(fd); throw new Error("PRIVATE close receipt"); });
  expect(readCommandCardObservationLog(dir).known).toBe(0); expect(failedClose).toHaveBeenCalledOnce();
});
it("folds the last card's page visibility without keeping any earlier card's", () => {
  const hidden = data.geometry & ~16, at = (sample: number, geometry: number, card = data.card) => row({ ...data, card, sample, geometry });
  expect(parse(at(1, hidden) + at(2, hidden))).toMatchObject({ known: 1, sample: 2, visibility: 0 });
  expect(parse(at(1, hidden) + at(2, data.geometry))).toMatchObject({ visibility: 3 });
  expect(parse(at(1, data.geometry) + at(2, hidden))).toMatchObject({ visibility: 5 });
  expect(parse(at(1, data.geometry) + at(2, hidden) + at(3, data.geometry))).toMatchObject({ visibility: 7 });
  expect(parse(at(1, data.geometry) + at(2, hidden) + at(1, hidden, 3))).toMatchObject({ card: 3, visibility: 0 });
});
