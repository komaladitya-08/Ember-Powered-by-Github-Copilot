/**
 * The coding window's words for its activity rows, the docked request, the working line, message actions, history and
 * the turn's summary (app/renderer/code/copy-session.ts): exact strings, sentence case, curly quotes, no raw errors.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import * as copy from "../../app/renderer/code/copy-session";

describe("the coding session's words", () => {
  it("names the model a sub-agent ran on", () => {
    expect(copy.agentModel("gpt-5.4-mini")).toBe("On gpt-5.4-mini");
  });

  it("uses straight apostrophes, curly quotes and no tracked capitals", () => {
    const src = fs.readFileSync("app/renderer/code/copy-session.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(src).not.toMatch(/’/);
    expect(src).not.toMatch(/"[A-Z]{3,} [A-Z]{3,}/);
  });
});
