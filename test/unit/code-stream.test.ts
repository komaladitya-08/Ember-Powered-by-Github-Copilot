/**
 * A streaming reply split where its finished blocks end (app/renderer/code/markdown.ts `streamBlocks`): what is done
 * never changes as more words come, and a fence that is still open keeps everything after it live.
 */
import { describe, expect, it } from "vitest";
import { parseMarkdown, streamBlocks } from "../../app/renderer/code/markdown";

describe("a streaming reply's blocks", () => {
  it("keeps the blocks before the last blank line as done, the rest live", () => {
    expect(streamBlocks("First paragraph.\n\nSecond is still")).toEqual({ done: "First paragraph.\n\n", live: "Second is still" });
    expect(streamBlocks("Only one so far")).toEqual({ done: "", live: "Only one so far" });
  });

  it("never splits inside an open fence, and splits after it once it closes", () => {
    const open = "Look:\n\n```ts\nconst a = 1;\n\nconst b = 2;";
    expect(streamBlocks(open).done).toBe("Look:\n\n");
    const closed = `${open}\n\`\`\`\n\nAfter it`;
    expect(streamBlocks(closed).live).toBe("After it");
  });

  it("doesn't split before an indented line (it may continue the block above)", () => {
    expect(streamBlocks("- item\n\n  more of it").done).toBe("");
  });

  it("parses what is done the same however many words come after it", () => {
    const a = streamBlocks("# Title\n\nPara one.\n\nPara t");
    const b = streamBlocks("# Title\n\nPara one.\n\nPara two is longer now.\n\nThird");
    expect(b.done.startsWith(a.done)).toBe(true);
    expect(parseMarkdown(a.done)).toEqual(parseMarkdown(b.done.slice(0, a.done.length)));
  });
});
