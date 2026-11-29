/** Closing the coding window, the app (app/main/close-code.ts, docs/CODING-APP.md §4), and main's wiring of it. */
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { codeCloseOutcome, codeCloseQuestion } from "../../app/main/close-code";

const facts = { companion: false, quitsWithLastWindow: true, settingsShown: false, working: 0 };

describe("closing the coding window", () => {
  it("quits Ember on Linux and Windows with the companion off and nothing working, as closing an app's last window does", () => {
    expect(codeCloseOutcome(facts)).toBe("quit");
  });
  it("asks first while a session is working, and never with the companion on, on macOS or with settings open", () => {
    expect(codeCloseOutcome({ ...facts, working: 2 })).toBe("ask");
    expect(codeCloseOutcome({ ...facts, working: 2, companion: true })).toBe("close");
    expect(codeCloseOutcome({ ...facts, working: 2, quitsWithLastWindow: false })).toBe("close");
    expect(codeCloseOutcome({ ...facts, settingsShown: true })).toBe("close");
  });
  it("asks in plain words, keeping the work first", () => {
    expect(codeCloseQuestion(1)).toEqual({
      title: "Quit Ember?", message: "A coding session is still working.",
      detail: "Keep it working in the background, and open Ember again to see it. Or stop it and quit.",
      buttons: ["Keep working in the background", "Stop and quit"],
    });
    expect(codeCloseQuestion(3).message).toBe("3 coding sessions are still working.");
    expect(codeCloseQuestion(3).detail).toBe("Keep them working in the background, and open Ember again to see them. Or stop them and quit.");
  });
  it("is what main follows, with the platform's rule and the hub's count, and the question parented to the window", () => {
    const main = fs.readFileSync("app/main/main.ts", "utf8");
    expect(main).toContain("const outcome = codeCloseOutcome({ companion: companionParts(settings.get()).overlay, quitsWithLastWindow: sys.lifecycle.quitsWithLastWindow,");
    expect(main).toContain("void dialog.showMessageBox(win, { type: \"question\", buttons: q.buttons, defaultId: 0, cancelId: 0,");
    // Every way main opens the coding window watches its closing.
    expect(main.match(/openCodeWindow\(/g)).toHaveLength(1);
  });
});
