/**
 * The coding window's words for what its transcript and composer gained from the front-end study (activity rows, the
 * docked request, the working line, message actions, history, the turn's summary): constants and pure functions, as
 * copy.ts (sentence case, British spelling, curly double quotes round names, a single "…" for what is in progress or
 * opens something, no raw errors). Kept apart from copy.ts so the two grow without treading on each other. Pinned in
 * test/unit/code-session-copy.test.ts.
 */

/** The model a sub-agent ran on, under its row. */
export function agentModel(model: string): string { return `On ${model}`; }
