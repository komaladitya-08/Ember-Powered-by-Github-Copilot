/**
 * The built coding window in Chromium, as a person uses it (docs/CODING-APP.md step 2): the list, a new session from
 * the start flow, a message with Copilot's streamed reply, a command's row with its output, a write request's card with
 * exactly the SDK's choices answered by keyboard (a press before it has been in view a moment counts for nothing), the
 * model's question, leaving plan mode, queueing and steering while a turn runs, Stop, catching up after a gap and after
 * a detach, and the archived view. Only the preload boundary is replaced: window.emberCode is the scripted fake in
 * test/fixtures/code-window/fake-api.js, which plays SDK events as the runtime sends them. Nothing is read, sent or
 * kept. Runs with EMBER_UIUX_TEST=1 after `npm run build`.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { modeRefused } from "../../app/renderer/code/copy";

declare global {
  interface Window {
    __fake: { calls: string[]; gap(): void; emit(sid: string, type: string, data: unknown, extra?: Record<string, unknown>): void; wait(name: string): Promise<void> };
  }
}

const gate = process.env.EMBER_UIUX_TEST !== "1";
const FAKE = path.resolve("test/fixtures/code-window/fake-api.js");

let browser: Browser;
let server: http.Server;
let port = 0;

beforeAll(async () => {
  if (gate) return;
  browser = await chromium.launch({ executablePath: process.env.EMBER_CHROMIUM_PATH ?? "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] });
  const dist = path.resolve("dist");
  server = http.createServer((req, res) => {
    const file = path.resolve(dist, `.${decodeURIComponent((req.url ?? "/").split("?")[0])}`);
    if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
    const mime: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" };
    res.setHeader("content-type", mime[path.extname(file)] ?? "application/octet-stream");
    res.end(fs.readFileSync(file));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as { port: number }).port;
});
afterAll(async () => { if (gate) return; await browser.close(); server.close(); });
afterEach(async () => { if (!gate) await Promise.all(browser.contexts().map(context => context.close())); });

async function open(viewport = { width: 1280, height: 800 }): Promise<Page & { errors: string[] }> {
  const page = await browser.newPage({ viewport }) as Page & { errors: string[] };
  page.errors = [];
  page.on("pageerror", e => page.errors.push(e.message));
  await page.addInitScript({ path: FAKE });
  await page.goto(`http://127.0.0.1:${port}/app/renderer/code/index.html`);
  await page.waitForSelector(".s-open", { state: "attached" });
  return page;
}
/** The window with the stand-in's long session and the session with three requests waiting (fake-api.js's __fakeRich). */
async function openRich(viewport = { width: 1280, height: 800 }): Promise<Page & { errors: string[] }> {
  const page = await browser.newPage({ viewport }) as Page & { errors: string[] };
  page.errors = [];
  page.on("pageerror", e => page.errors.push(e.message));
  await page.addInitScript(() => { (window as unknown as { __fakeRich: boolean }).__fakeRich = true; });
  await page.addInitScript({ path: FAKE });
  await page.goto(`http://127.0.0.1:${port}/app/renderer/code/index.html`);
  await page.waitForSelector(".s-open", { state: "attached" });
  return page;
}
const calls = (p: Page) => p.evaluate(() => window.__fake.calls);
const focusedText = (p: Page) => p.evaluate(() => document.activeElement?.textContent ?? "");
/** A chip picker as a person uses it: open its chip, then choose the option by the words it shows. */
async function pick(page: Page, selectId: string, value: string): Promise<void> {
  const label = await page.locator(`#${selectId}`).evaluate((s, v) => [...(s as HTMLSelectElement).options].find(o => o.value === v)?.textContent ?? "", value);
  await page.locator(`[data-picker="${selectId}"]`).click();
  await page.locator(".pick-pop .pick-opt").filter({ hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) }).first().click();
}

describe.skipIf(gate)("the coding window", () => {
  it("lists projects with their sessions, starts a new one in a worktree, and plays a whole session through its requests", async () => {
    const page = await open();
    // The list: pinned first, with state in words; the archived one only in the archived view.
    const rows = page.locator("#side-list .s-open");
    expect(await rows.evaluateAll(els => els.map(e => e.getAttribute("aria-label")))).toEqual([
      "Fix the login redirect. Pinned", "Upgrade the test runner, worktree ember/upgrade-vitest. Unread",
    ]);
    expect(await page.locator("#side-archived").textContent()).toBe("Archived (1)");

    // ── The start flow ──
    await page.locator("#side-new").click();
    await expect.poll(() => page.locator("#start-view").isVisible()).toBe(true);
    // A composer: the box has the focus, the heading names the project, the chips choose where and how.
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("start-text");
    expect(await page.locator("#start-title").textContent()).toBe("What should Copilot do in “app”?");
    await expect.poll(() => page.locator("#start-model option").allTextContents()).toEqual(["Default model", "GPT-5.5", "Claude Sonnet 5", "GPT-5.4 mini"]);
    await pick(page, "start-project", "p-app");
    await page.getByLabel("In a new worktree").check();
    await page.locator("#start-base").fill("main");
    await pick(page, "start-model", "gpt-5.5");
    expect(await page.locator("#start-effort option").allTextContents()).toEqual(["Default (Medium)", "Low", "Medium", "High", "Extra high"]);
    await pick(page, "start-effort", "high");
    await pick(page, "start-agent-mode", "interactive");
    // Enter creates the session, then sends what was typed as its first message.
    await page.locator("#start-text").fill("Make sign-in go back to the page people came from");
    await page.locator("#start-text").press("Enter");
    await expect.poll(() => calls(page)).toContainEqual(expect.stringMatching(/^create:/));
    const created = JSON.parse((await calls(page)).find(c => c.startsWith("create:"))!.slice(7));
    expect(created).toEqual({ projectId: "p-app", isolation: "worktree", baseBranch: "main", model: "gpt-5.5", reasoningEffort: "high", agentMode: "interactive", permissionMode: "manual" });
    await expect.poll(() => page.locator("#session-title").textContent()).toBe("New session");
    expect(await page.locator("#session-where").textContent()).toBe("app · worktree ember/new-session · In the sandbox");
    const sid = (await calls(page)).find(c => c.startsWith("attach:s-new"))!.slice(7);

    // ── The message, the streamed reply and a command's row ──
    await expect.poll(() => calls(page)).toContain(`send:${sid}:-:Make sign-in go back to the page people came from`);
    expect((await calls(page)).findIndex(c => c.startsWith("create:"))).toBeLessThan((await calls(page)).findIndex(c => c.startsWith(`send:${sid}`)));
    const log = page.locator("#transcript");
    await expect.poll(() => log.locator(".msg.copilot").first().innerText()).toContain("I'll run the login tests first, then fix the handler.");
    expect(await log.locator(".msg.copilot strong").first().textContent()).toBe("fix");
    const shell = log.locator(".tool.s-shell").first();
    await expect.poll(() => shell.locator(".tool-output").textContent()).toContain("Tests  1 failed | 1 passed (2)");
    expect(await shell.locator(".tool-command").textContent()).toBe("npm test -- login");
    await expect.poll(() => shell.locator(".tool-end").textContent()).toBe("Failed, exit code 1. Ran in the sandbox.");
    expect(await log.locator("details.reasoning").evaluate(d => (d as HTMLDetailsElement).open)).toBe(false);
    await expect.poll(() => page.locator("#composer-meter").getAttribute("aria-valuetext")).toBe("38% of the context used (48,200 of 128,000 tokens)");

    // ── The write request: exactly its choices, said assertively, answered by keyboard ──
    const dock = page.locator("#composer-dock");
    const card = dock.locator(".card.permission");
    await card.waitFor();
    expect(await card.locator(".card-actions button").allTextContents()).toEqual(["Allow once", "Allow for this session", "Don't allow"]);
    expect(await card.locator(".d-add .sr").first().textContent()).toBe("Added: ");
    expect(await card.locator(".card-assisted").textContent()).toBe("The assisted check leaves this to you. Its reason: It changes how sign-in redirects, which you didn't ask to change in this way.");
    await expect.poll(() => page.locator("#live-asks").textContent()).toBe("Copilot asks in “New session”: Change a file?");
    await expect.poll(() => page.locator("#needs-words").textContent()).toBe("Copilot is waiting for you");
    await page.locator("#needs-go").focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => focusedText(page)).toBe("Allow once");
    // A press as the card comes into view counts for nothing.
    await page.keyboard.press("Enter");
    await page.waitForTimeout(100);
    expect((await calls(page)).some(c => c.startsWith("respond:"))).toBe(false);
    await page.waitForTimeout(600);
    await page.keyboard.press("Tab");
    expect(await focusedText(page)).toBe("Allow for this session");
    await page.keyboard.press("Enter");
    await expect.poll(() => calls(page)).toContain('respond:perm-1:{"kind":"approve-for-session"}');
    await expect.poll(() => log.locator(".record").first().textContent()).toBe("Allowed for this session, by you.");
    await expect.poll(() => page.locator("#needs-bar").isHidden()).toBe(true);
    // The edit's row shows the diff its request carried, and the sub-agent's row opens on its own work.
    await expect.poll(() => log.locator(".tool.s-edit .diff").count()).toBe(1);
    const agent = log.locator(".tool.s-agent");
    await expect.poll(() => agent.locator(".tool-end").textContent()).toBe("Finished: 1 step in 4 s.");
    // The edit is a file row with its counts; the sub-agent one row, which opens on its own work.
    expect(await log.locator("details.file-row > summary").first().innerText()).toMatch(/Changed\s+src\/login\.ts/);
    const agentRow = log.locator("details.agent-row > summary");
    expect(await agentRow.innerText()).toMatch(/Explore\s+Find every other place that redirects after sign-in\s+· 4 s · 1 step/);
    await agentRow.click();
    expect(await agent.locator(".items.nested .msg.copilot").innerText()).toContain("Two places redirect after sign-in");

    // ── The model's question, answered in words ──
    const question = dock.locator(".card[data-kind='user-input']");
    await question.waitFor();
    expect(await question.locator(":scope > .card-actions button").allTextContents()).toEqual(["Yes, both", "Only the login form"]);
    await question.getByLabel("Your answer").fill("Both, and add a test for each");
    await question.getByLabel("Your answer").press("Enter");
    await expect.poll(() => calls(page)).toContain('respond:ask-1:{"answer":"Both, and add a test for each","wasFreeform":true}');
    await expect.poll(() => log.getByText("Answered “Both, and add a test for each”, by you.").count()).toBe(1);

    // ── Leaving plan mode: the plan, its actions, the recommended one marked ──
    const plan = dock.locator(".card[data-kind='exit-plan-mode']");
    await plan.waitFor();
    expect(await plan.locator(".card-plan li").allTextContents()).toEqual(["Read next in the login handler", "Do the same in src/oauth.ts", "Add tests for both, including one that tries another host"]);
    expect(await plan.locator(":scope > .card-actions button").allTextContents()).toEqual(["Leave plan mode only", "Start, step by step (Recommended)", "Start on Autopilot", "Keep planning"]);
    await plan.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await plan.getByRole("button", { name: "Start, step by step (Recommended)" }).click();
    await expect.poll(() => calls(page)).toContain('respond:plan-1:{"approved":true,"selectedAction":"interactive"}');
    await page.evaluate(() => window.__fake.wait("long-turn"));

    // ── While the turn runs: queue, steer, the queue's own controls, then Stop ──
    await expect.poll(() => page.locator("#composer-send").textContent()).toBe("Queue");
    await page.locator("#composer-text").fill("Also update the changelog");
    await page.locator("#composer-text").press("Enter");
    expect(await calls(page)).toContain(`send:${sid}:enqueue:Also update the changelog`);
    await expect.poll(() => page.locator("#composer-queue .q-title").textContent()).toBe("Queued (1)");
    expect(await page.locator("#composer-queue .q-text").textContent()).toBe("Also update the changelog");
    await page.locator("#composer-text").fill("Use 303 for the redirect");
    await page.getByRole("button", { name: "Steer now" }).click();
    expect(await calls(page)).toContain(`send:${sid}:immediate:Use 303 for the redirect`);
    await expect.poll(() => page.locator("#composer-queue .steering").textContent()).toBe("Steering: Use 303 for the redirect");
    await page.getByRole("button", { name: "Remove: Also update the changelog" }).click();
    await expect.poll(() => calls(page)).toContain("rpc:session:queue.removeAt");
    // A mode change the SDK didn't apply: the mode in force stays shown, with why.
    await pick(page, "pick-permissions", "allow-all");
    await expect.poll(() => page.locator("#composer-note").textContent()).toBe(modeRefused("permission", "allow-all", "manual"));
    expect(await page.locator("#pick-permissions").inputValue()).toBe("manual");
    const stop = page.locator("#composer-stop");
    expect(await stop.getAttribute("aria-label")).toBe("Stop: New session");
    await stop.click();
    expect(await calls(page)).toContain(`interrupt:${sid}`);
    await expect.poll(() => log.locator(".note.n-abort").count()).toBe(1);
    await expect.poll(() => page.locator("#composer-send").textContent()).toBe("Send");
    expect(await stop.isHidden()).toBe(true);

    // ── A gap in the envelopes: the window attaches again from its last seq and catches up ──
    const before = await page.evaluate(id => window.__emberCode!.app.state.transcripts[id].lastSeq, sid);
    await page.evaluate(id => { window.__fake.gap(); window.__fake.emit(id, "assistant.message", { messageId: "lost", content: "This one came while the window looked away." }); window.__fake.emit(id, "assistant.message", { messageId: "after", content: "And this one after it." }); }, sid);
    await expect.poll(() => calls(page)).toContain(`attach:${sid}:${before}`);
    await expect.poll(() => log.innerText()).toContain("This one came while the window looked away.");
    expect(await log.innerText()).toContain("And this one after it.");

    // ── Detached, then shown again: the whole kept history comes back ──
    await page.evaluate(id => window.__emberCode!.app.detach(id), sid);
    expect(await calls(page)).toContain(`detach:${sid}`);
    await page.locator(".s-open[data-session='s-login']").click();
    await page.locator(`.s-open[data-session='${sid}']`).click();
    await expect.poll(async () => (await calls(page)).filter(c => c === `attach:${sid}`).length).toBe(2);
    await expect.poll(() => log.innerText()).toContain("Make sign-in go back to the page people came from");
    expect(await log.innerText()).toContain("And this one after it.");
    expect(await log.locator(".card:not(.resolved)").count()).toBe(0);
    expect(page.errors).toEqual([]);
  });

  it("docks waiting requests in the composer's place and answers one by key only once it is armed, and only with a choice offered", async () => {
    const page = await openRich();
    await page.locator(".s-open[data-session='s-review']").click();
    const dock = page.locator("#composer-dock");
    await expect.poll(() => dock.locator(".dock-count").textContent()).toBe("1 of 3");
    // The transcript keeps a line for each, which takes you to it.
    // (The question's event isn't kept, so its line comes after the others, where main replayed it.)
    expect(await page.locator("#transcript .request-link .request-words").allTextContents()).toEqual(["Waiting for you: Run a command?", "Waiting for you: Use “create_release” from “github”?", "Waiting for you: The changelog has no entry for 1.5.0. Should I write one before tagging?"]);
    expect(await dock.locator(".card-actions button").evaluateAll(bs => bs.map(b => [b.textContent, (b as HTMLElement).dataset.key ?? ""]))).toEqual([["Allow once", "Y"], ["Allow for this session", "A"], ["Don't allow", "N"]]);
    // A keycap is drawn beside its button's words, out of its name.
    expect(await dock.getByRole("button", { name: "Allow once", exact: true }).getAttribute("aria-keyshortcuts")).toBe("Y");
    await page.getByRole("button", { name: "Answer: Run a command?" }).click();
    expect(await focusedText(page)).toBe("Run a command?");
    // A key at once answers nothing (the card hasn't been in view a moment): the request still waits.
    await page.keyboard.press("y");
    await page.waitForTimeout(150);
    expect((await calls(page)).some(c => c.startsWith("respond:"))).toBe(false);
    await page.waitForTimeout(700);
    await page.keyboard.press("y");
    await expect.poll(() => calls(page)).toContain('respond:rperm-1:{"kind":"approve-once"}');
    // The question next: 1 to 9 pick its options; A isn't one of its choices and does nothing.
    await expect.poll(() => dock.locator(".dock-count").textContent()).toBe("1 of 2");
    await page.waitForTimeout(700);
    await page.keyboard.press("a");
    await page.waitForTimeout(100);
    expect((await calls(page)).filter(c => c.startsWith("respond:"))).toHaveLength(1);
    await page.keyboard.press("2");
    await expect.poll(() => calls(page)).toContain('respond:rask-1:{"answer":"No, tag as it is","wasFreeform":false}');
    // The MCP request offers no "for this session": A does nothing, and Escape turns it down at once.
    await expect.poll(() => dock.locator(".card-title").textContent()).toBe("Use “create_release” from “github”?");
    expect(await dock.locator(".dock-count").count()).toBe(0);
    await page.keyboard.press("a");
    await page.waitForTimeout(100);
    expect((await calls(page)).filter(c => c.startsWith("respond:"))).toHaveLength(2);
    await page.keyboard.press("Escape");
    await expect.poll(() => calls(page)).toContain('respond:rperm-2:{"kind":"reject"}');
    await expect.poll(() => dock.isHidden()).toBe(true);
    // Typed into the composer, the same letters are words.
    await page.locator("#composer-text").fill("yes and no");
    expect(await page.locator("#composer-text").inputValue()).toBe("yes and no");
    expect(page.errors).toEqual([]);
  });

  it("walks back through the session's messages with Up, steers with Ctrl+Enter, and stops the turn with Escape in an empty box", async () => {
    const page = await openRich();
    await page.locator(".s-open[data-session='s-long']").click();
    const box = page.locator("#composer-text");
    await box.click();
    await box.fill("half a thought");
    await box.press("ArrowUp");
    expect(await box.inputValue()).toBe("Make the limit configurable per plan, and document it.");
    await box.press("ArrowUp");
    expect(await box.inputValue()).toBe("Add rate limiting to the public API: 100 requests a minute per key, and tell clients when to retry.");
    // At the oldest, Up stays where it is.
    await box.press("ArrowUp");
    expect(await box.inputValue()).toBe("Add rate limiting to the public API: 100 requests a minute per key, and tell clients when to retry.");
    await box.press("End");
    await box.press("ArrowDown");
    await box.press("ArrowDown");
    expect(await box.inputValue()).toBe("half a thought");
    // Idle, the one button is Send; there is no Stop.
    expect(await page.locator("#composer-send").isVisible()).toBe(true);
    expect(await page.locator("#composer-stop").isVisible()).toBe(false);

    // A busy session: with the box empty the button is Stop, and Escape stops the turn; typed, it is Queue and Steer now.
    await page.locator(".s-open[data-session='s-review']").click();
    await expect.poll(() => page.locator("#composer-stop").isVisible()).toBe(true);
    expect(await page.locator("#composer-send").isVisible()).toBe(false);
    // One line under the turn says it works, for how long, and the key that stops it; a screen reader hears only its words.
    await expect.poll(() => page.locator("#working-line [role='status']").textContent()).toBe("Working…");
    expect(await page.locator("#working-line .wl-clock").textContent()).toMatch(/^ · \d+ (s|min|h)\b.* · Esc stops$/);
    await box.fill("Use the release notes template");
    expect(await page.locator("#composer-send").textContent()).toBe("Queue");
    expect(await page.getByRole("button", { name: "Steer now" }).isVisible()).toBe(true);
    await box.press("Control+Enter");
    expect(await calls(page)).toContain("send:s-review:immediate:Use the release notes template");
    expect(await box.inputValue()).toBe("");
    await box.press("Escape");
    expect(await calls(page)).toContain("interrupt:s-review");
    expect(page.errors).toEqual([]);
  });

  it("edits and resends a message after going back to before it, rewinds to it in Changes, forks from it, and copies a reply", async () => {
    const page = await open();
    await page.locator(".s-open[data-session='s-login']").click();
    const log = page.locator("#transcript");
    await log.locator(".msg.you").first().waitFor();
    expect(await log.getByRole("button", { name: "Copy the reply" }).count()).toBe(1);
    const menu = log.getByRole("button", { name: "Actions for your message" }).first();
    await menu.click();
    expect(await page.getByRole("menuitem").allTextContents()).toEqual(["Edit and resend…", "Rewind to here…", "Fork from here", "Copy"]);
    expect(await focusedText(page)).toBe("Edit and resend…");
    // Escape closes the menu back to its button.
    await page.keyboard.press("Escape");
    expect(await page.getByRole("menuitem").count()).toBe(0);
    expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe("Actions for your message");

    // Edit and resend: the words come back to the box, with what going back would put back, then go.
    await menu.click();
    await page.getByRole("menuitem", { name: "Edit and resend…" }).click();
    const box = page.locator("#composer-text");
    expect(await box.inputValue()).toBe("Why does signing in send people back to the home page instead of where they were?");
    await expect.poll(() => page.locator("#composer-edit .hint").textContent()).toBe("2 files: src/login.ts, src/oauth.ts");
    expect(await page.getByLabel("Also put the files back as they were before it").isChecked()).toBe(true);
    await box.fill("Make sign-in return people to where they were");
    await box.press("Enter");
    await expect.poll(() => calls(page)).toContain("send:s-login:-:Make sign-in return people to where they were");
    const rewound = await page.evaluate(() => (window as unknown as { __fake: { panels: { params: { method: string; params: { mode?: string } | null }[] } } }).__fake.panels.params.filter(p => p.method === "history.rewind"));
    expect(rewound.map(p => p.params?.mode)).toEqual(["conversation-and-files"]);
    expect(await page.locator("#composer-edit").isHidden()).toBe(true);
    expect(page.errors).toEqual([]);
  });

  it("opens Changes' rewind at a message, and forks a session from before it with the message waiting in its box", async () => {
    const page = await open();
    await page.locator(".s-open[data-session='s-login']").click();
    const log = page.locator("#transcript");
    await log.locator(".msg.you").first().waitFor();
    await log.getByRole("button", { name: "Actions for your message" }).first().click();
    await page.getByRole("menuitem", { name: "Rewind to here…" }).click();
    await expect.poll(() => page.locator(".rw-confirm").count()).toBe(1);
    expect(await page.getByRole("tab", { name: "Changes" }).getAttribute("aria-selected")).toBe("true");

    // The capsules over the composer: the to-do in hand opens the Plan tab; a background shell has its Stop.
    const lane = page.locator("#composer-lane");
    await expect.poll(() => lane.locator(".cap-todo").textContent()).toBe("Do the same in the OAuth callback · 2 of 4");
    await lane.getByRole("button", { name: "To-do 2 of 4: Do the same in the OAuth callback. Show the plan" }).click();
    await expect.poll(() => page.getByRole("tab", { name: "Plan" }).getAttribute("aria-selected")).toBe("true");
    await lane.getByRole("button", { name: "Stop “Check the OAuth flow”" }).click();
    await expect.poll(() => calls(page)).toContain("rpc:session:tasks.cancel");

    await log.getByRole("button", { name: "Actions for your message" }).first().click();
    await page.getByRole("menuitem", { name: "Fork from here" }).click();
    await expect.poll(() => calls(page)).toContainEqual(expect.stringMatching(/^fork:s-login:e\w+$/));
    await expect.poll(() => page.evaluate(() => (window.__emberCode!.app.state.view as { id?: string }).id ?? "")).toMatch(/^s-fork-/);
    await expect.poll(() => page.locator("#composer-text").inputValue()).toBe("Why does signing in send people back to the home page instead of where they were?");
    // What came before the message is there; the message itself isn't.
    expect(await log.locator(".msg.you").count()).toBe(0);
    expect(page.errors).toEqual([]);
  });

  it("follows the transcript until the reader scrolls up, then offers Jump to latest with what came, and keeps an opened row in place", async () => {
    const page = await openRich();
    await page.locator(".s-open[data-session='s-long']").click();
    const log = page.locator("#transcript");
    const end = () => log.evaluate(e => e.scrollHeight - e.scrollTop - e.clientHeight <= 2);
    await expect.poll(end).toBe(true);
    expect(await page.locator(".jump-latest").isHidden()).toBe(true);
    // Content growing never stops following.
    await page.evaluate(() => window.__fake.emit("s-long", "assistant.message", { messageId: "x1", content: "More words." }));
    await expect.poll(() => log.innerText()).toContain("More words.");
    expect(await end()).toBe(true);
    // An upward wheel does.
    await log.hover();
    await page.mouse.wheel(0, -600);
    await expect.poll(end).toBe(false);
    await page.evaluate(() => window.__fake.emit("s-long", "assistant.message", { messageId: "x2", content: "Came while you read." }));
    const jump = page.getByRole("button", { name: "Jump to latest · 1 new" });
    await jump.waitFor();
    expect(await end()).toBe(false);
    await jump.click();
    await expect.poll(end).toBe(true);
    await expect.poll(() => page.locator(".jump-latest").isHidden()).toBe(true);
    // Opening a row keeps its summary where it was.
    const row = log.locator("details.activity > summary").first();
    await row.scrollIntoViewIfNeeded();
    const before = await row.evaluate(e => e.getBoundingClientRect().top);
    await row.click();
    expect(Math.abs(await row.evaluate(e => e.getBoundingClientRect().top) - before)).toBeLessThan(2);
    expect(page.errors).toEqual([]);
  });

  it("folds calls into an activity row that opens to its lines, and a command's line to a console with its long output folded", async () => {
    const page = await openRich();
    await page.locator(".s-open[data-session='s-long']").click();
    const log = page.locator("#transcript");
    const group = log.locator("details.activity").first();
    await group.waitFor();
    expect(await group.locator(":scope > summary").innerText()).toMatch(/^Explored\s+3 files, 2 searches$/);
    expect(await group.evaluate(d => (d as HTMLDetailsElement).open)).toBe(false);
    await group.locator(":scope > summary").focus();
    await page.keyboard.press("Enter");
    expect(await group.evaluate(d => (d as HTMLDetailsElement).open)).toBe(true);
    expect(await group.locator(".act-lines > li > details > summary").allInnerTexts()).toEqual(["Searched for “src/**/*.ts”", "Read src/server.ts", "Read routes/api.ts", "Searched for “redis” in src", "Read src/store.ts"].map(s => expect.stringMatching(new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+")))) as unknown as string[]);
    // The failed test run: its row tags the exit code; open, the console shows the first and last lines.
    const run = log.locator("details.act-line[data-shape='shell']").filter({ hasText: "Exit 1" });
    await run.locator(":scope > summary").click();
    const out = run.locator(".tool-output.console");
    expect(await out.innerText()).toContain("… 48 more lines");
    expect(await out.innerText()).not.toContain("\u001b");
    expect(await out.innerText()).toContain("Tests  1 failed | 212 passed (213)");
    await run.getByRole("button", { name: "… 48 more lines" }).click();
    await expect.poll(() => run.locator(".tool-output.console").innerText()).toContain("route-30.test.ts");
    // Each finished turn ends with its summary; its files open Changes.
    const sum = log.locator(".turn-sum").first();
    expect(await sum.innerText()).toMatch(/^Worked for \d+ min( \d+ s)? · 4 files changed \+\d+ −\d+ · \d{1,2}:\d{2}( [AP]M)?$/);
    // The error that ended the last turn offers the message again.
    await log.locator(".problem.error").getByRole("button", { name: "Try again" }).click();
    await expect.poll(() => calls(page)).toContain("send:s-long:-:Make the limit configurable per plan, and document it.");
    await sum.getByRole("button", { name: "Review the 4 changed files in Changes" }).click();
    await expect.poll(() => page.getByRole("tab", { name: "Changes" }).getAttribute("aria-selected")).toBe("true");
    expect(page.errors).toEqual([]);
  });

  it("draws again only the live block of a streaming reply, keeping its finished ones as they were", async () => {
    const page = await openRich();
    await page.locator(".s-open[data-session='s-long']").click();
    await page.locator("#transcript .msg.you").first().waitFor();
    const emit = (type: string, data: unknown) => page.evaluate(([t, d]) => window.__fake.emit("s-long", t as string, d, { ephemeral: true }), [type, data] as const);
    await emit("assistant.message_start", { messageId: "st1" });
    await emit("assistant.message_delta", { messageId: "st1", deltaContent: "The first paragraph is done.\n\nThe second " });
    const first = page.locator(".msg.copilot.streaming .md-p").first();
    await expect.poll(() => first.textContent()).toBe("The first paragraph is done.");
    await first.evaluate(p => { (p as HTMLElement).dataset.mark = "kept"; });
    await emit("assistant.message_delta", { messageId: "st1", deltaContent: "is growing word by word." });
    await expect.poll(() => page.locator(".msg.copilot.streaming").innerText()).toContain("is growing word by word.");
    expect(await first.getAttribute("data-mark")).toBe("kept");
    expect(page.errors).toEqual([]);
  });

  it("moves between sessions with Alt+Up and Alt+Down, renames one with F2, has a row menu, and lists its keys in a sheet", async () => {
    const page = await open();
    await page.locator(".s-open[data-session='s-login']").click();
    await page.locator("#transcript .msg.you").first().waitFor();
    await page.locator("#transcript").focus();
    await page.keyboard.press("Alt+ArrowDown");
    await expect.poll(() => page.evaluate(() => (window.__emberCode!.app.state.view as { id?: string }).id)).toBe("s-vitest");
    await page.keyboard.press("Alt+ArrowUp");
    await expect.poll(() => page.evaluate(() => (window.__emberCode!.app.state.view as { id?: string }).id)).toBe("s-login");
    // Typing in the message box, Alt+Down is the field's own.
    await page.locator("#composer-text").focus();
    await page.keyboard.press("Alt+ArrowDown");
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => (window.__emberCode!.app.state.view as { id?: string }).id)).toBe("s-login");

    // F2 on a row renames it in place; Enter keeps the new name.
    await page.locator(".s-open[data-session='s-vitest']").focus();
    await page.keyboard.press("F2");
    const field = page.getByLabel("New name for “Upgrade the test runner”");
    await field.fill("Move to vitest 4");
    await field.press("Enter");
    await expect.poll(() => calls(page)).toContain('update:s-vitest:{"name":"Move to vitest 4"}');
    expect(await page.evaluate(() => document.activeElement?.classList.contains("s-open"))).toBe(true);

    // The row menu: Rename, Pin, Archive, Fork and Delete…, which asks again in the palette (keeping it first).
    await page.getByRole("button", { name: "Actions for “Fix the login redirect”" }).click();
    expect(await page.getByRole("menuitem").allTextContents()).toEqual(["Rename…", "Unpin", "Archive", "Fork", "Delete…"]);
    await page.getByRole("menuitem", { name: "Delete…" }).click();
    await expect.poll(() => page.locator("#palette .pal-label").allTextContents()).toEqual(["Keep the session", "Delete “Fix the login redirect” and its history"]);
    await page.keyboard.press("Escape");

    // The keyboard shortcuts: a sheet by its key and from the palette, each key with what it does.
    await page.keyboard.press("Control+/");
    await expect.poll(() => page.locator("#shortcuts").evaluate(d => (d as HTMLDialogElement).open)).toBe(true);
    expect(await page.locator("#shortcuts .sc-what").first().textContent()).toBe("Open the command palette");
    await page.keyboard.press("Escape");
    expect(await page.locator("#shortcuts").evaluate(d => (d as HTMLDialogElement).open)).toBe(false);
    await page.keyboard.press("Control+k");
    await page.keyboard.type("keyboard");
    expect(await page.locator("#palette .pal-item").first().innerText()).toMatch(/Keyboard shortcuts\s+Ctrl\+\//);
    expect(page.errors).toEqual([]);
  });

  it("shows archived sessions apart and restores one, pins from the list, and opens the command palette by its key", async () => {
    const page = await open();
    await page.locator("#side-archived").click();
    await expect.poll(() => page.locator("#side-archived").textContent()).toBe("Back to sessions");
    await expect.poll(() => page.locator("#side-list .s-open").evaluateAll(els => els.map(e => e.getAttribute("aria-label")))).toEqual(["Tidy the changelog"]);
    await page.getByRole("button", { name: "Restore “Tidy the changelog”" }).click();
    await expect.poll(() => calls(page)).toContain('update:s-notes:{"archived":false}');
    await expect.poll(() => page.locator("#side-list").innerText()).toContain("No archived sessions.");
    await page.locator("#side-archived").click();
    await page.getByRole("button", { name: "Pin “Upgrade the test runner”" }).click();
    await expect.poll(() => calls(page)).toContain('update:s-vitest:{"pinned":true}');
    // Search narrows the list.
    await page.locator("#side-search").fill("vitest");
    await expect.poll(() => page.locator("#side-list .s-open").count()).toBe(1);
    await page.locator("#side-search").press("Escape");
    // The palette: every action by name, run by the keyboard.
    await page.keyboard.press("Control+k");
    await expect.poll(() => page.locator("#palette").evaluate(d => (d as HTMLDialogElement).open)).toBe(true);
    await page.keyboard.type("customise");
    await page.keyboard.press("Enter");
    await expect.poll(() => page.locator("#customise-view").isVisible()).toBe(true);
    expect(await page.locator(".c-nav .c-link").allTextContents()).toEqual(["Models", "MCP servers", "Skills", "Plugins", "Agents", "Instructions", "Hooks", "Permissions", "Sandbox", "Schedules", "Usage", "Defaults", "Session settings", "Storage", "Companion"]);
    // The panel's tabs, with their empty states, moved between with the arrow keys.
    await page.getByRole("button", { name: "Show panel" }).click();
    await expect.poll(() => page.getByRole("tab").allTextContents()).toEqual(["Changes", "Plan", "Files", "Terminal", "Agents and tasks"]);
    await page.getByRole("tab", { name: "Changes" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => page.getByRole("tab", { name: "Plan" }).getAttribute("aria-selected")).toBe("true");
    expect(page.errors).toEqual([]);
  });

  it("removes a project after asking, and says main's sentence while it still has sessions", async () => {
    const page = await open();
    // A project with sessions: asked, then main's refusal in the sidebar's note, and the project stays.
    await page.getByRole("button", { name: "Remove “app” from the list…" }).click();
    const ask = page.getByRole("group", { name: "Remove “app” from the list? Its folder and files stay as they are." });
    await ask.waitFor();
    expect(await focusedText(page)).toBe("Cancel");
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe("Remove “app” from the list…");
    await page.keyboard.press("Enter");
    await ask.getByRole("button", { name: "Remove" }).click();
    await expect.poll(() => page.locator("#side-note").textContent()).toBe("This project still has sessions. Delete them first, then remove the project.");
    expect(await calls(page)).toContain("removeProject:p-app");
    expect(await page.locator(".p-name").allTextContents()).toContain("app");
    // One with none: gone from the list.
    await page.getByRole("button", { name: "Add project…" }).click();
    await page.getByRole("button", { name: "Remove “site” from the list…" }).click();
    await page.getByRole("group", { name: /Remove “site”/ }).getByRole("button", { name: "Remove" }).click();
    await expect.poll(() => page.locator(".p-name").allTextContents()).not.toContain("site");
    expect(await page.locator("#side-note").textContent()).toBe("");
    expect(page.errors).toEqual([]);
  });

  it("fits from 720 px wide, and is a drawer and a single column at 480 px", async () => {
    for (const width of [720, 480]) {
      const page = await open({ width, height: 700 });
      if (width === 480) {
        expect(await page.locator("#sidebar").isVisible()).toBe(false);
        await page.getByRole("button", { name: "Sessions" }).click();
      }
      await page.locator(".s-open[data-session='s-login']").click();
      await page.locator("#composer-text").waitFor();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(await page.locator("#transcript").evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
      expect(page.errors).toEqual([]);
      await page.close();
    }
  });
});
