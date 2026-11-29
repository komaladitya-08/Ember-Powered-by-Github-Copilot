/**
 * The keys a docked request answers to (app/renderer/code/request-keys.ts): only choices the SDK offered, a refusal's
 * key marked so it is never held back, and never a key with a modifier, a held key or one typed in a field.
 */
import { describe, expect, it } from "vitest";
import { answersByKey, keyFor, requestKeys } from "../../app/renderer/code/request-keys";

const press = (key: string, o: Partial<{ repeat: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean; isComposing: boolean }> = {}) =>
  ({ key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, ...o });

describe("a docked request's keys", () => {
  it("maps Y, A and N only to the permission choices main offered", () => {
    expect(requestKeys("permission", ["approve-once", "approve-for-session", "reject"]).map(k => [k.key, k.focus, k.refuses])).toEqual([
      ["Y", "approve-once", false], ["A", "approve-for-session", false], ["N", "reject", true],
    ]);
    const two = requestKeys("permission", ["approve-once", "reject"]);
    expect(keyFor(two, "a")).toBeUndefined();
    expect(keyFor(two, "y")?.focus).toBe("approve-once");
    expect(requestKeys("permission", undefined)).toEqual([]);
    // A choice the window has no key for (another scope) gets none.
    expect(requestKeys("permission", ["approve-for-location", "reject"]).map(k => k.key)).toEqual(["N"]);
  });

  it("turns a request down with Escape only where it can be turned down", () => {
    expect(keyFor(requestKeys("permission", ["approve-once", "reject"]), "Escape")?.focus).toBe("reject");
    expect(keyFor(requestKeys("permission", ["approve-once"]), "Escape")).toBeUndefined();
  });

  it("numbers a question's options 1 to 9, and gives other kinds no keys", () => {
    const q = requestKeys("user-input", undefined, ["Yes", "No", "Stop"]);
    expect(q.map(k => [k.key, k.focus])).toEqual([["1", "choice-0"], ["2", "choice-1"], ["3", "choice-2"]]);
    expect(keyFor(q, "4")).toBeUndefined();
    expect(requestKeys("user-input", undefined, Array.from({ length: 12 }, (_, i) => `o${i}`))).toHaveLength(9);
    expect(requestKeys("exit-plan-mode", undefined)).toEqual([]);
  });

  it("answers no key with a modifier, held down, composed or typed in a field", () => {
    expect(answersByKey(press("y"), false)).toBe(true);
    expect(answersByKey(press("y"), true)).toBe(false);
    expect(answersByKey(press("y", { repeat: true }), false)).toBe(false);
    expect(answersByKey(press("y", { ctrlKey: true }), false)).toBe(false);
    expect(answersByKey(press("y", { metaKey: true }), false)).toBe(false);
    expect(answersByKey(press("y", { altKey: true }), false)).toBe(false);
    expect(answersByKey(press("y", { isComposing: true }), false)).toBe(false);
  });
});
