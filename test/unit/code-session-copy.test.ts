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

  it("words the dock: which of several, the line in the transcript, and why a key waited", () => {
    expect(copy.dockCount(1, 3)).toBe("1 of 3");
    expect(copy.dockLabel(1)).toBe("Copilot is waiting for you");
    expect(copy.dockLabel(3)).toBe("Copilot is waiting for you: 3 requests");
    expect(copy.waitingLine("Run a command?")).toBe("Waiting for you: Run a command?");
    expect(copy.answerLabel("Run a command?")).toBe("Answer: Run a command?");
    expect(copy.KEYS_WAIT).toBe("Read the request through first: its keys answer once all of it has been in view a moment.");
  });

  it("says what the box's keys do while a turn runs, with the modifier the page holds", () => {
    expect(copy.busyHint("Ctrl")).toBe("Enter queues your message for after this turn. Ctrl+Enter steers the turn with it now. Escape with nothing typed stops the turn.");
    expect(copy.busyHint("Command")).toContain("Command+Enter steers");
  });

  it("asks what to do in the project as the start flow's heading", () => {
    expect(copy.startHeading("app")).toBe("What should Copilot do in “app”?");
    expect(copy.startHeading(undefined)).toBe("What should Copilot do?");
    expect(copy.START_MESSAGE_PLACEHOLDER).toBe("Describe the task. Enter starts the session and sends it.");
  });

  it("uses straight apostrophes, curly quotes and no tracked capitals", () => {
    const src = fs.readFileSync("app/renderer/code/copy-session.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(src).not.toMatch(/’/);
    expect(src).not.toMatch(/"[A-Z]{3,} [A-Z]{3,}/);
  });
});
