/**
 * The settings window's OS words (§4.21): without an OS in the status the page keeps today's Linux markup, Linux's status
 * changes nothing, and a Windows or macOS status fills in that OS's chords, folders and consent sentences. The page is
 * read from home/index.html and the patches are applied the way home/main.ts applies them, so ids and markup are checked
 * together; there is no DOM in these tests, only a small parser for the page's own well-formed markup.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  LINUX_ENTRY_WORDS, NEVER_LOOK_DEFAULTS, auditCopySegments, auditDirLabel, chordSegments, describeEntry, emptyConversationText, entryWords, homePatches,
  composerSendHint, keyLabel, MANAGED_ROW, micOffText, missingDefaults, rereadsStatusOnFocus, tagline, type HomePatch, type Segment,
} from "../../app/renderer/home/copy";
import type { StatusPlatform } from "../../app/shared/ipc";
import { FALLBACK_SHORTCUTS, SHORTCUTS, heldShortcuts, shownShortcuts, type OS, type ShortcutId } from "../../app/shared/shortcuts";
import { PLATFORM_WORDS } from "../../app/shared/words";
import { NEVER_LOOK_DEFAULTS as NEVER_LOOK_BY_OS } from "../../app/shared/never-look";
import { consentPanel } from "../../app/main/remote/prompt-window";
import { keyHintText, statusLine } from "../../app/renderer/command/copy";

// ───── A small model of the page: elements, attributes and text, as home/index.html writes them ─────
interface El { tag: string; attrs: Record<string, string>; children: Node[] }
type Node = El | string;
const VOID = new Set(["meta", "link", "input", "br", "img"]);
const decode = (t: string) => t.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"");

function parse(html: string): El {
  const root: El = { tag: "#root", attrs: {}, children: [] };
  const stack = [root];
  const token = /<!doctype[^>]*>|<\/([a-z0-9]+)\s*>|<([a-z0-9]+)((?:\s+[a-z-]+(?:="[^"]*")?)*)\s*>|([^<]+)/giy;
  let at = 0;
  for (let m = token.exec(html); m; m = token.exec(html)) {
    at = token.lastIndex;
    const top = stack[stack.length - 1];
    if (m[4] !== undefined) top.children.push(decode(m[4]));
    else if (m[1]) {
      if (top.tag !== m[1].toLowerCase()) throw new Error(`</${m[1]}> closes <${top.tag}>`);
      stack.pop();
    } else if (m[2]) {
      const attrs = Object.fromEntries([...m[3].matchAll(/([a-z-]+)(?:="([^"]*)")?/gi)].map(a => [a[1].toLowerCase(), decode(a[2] ?? "")]));
      const el: El = { tag: m[2].toLowerCase(), attrs, children: [] };
      top.children.push(el);
      if (!VOID.has(el.tag)) stack.push(el);
    }
  }
  // Everything was read and every element closed: the model is the whole page.
  if (at !== html.length || stack.length !== 1) throw new Error(`unparsed markup at ${at}`);
  return root;
}

const elements = (n: Node): El[] => (typeof n === "string" ? [] : [n, ...n.children.flatMap(elements)]);
/**
 * home/main.ts's selector forms: `#id`, `[data-shortcut="…"]`, the shortcut toggles `[data-key-held="…"]`,
 * `[data-key-taken="…"]` and `[data-question-keys="…"]`, and `p:has(> [data-shortcut="…"])` (a paragraph whose own child is that chip).
 */
function select(root: El, selector: string): El[] {
  const id = /^#([\w-]+)$/.exec(selector);
  const attr = /^\[(data-shortcut|data-key-held|data-key-taken|data-question-keys)="([\w-]+)"\]$/.exec(selector);
  const has = /^p:has\(> \[data-shortcut="([\w-]+)"\]\)$/.exec(selector);
  if (!id && !attr && !has) throw new Error(`unexpected selector ${selector}`);
  if (has) return elements(root).filter(e => e.tag === "p" && e.children.some(c => typeof c !== "string" && c.attrs["data-shortcut"] === has[1]));
  return elements(root).filter(e => (id ? e.attrs.id === id[1] : e.attrs[attr![1]] === attr![2]));
}
const byId = (root: El, id: string) => {
  const found = select(root, `#${id}`);
  expect(found, id).toHaveLength(1);
  return found[0];
};
/** As home/main.ts's applyPatch: content replaces the children (<kbd>, <code> or text); hidden sets or clears the attribute; attrs are set. */
function apply(root: El, patches: HomePatch[]): El {
  for (const p of patches) {
    const found = select(root, p.selector);
    expect(found.length, p.selector).toBeGreaterThan(0);
    for (const el of found) {
      if (p.content) el.children = p.content.map((s: Segment): Node => (typeof s === "string" ? s : "kbd" in s ? { tag: "kbd", attrs: {}, children: [s.kbd] } : { tag: "code", attrs: {}, children: [s.code] }));
      if (p.hidden === true) el.attrs.hidden = "";
      if (p.hidden === false) delete el.attrs.hidden;
      Object.assign(el.attrs, p.attrs);
    }
  }
  return root;
}
/** Markup with adjacent text joined, so a patched tree compares equal to the page it reproduces. */
const markup = (n: Node): string => (typeof n === "string" ? n
  : `<${n.tag}${Object.entries(n.attrs).map(([k, v]) => (v === "" ? ` ${k}` : ` ${k}="${v}"`)).join("")}>${n.children.map(markup).join("")}</${n.tag}>`);
/** What a person reads in an element: hidden descendants left out, white space collapsed as the browser does. */
const shown = (n: Node): string => (typeof n === "string" ? n : "hidden" in n.attrs ? "" : n.children.map(shown).join(""));
const visible = (el: El) => shown(el).replace(/\s+/g, " ").trim();

const PAGE = readFileSync(new URL("../../app/renderer/home/index.html", import.meta.url), "utf8");
const STYLES = readFileSync(new URL("../../app/renderer/home/styles.css", import.meta.url), "utf8");
const page = () => parse(PAGE);
/** The paragraph or list item an id sits in (the sentence a person reads around it). */
const around = (root: El, id: string): El => {
  const path = (n: El, trail: El[]): El[] | null => {
    if (n.attrs.id === id) return trail;
    for (const c of n.children) if (typeof c !== "string") { const p = path(c, [...trail, c]); if (p) return p; }
    return null;
  };
  const trail = path(root, [])!;
  return [...trail].reverse().find(e => e.tag === "p" || e.tag === "li")!;
};

// ───── Statuses as main builds them on each OS (§4.1 item 12) ─────
const shortcuts = (os: OS) => Object.fromEntries(Object.entries(SHORTCUTS[os]).map(([id, d]) => [id, { label: d.label, keys: d.keys }])) as StatusPlatform["shortcuts"];
const LINUX: StatusPlatform = {
  os: "linux", shortcuts: shortcuts("linux"), dataDir: "~/.config/ember", settingsFile: "~/.config/ember/settings.json",
  auditCopy: "the system journal (journalctl -t ember-audit)", micIndicator: PLATFORM_WORDS.linux.micIndicator, permissionsNote: PLATFORM_WORDS.linux.permissionsNote,
  speakerRejection: true, outputLevel: false, fixLabels: { "enable-accessibility": "Turn on" }, desk: true, autostartNote: null,
};
const WINDOWS: StatusPlatform = {
  os: "win32", shortcuts: shortcuts("win32"), dataDir: "%LOCALAPPDATA%\\ember", settingsFile: "%LOCALAPPDATA%\\ember\\settings.json",
  auditCopy: null, micIndicator: PLATFORM_WORDS.win32.micIndicator, permissionsNote: PLATFORM_WORDS.win32.permissionsNote,
  speakerRejection: false, outputLevel: true, fixLabels: { "open-microphone-settings": "Open Settings", "unblock-helper": "Unblock it" }, desk: false, autostartNote: null,
};
const MAC: StatusPlatform = {
  os: "darwin", shortcuts: shortcuts("darwin"), dataDir: "~/Library/Application Support/ember", settingsFile: "~/Library/Application Support/ember/settings.json",
  auditCopy: null, micIndicator: PLATFORM_WORDS.darwin.micIndicator, permissionsNote: PLATFORM_WORDS.darwin.permissionsNote,
  speakerRejection: false, outputLevel: false, fixLabels: { "open-accessibility-settings": "Open System Settings" }, desk: false,
  autostartNote: "Ember can start when you log in once you allow it in System Settings › General › Login Items.",
};

/** Today's sentences around everything the OS changes (before the port, verbatim). */
const TODAY = {
  "permissions-note": "With the companion on, it reads the window you're working in through the desktop's accessibility service, and for tasks it may take a screenshot of it. App windows on your never-look list and password prompts are never read. The list is in settings, and common password managers are on it already.",
  // What the audit log keeps of each task (its request and how it went) is said, not denied (review #87).
  "data-dir": "On this computer it keeps your settings, logs and a record of every task and action it took, including what you asked for and how it went (kept 30 days), in ~/.config/ember. The rest of your conversation with Ember is kept only while it runs, unless you turn on “Keep my recent conversation” under Conversation: then its latest messages stay on this computer, for you to read, until you turn it off, start a new conversation, sign out or choose Forget everything. If you choose Save projects, Ember encrypts project names, goals and session outcomes on this computer until you choose Forget saved projects or Forget everything. Opening a checkpoint never resumes work. If you save a project workspace, Ember encrypts its selected paths and last completed request and answer on this computer until you forget the workspace. If you give Ember a login, a card or contact details in its Secure Form, it keeps them in its vault on this computer, locked with your computer's keyring, until you forget them, sign out or choose Forget everything. It sends no usage statistics.",
  "mic-indicator": "Ember will keep the microphone open while it runs, listening only for its name (“Ember”, or “Hey Ember”) and “Ember, stop”. That listening happens on this computer: no audio leaves it, and nothing is recorded. After you say “Ember”, what you say next is turned into text on this computer, and only that text is sent to Copilot. After that the microphone stays open for the conversation: what you say next, without its name and also while Ember talks or works, is turned into text and sent too, until you say “That's all” or 30 seconds after everything has gone quiet. Voice settings can turn this off. If you teach Ember your voice, it keeps your voiceprint and keeps refining it from requests it is sure are yours (numbers, never audio), and it keeps the words you correct when it mishears you, on this computer until you forget them. While one of Ember's questions is up, anyone near the computer can answer it out loud, also without its name for a few seconds after it asks; with Voice Match on, only your voice can say yes. To tell its own voice and your speakers apart from you, Ember also listens to what your speakers play (on this computer only), which keeps the sound output from going idle while Ember listens. GNOME shows a microphone icon while Ember listens. Ctrl+Alt+M turns the microphone off and on.",
  "audit-dir": "Every decision and action is also in ~/.config/ember/audit/ and in the system journal (journalctl -t ember-audit).",
} as const;
const CHORD_SENTENCES: Record<ShortcutId, string> = {
  stop: "It asks before acting in an app unless you turn on Interactive, when you agree or later in settings, and then still before anything risky there. It asks before a command it knows is dangerous and before code it can't read. A command it doesn't know runs, and it tells you. Assisted and Autopilot, if you choose them later in settings, ask less. It never lets the AI model type or see passwords. Only in Autopilot, it can fill in a login, a card or contact details from its vault, which the AI model never sees. Ctrl+Alt+X stops everything at once.",
  settings: "Press Ctrl+Alt+E any time to come back here, or click Ember's handle in the bottom-right corner.",
  ask: "Ask Ember anything with Ctrl+Alt+Space.",
  mute: TODAY["mic-indicator"],
  allow: "When Ember asks “May I?”, press Ctrl+Alt+Y to allow or Ctrl+Alt+N for not now; you don't need the mouse. With a screen reader running, Ember also speaks its questions and results, unless you turn that off under Voice.",
  deny: "When Ember asks “May I?”, press Ctrl+Alt+Y to allow or Ctrl+Alt+N for not now; you don't need the mouse. With a screen reader running, Ember also speaks its questions and results, unless you turn that off under Voice.",
};
/**
 * The same chords elsewhere on the page: Home's status panel names the stop chord, and Task activity's callout (hidden
 * until a task waits for an answer, so it reads as nothing) the allow and not-now chords.
 */
const MORE_SENTENCES: Partial<Record<ShortcutId, string[]>> = {
  stop: ["Or press Ctrl+Alt+X to stop everything at once."],
  allow: [""],
  deny: [""],
};
const IDS: ShortcutId[] = ["ask", "stop", "settings", "mute", "allow", "deny"];
const t = "2026-10-22T09:00:00.000Z";

describe("the settings window before a status names an OS", () => {
  it("keeps today's Linux sentences around everything an OS changes", () => {
    const root = page();
    for (const [id, text] of Object.entries(TODAY)) expect(visible(around(root, id)), id).toBe(text);
    expect(byId(root, "autostart-note").attrs).toHaveProperty("hidden");
    expect(visible(byId(root, "autostart-note"))).toBe("");
  });

  it("keeps the empty conversation's composer and shortcut guidance in data-empty", () => {
    expect(byId(page(), "conversation").attrs["data-empty"]).toBe(emptyConversationText());
    // The style sheet writes Linux's hint itself until it shows the attribute instead.
    const content = /\.conversation:empty::before \{ content: ([^;]+);/.exec(STYLES)![1];
    expect([JSON.stringify(emptyConversationText()), "attr(data-empty)"]).toContain(content);
  });

  it("marks every chord chip with its shortcut, each holding today's Linux key caps", () => {
    const root = page();
    const chips = elements(root).filter(e => e.attrs.class === "chord");
    // Allow's and Not now's twice in each place: the question sentence has a twin for each key on its own (D-45b); Comfort
    // & access and Task activity's callout each name them, and Stop is named in the consent list and Home's status panel.
    expect(chips).toHaveLength(13);
    expect(chips.map(c => c.attrs["data-shortcut"]).sort()).toEqual([...IDS, "stop", "allow", "deny", "allow", "deny", "allow", "deny"].sort());
    for (const chip of chips) {
      const id = chip.attrs["data-shortcut"] as ShortcutId;
      expect(chip.children.map(markup).join(""), id).toBe(SHORTCUTS.linux[id].keys.map(k => `<kbd>${k}</kbd>`).join("+"));
    }
    // The sentence each chip sits in reads as it did.
    const sentenceOf = (chip: El) => {
      const all = elements(root).filter(e => (e.tag === "p" || e.tag === "li") && elements(e).includes(chip));
      return visible(all[all.length - 1]);
    };
    for (const chip of chips) { const id = chip.attrs["data-shortcut"] as ShortcutId; expect([CHORD_SENTENCES[id], ...(MORE_SENTENCES[id] ?? [])], id).toContain(sentenceOf(chip)); }
  });

  it("writes today's strings when no OS is given", () => {
    const base = { failing: 0, onboarded: true, phase: "ready", hidden: false, overlay: true };
    expect(tagline(base)).toBe("Beside your cursor. Press Ctrl+Alt+Space to ask anything.");
    expect(micOffText()).toBe("Microphone off (Ctrl+Alt+M to turn on)");
    expect(emptyConversationText()).toBe("No messages yet. Write to Ember below, or press Ctrl+Alt+Space to open Ask Ember.");
    expect(describeEntry({ t, event: "stop", source: "hotkey" })?.what).toBe("Everything stopped (stop shortcut)");
    expect(describeEntry({ t, event: "stop", source: "voice" })?.what).toBe("Everything stopped (“Ember, stop”)");
    expect(entryWords(undefined)).toBe(LINUX_ENTRY_WORDS);
    // The six it had, then the password managers the other OSes' lists have (safety-privacy-r9-3).
    expect([...NEVER_LOOK_DEFAULTS]).toEqual(["keepassxc", "seahorse", "passwords and keys", "1password", "bitwarden", "polkit", "keepass", "lastpass", "dashlane", "enpass", "proton pass", "kwallet", "org.gnome.world.secrets"]);
    expect(missingDefaults(["Bitwarden"])).toEqual(["keepassxc", "seahorse", "passwords and keys", "1password", "polkit", "keepass", "lastpass", "dashlane", "enpass", "proton pass", "kwallet", "org.gnome.world.secrets"]);
  });

  it("names where Stop everything was pressed: the handle's menu or settings", () => {
    expect(describeEntry({ t, event: "stop", source: "menu" })?.what).toBe("Everything stopped (menu)");
    expect(describeEntry({ t, event: "stop", source: "settings" })?.what).toBe("Everything stopped (settings)");
  });

  it("says the organisation's policy change stopped everything, and names no control for a source it doesn't know (cross-review X10)", () => {
    const policy = describeEntry({ t, event: "stop", source: "policy" });
    expect(policy).toEqual({ tag: "Stopped", cls: "no", what: "Everything stopped: your organisation changed Ember's policy" });
    expect(policy?.what).not.toContain("menu");
    // A stop whose source this page doesn't know (a later Ember's, or none) isn't put on a control the user didn't press.
    for (const source of ["remote-console", "something-new", undefined]) expect(describeEntry({ t, event: "stop", source })?.what, String(source)).toBe("Everything stopped");
  });
});

describe("the settings window with Linux's status", () => {
  it("leaves the page exactly as it was (chords, folders, journal hint, consent, login note)", () => {
    expect(markup(apply(page(), homePatches(LINUX)))).toBe(markup(page()));
  });

  it("hides only the journal hint where nothing copies the audit log to the journal", () => {
    const root = apply(page(), homePatches({ ...LINUX, auditCopy: null }));
    expect(visible(around(root, "audit-dir"))).toBe("Every decision and action is also in ~/.config/ember/audit/.");
    const expected = page();
    byId(expected, "journal-hint").attrs.hidden = "";
    expect(markup(root)).toBe(markup(expected));
  });

  it("writes the same lines, tagline and voice text as without an OS", () => {
    const words = entryWords(LINUX);
    expect(words).toEqual(LINUX_ENTRY_WORDS);
    const base = { failing: 0, onboarded: true, phase: "ready", hidden: false, overlay: true };
    expect(tagline(base, LINUX.shortcuts.ask.label)).toBe(tagline(base));
    expect(micOffText(LINUX.shortcuts.mute.label)).toBe(micOffText());
    for (const e of [{ t, event: "stop", source: "hotkey" }, { t, event: "action", kind: "keys", ok: true, value: "super+ctrl+alt+shift+Return", app: "mousepad" }]) {
      expect(describeEntry(e, words)).toEqual(describeEntry(e));
    }
  });
});

describe("the settings window with a Windows or macOS status", () => {
  it("shows Windows' chords, data folder and microphone icon, without the journal or the speakers", () => {
    const root = apply(page(), homePatches(WINDOWS));
    expect(visible(around(root, "data-dir"))).toBe(TODAY["data-dir"].replace("~/.config/ember", "%LOCALAPPDATA%\\ember"));
    expect(visible(around(root, "audit-dir"))).toBe("Every decision and action is also in %LOCALAPPDATA%\\ember\\audit\\.");
    expect(visible(around(root, "mic-indicator"))).toBe("Ember will keep the microphone open while it runs, listening only for its name (“Ember”, or “Hey Ember”) and “Ember, stop”. That listening happens on this computer: no audio leaves it, and nothing is recorded. After you say “Ember”, what you say next is turned into text on this computer, and only that text is sent to Copilot. After that the microphone stays open for the conversation: what you say next, without its name and also while Ember talks or works, is turned into text and sent too, until you say “That's all” or 30 seconds after everything has gone quiet. Voice settings can turn this off. If you teach Ember your voice, it keeps your voiceprint and keeps refining it from requests it is sure are yours (numbers, never audio), and it keeps the words you correct when it mishears you, on this computer until you forget them. While one of Ember's questions is up, anyone near the computer can answer it out loud, also without its name for a few seconds after it asks; with Voice Match on, only your voice can say yes. While a conversation is open, a question is up or a task is at work, Ember also checks how loud your computer's sound is (nothing else, and only on this computer), so a song or a video isn't taken for you. Windows shows a microphone icon in the taskbar while Ember listens. Win+Alt+M turns the microphone off and on.");
    expect(visible(around(root, "permissions-note"))).toBe(TODAY["permissions-note"]);
    for (const id of IDS) for (const chip of select(root, `[data-shortcut="${id}"]`)) expect(chip.children.map(markup).join("")).toBe(`<kbd>Win</kbd>+<kbd>Alt</kbd>+<kbd>${SHORTCUTS.win32[id].keys[2]}</kbd>`);
    expect(visible(around(root, "journal-hint"))).not.toMatch(/journal/);
    expect(byId(root, "speaker-note").attrs).toHaveProperty("hidden");
    expect(byId(root, "autostart-note").attrs).toHaveProperty("hidden");
  });

  it("says per platform where a bare answer needs no name, and for how long (V2-F3; voice-listening-r9-7)", () => {
    const hint = (p: StatusPlatform) => visible(byId(apply(page(), homePatches(p)), "voice-answer-hint"));
    // Linux keeps the page's own words (the speakers' stream tells another sound apart, where PulseAudio's parec is there).
    expect(hint(LINUX)).toBe(visible(byId(page(), "voice-answer-hint")));
    expect(hint(LINUX)).toBe("To answer one of Ember's questions, say “allow” or “not now” in the few seconds after it asks, no name needed, and later “Ember, allow” or “Ember, not now”. Where Ember can't hear what your speakers play (without PulseAudio's parec), a yes always needs its name.");
    expect(hint(WINDOWS)).toBe("To answer one of Ember's questions, say “allow” or “not now” in the few seconds after it asks, no name needed, and later “Ember, allow” or “Ember, not now”.");
    // macOS can't tell whether something else plays, so a nameless yes is never taken there.
    expect(hint(MAC)).toBe("To answer one of Ember's questions, say “Ember, allow”, or “not now” in the few seconds after it asks: Ember can't tell here whether something else is playing, so a yes needs its name.");
  });

  it("shows the Mac's chords, folder, permissions and orange dot, and the login note when there is one", () => {
    const root = apply(page(), homePatches(MAC));
    const chip = select(root, "[data-shortcut=\"stop\"]")[0];
    expect(chip.children.map(markup).join("")).toBe("<kbd>Control</kbd>+<kbd>Shift</kbd>+<kbd>Command</kbd>+<kbd>X</kbd>");
    expect(visible(around(root, "permissions-note"))).toBe(`${TODAY["permissions-note"]} macOS will ask you to allow Accessibility, Screen Recording and Input Monitoring for Ember.`);
    expect(visible(around(root, "data-dir"))).toContain("in ~/Library/Application Support/ember. The rest of your conversation");
    expect(visible(around(root, "audit-dir"))).toBe("Every decision and action is also in ~/Library/Application Support/ember/audit/.");
    expect(visible(around(root, "mic-indicator"))).toMatch(/until you forget them\. While one of Ember's questions is up, anyone near the computer can answer it out loud, also without its name for a few seconds after it asks; with Voice Match on, only your voice can say yes\. macOS shows an orange dot in the menu bar while Ember listens\. Control\+Shift\+Command\+M turns the microphone off and on\.$/);
    expect(visible(byId(root, "autostart-note"))).toBe(MAC.autostartNote);
    expect(byId(root, "autostart-note").attrs).not.toHaveProperty("hidden");
    // Applied again (the window refreshes its status when it comes back), the page is the same.
    expect(markup(apply(root, homePatches(MAC)))).toBe(markup(apply(page(), homePatches(MAC))));
    // The note goes once macOS has the login item.
    expect(byId(apply(root, homePatches({ ...MAC, autostartNote: null })), "autostart-note").attrs).toHaveProperty("hidden");
  });

  it("finds an element for every patch on every OS (the page and the patches name the same ids)", () => {
    for (const p of [LINUX, WINDOWS, MAC, { ...LINUX, auditCopy: null }]) {
      const root = page();
      for (const patch of homePatches(p)) expect(select(root, patch.selector).length, patch.selector).toBeGreaterThan(0);
    }
    for (const id of IDS) expect(select(page(), `[data-shortcut="${id}"]`), id).toHaveLength(id === "allow" || id === "deny" ? 4 : id === "stop" ? 2 : 1);
  });

  it("writes the OS's shortcuts in the tagline, the stop line and the voice line", () => {
    const base = { failing: 0, onboarded: true, phase: "ready", hidden: false, overlay: true };
    expect(tagline(base, WINDOWS.shortcuts.ask.label)).toBe("Beside your cursor. Press Win+Alt+Space to ask anything.");
    expect(tagline(base, MAC.shortcuts.ask.label)).toBe("Beside your cursor. Press Control+Shift+Command+Space to ask anything.");
    expect(micOffText(WINDOWS.shortcuts.mute.label)).toBe("Microphone off (Win+Alt+M to turn on)");
    expect(byId(apply(page(), homePatches(MAC)), "conversation").attrs["data-empty"]).toBe("No messages yet. Write to Ember below, or press Control+Shift+Command+Space to open Ask Ember.");
    // The composer's send key, as each OS names it: never a ⌘ on Linux or Windows (accessibility-visual-7).
    expect(visible(byId(page(), "conversation-send-hint"))).toBe(composerSendHint("linux"));
    expect(visible(byId(apply(page(), homePatches(WINDOWS)), "conversation-send-hint"))).toBe("Up to 2,000 characters. Enter adds a new line. Ctrl+Enter sends.");
    expect(visible(byId(apply(page(), homePatches(MAC)), "conversation-send-hint"))).toBe("Up to 2,000 characters. Enter adds a new line. Command+Enter sends.");
    // The record doesn't keep which chord was pressed (default or fallback, maybe in an earlier run): it names none.
    expect(describeEntry({ t, event: "stop", source: "hotkey" }, entryWords(WINDOWS))?.what).toBe("Everything stopped (stop shortcut)");
    expect(describeEntry({ t, event: "stop", source: "hotkey" }, entryWords(MAC))?.what).toBe("Everything stopped (stop shortcut)");
  });

  it("names keys the way each OS does", () => {
    expect(keyLabel("super+e", "win32")).toBe("Win+E");
    expect(keyLabel("ctrl+shift+Escape", "win32")).toBe("Ctrl+Shift+Esc");
    expect(keyLabel("cmd+s", "darwin")).toBe("Command+S");
    expect(keyLabel("ctrl+alt+shift+cmd+Return", "darwin")).toBe("Control+Option+Shift+Command+Enter");
    expect(describeEntry({ t, event: "action", kind: "keys", ok: true, value: "cmd+s", app: "TextEdit" }, entryWords(MAC))?.what).toBe("Press Command+S in TextEdit");
  });

  it("reads every spelling of a modifier as the OS names it (keys are logged as the model wrote them)", () => {
    expect(keyLabel("control+a", "darwin")).toBe(keyLabel("ctrl+a", "darwin"));
    expect(keyLabel("control+a", "darwin")).toBe("Control+A");
    expect(keyLabel("command+option+s", "darwin")).toBe("Command+Option+S");
    expect(keyLabel("opt+left", "darwin")).toBe("Option+Left");
    expect(keyLabel("super+space", "darwin")).toBe("Command+Space");
    expect(keyLabel("meta+e", "win32")).toBe("Win+E");
    expect(keyLabel("Control+Escape", "win32")).toBe("Ctrl+Esc");
  });

  it("reads the status again when the window comes back only off Linux (§9.8; Linux's read runs gsettings)", () => {
    expect(rereadsStatusOnFocus(undefined)).toBe(false);
    expect(rereadsStatusOnFocus(LINUX)).toBe(false);
    expect(rereadsStatusOnFocus(WINDOWS)).toBe(true);
    expect(rereadsStatusOnFocus(MAC)).toBe(true);
  });

  it("restores each OS's own never-look defaults", () => {
    for (const os of ["linux", "win32", "darwin"] as const) {
      expect(missingDefaults([], os)).toEqual([...NEVER_LOOK_BY_OS[os]]);
      expect(missingDefaults(NEVER_LOOK_BY_OS[os].map(x => x.toUpperCase()), os)).toEqual([]);
    }
  });
});

describe("keyLabel on Linux", () => {
  /** Today's KEY_NAMES (copy.ts before the port), verbatim: every "What Ember did" key line depends on them. */
  const TODAY_NAMES: Record<string, string> = {
    ctrl: "Ctrl", control: "Ctrl", alt: "Alt", shift: "Shift", super: "Super", meta: "Super", return: "Enter", enter: "Enter",
    escape: "Esc", esc: "Esc", backspace: "Backspace", delete: "Delete", tab: "Tab", space: "Space", up: "Up", down: "Down",
    left: "Left", right: "Right", home: "Home", end: "End", pageup: "Page Up", page_up: "Page Up", prior: "Page Up",
    pagedown: "Page Down", page_down: "Page Down", next: "Page Down", insert: "Insert",
  };

  it("names every key as before, with or without the OS given", () => {
    expect(Object.keys(TODAY_NAMES)).toHaveLength(27);
    for (const [key, name] of Object.entries(TODAY_NAMES)) {
      for (const spelling of [key, key.toUpperCase(), key[0].toUpperCase() + key.slice(1)]) {
        expect(keyLabel(spelling), spelling).toBe(name);
        expect(keyLabel(spelling, "linux"), spelling).toBe(name);
      }
    }
    const all = Object.keys(TODAY_NAMES).join("+");
    expect(keyLabel(all, "linux")).toBe(Object.values(TODAY_NAMES).join("+"));
    expect(keyLabel("ctrl+alt+s")).toBe("Ctrl+Alt+S");
    expect(keyLabel("shift+F10", "linux")).toBe("Shift+F10");
    expect(keyLabel("Super_L+cmd", "linux")).toBe("Super_L+cmd");
  });

  it("keeps the non-modifier names on every OS", () => {
    const modifiers = new Set(["ctrl", "control", "alt", "shift", "super", "meta"]);
    for (const os of ["win32", "darwin"] as const) {
      for (const [key, name] of Object.entries(TODAY_NAMES)) if (!modifiers.has(key)) expect(keyLabel(key, os), `${os} ${key}`).toBe(name);
    }
  });
});

describe("the pieces of the OS's markup", () => {
  it("writes a chord's key caps with plus signs between them", () => {
    expect(chordSegments(["Ctrl", "Alt", "X"])).toEqual([{ kbd: "Ctrl" }, "+", { kbd: "Alt" }, "+", { kbd: "X" }]);
    expect(chordSegments(["F1"])).toEqual([{ kbd: "F1" }]);
  });

  it("puts the audit folder inside the data folder with the OS's separator", () => {
    expect(auditDirLabel({ os: "linux", dataDir: "~/.config/ember" })).toBe("~/.config/ember/audit/");
    expect(auditDirLabel({ os: "win32", dataDir: "D:\\Profiles\\ana\\ember\\" })).toBe("D:\\Profiles\\ana\\ember\\audit\\");
    expect(auditDirLabel({ os: "darwin", dataDir: "~/Library/Application Support/ember/" })).toBe("~/Library/Application Support/ember/audit/");
  });

  it("shows a command in brackets at the end of the journal hint as code", () => {
    expect(auditCopySegments("the system journal (journalctl -t ember-audit)")).toEqual([" and in the system journal (", { code: "journalctl -t ember-audit" }, ")"]);
    expect(auditCopySegments("the event log")).toEqual([" and in the event log"]);
  });
});

// ───── SSH, WSL and commands: each OS's stop chord in the new words (critique integration-22) ─────

describe("the stop chord in the SSH, WSL and commands words, per OS", () => {
  const OSES: OS[] = ["linux", "win32", "darwin"];

  it("writes each OS's own chord into the commands and SSH consent cards before they are hashed", () => {
    const hashes = new Set<string>();
    for (const os of OSES) {
      const stop = SHORTCUTS[os].stop.label;
      const commands = consentPanel({ feature: "commands", os, target: "local", targetLabel: "This computer" });
      expect(commands.body[0]).toContain(` ${stop} stops everything at once; what a command already changed stays changed.`);
      const ssh = consentPanel({ feature: "ssh", os, target: "ssh:build-01", targetLabel: "build-01", ssh: { login: "deploy", hostname: "build-01", port: 22, jump: [], desktop: "headless" } });
      expect(ssh.body[3]).toContain(`stops when you disconnect, quit Ember or press ${stop}. If the connection drops`);
      for (const other of OSES.filter(o => o !== os)) expect(JSON.stringify([commands, ssh])).not.toContain(SHORTCUTS[other].stop.label);
      hashes.add(commands.sha256);
    }
    // Each OS's card is its own text, so its own hash.
    expect(hashes.size).toBe(3);
    expect(consentPanel({ feature: "wsl", os: "win32", target: "wsl:Ubuntu", targetLabel: "Ubuntu (WSL)" }).body.join(" ")).not.toMatch(/\+X/);
  });

  it("writes each OS's approve keys in the command card's key hint", () => {
    expect(keyHintText("linux")).toBe("Ctrl+Alt+Y allow · Ctrl+Alt+N not now");
    expect(keyHintText("win32")).toBe("Win+Alt+Y allow · Win+Alt+N not now");
    expect(keyHintText("darwin")).toBe("Control+Shift+Command+Y allow · Control+Shift+Command+N not now");
  });

  it("names no chord when the kill switch stopped a command, on any OS: it may not have been the chord, nor Ember's (cross-review X5)", () => {
    for (const os of OSES) {
      const line = statusLine({ code: null, signal: null, ended: "killswitch", ms: 2000 }, { label: "build-01", os });
      expect(line).toBe("Stopped with everything else after 2\u00a0s. What it already changed stays.");
      expect(line).not.toContain(SHORTCUTS[os].stop.label);
    }
  });
});

describe("Computers and Commands before the targets runtime answers", () => {
  it("keep both sections and their links hidden, so the window looks as it did", () => {
    const root = page();
    for (const id of ["computers", "commands", "jump-computers", "jump-commands"]) expect(byId(root, id).attrs, id).toHaveProperty("hidden");
    expect(byId(root, "computers-h").attrs.tabindex).toBe("-1");
    expect(byId(root, "commands-h").attrs.tabindex).toBe("-1");
    // The onboarding line sits in "Before Ember starts" (new users only), with no chord for the OS patches to change.
    const plug = elements(byId(root, "welcome")).filter(e => e.attrs["data-icon"] === "plug");
    expect(plug).toHaveLength(1);
    expect(visible(plug[0])).toBe("Other computers and commands are off until you turn them on: Ember can work on computers you reach over SSH, and run commands in its own window. Each asks you before it turns on, except commands on this computer, which have their own switch here.");
    expect(elements(plug[0]).some(e => e.attrs.class === "chord")).toBe(false);
    // WSL is named on Windows only (review #221).
    const win = apply(page(), homePatches(WINDOWS));
    const winPlug = elements(byId(win, "welcome")).filter(e => e.attrs["data-icon"] === "plug")[0];
    expect(visible(winPlug)).toBe("Other computers and commands are off until you turn them on: Ember can work in WSL, on computers you reach over SSH, and run commands in its own window. Each asks you before it turns on, except commands on this computer, which have their own switch here.");
    for (const os of [MAC, LINUX]) expect(visible(byId(apply(page(), homePatches(os)), "welcome")), os.os).not.toMatch(/WSL/);
  });
});

describe("a voice control the organisation manages", () => {
  /** Element.closest for MANAGED_ROW's forms (a tag, or a class), on the page model: the element itself, then up. */
  const closest = (root: El, id: string, selector: string): El | null => {
    const trail = (n: El, up: El[]): El[] | null => {
      if (n.attrs.id === id) return [...up, n];
      for (const c of n.children) if (typeof c !== "string") { const t = trail(c, [...up, n]); if (t) return t; }
      return null;
    };
    const is = (e: El, one: string) => (one.startsWith(".") ? (e.attrs.class ?? "").split(/\s+/).includes(one.slice(1)) : e.tag === one);
    return [...trail(root, [])!].reverse().find(e => selector.split(",").some(one => is(e, one.trim()))) ?? null;
  };

  it.each([["wake", "Listen for “Hey Ember”"], ["speak", "Speak replies, questions and results out loud"]])(
    "dims its whole row, its words included: %s (review #55)", (id, words) => {
      const row = closest(page(), id, MANAGED_ROW);
      expect(row && visible(row)).toContain(words);
    });
});

describe("the settings window names the chord Ember holds: its fallback, or none (D-45b)", () => {
  /** A status as main builds it once registration has run, `taken` being what another app holds. */
  const held = (base: StatusPlatform, taken: string[]): StatusPlatform =>
    ({ ...base, shortcuts: shownShortcuts(SHORTCUTS[base.os], heldShortcuts(SHORTCUTS[base.os], FALLBACK_SHORTCUTS[base.os], taken)) });
  const base = { failing: 0, onboarded: true, phase: "ready", hidden: false, overlay: true };
  const sentence = (root: El, id: ShortcutId) => {
    const chip = select(root, `[data-shortcut="${id}"]`)[0];
    const all = elements(root).filter(e => (e.tag === "p" || e.tag === "li") && elements(e).includes(chip));
    return visible(all[all.length - 1]);
  };
  /** Every sentence a person reads in the page, hidden ones left out. */
  const readable = (root: El) => elements(root).filter(e => e.tag === "p" || e.tag === "li").map(visible).filter(Boolean);

  it("shows a fallback's key caps and label wherever the default was", () => {
    const st = held(LINUX, ["Control+Alt+Space", "Control+Alt+X"]);
    expect(st.shortcuts.ask).toEqual({ label: "Ctrl+Alt+Shift+Space", keys: ["Ctrl", "Alt", "Shift", "Space"] });
    const root = apply(page(), homePatches(st));
    expect(sentence(root, "ask")).toBe("Ask Ember anything with Ctrl+Alt+Shift+Space.");
    expect(sentence(root, "stop")).toBe("Or press Ctrl+Alt+Shift+X to stop everything at once.");
    expect(tagline(base, st.shortcuts.ask.label)).toBe("Beside your cursor. Press Ctrl+Alt+Shift+Space to ask anything.");
    expect(byId(root, "conversation").attrs["data-empty"]).toBe("No messages yet. Write to Ember below, or press Ctrl+Alt+Shift+Space to open Ask Ember.");
    // A stop pressed with Ctrl+Alt+X (in this run or an earlier one) isn't renamed by the fallback Ember holds now.
    expect(describeEntry({ t, event: "stop", source: "hotkey" }, entryWords(st))?.what).toBe("Everything stopped (stop shortcut)");
    // No sentence for a key Ember doesn't have.
    for (const line of readable(root)) expect(line).not.toMatch(/another app has/i);
  });

  it("names no chord for a shortcut Ember holds by neither chord, and says how to do it instead", () => {
    const all = Object.values(SHORTCUTS.win32).flatMap(d => [d.accel, FALLBACK_SHORTCUTS.win32[IDS.find(i => SHORTCUTS.win32[i] === d)!].accel]);
    const st = held(WINDOWS, all);
    expect(st.shortcuts.ask).toEqual({ label: "", keys: ["Win", "Alt", "Space"], taken: true });
    const root = apply(page(), homePatches(st));
    const text = readable(root).join("\n");
    expect(text).not.toMatch(/Win\+Alt/);
    expect(text).toContain("Stop everything, in Ember's handle menu and in settings, stops everything at once.");
    expect(text).toContain("Open Ember again from the Start menu any time to come back here, or click Ember's handle.");
    expect(text).toContain("Another app has Ember's ask shortcut: ask with Ask Ember… on Home, or from Ember's handle.");
    expect(text).toContain("Another app has the stop shortcut: use Stop everything, here or in Ember's handle menu.");
    expect(text).toContain("Mute microphone, in Ember's handle menu, turns the microphone off and on.");
    expect(text).toContain("When Ember asks “May I?”, answer in its bubble: another app has the keys for Allow and Not now.");
    // The button is "Ask Ember…", and naming it calls Ember: its place, not a name it doesn't have (voice-listening-x6-4).
    expect(tagline(base, st.shortcuts.ask.label)).toBe("Beside your cursor. Ask anything with the button below.");
    expect(byId(root, "conversation").attrs["data-empty"]).toBe("No messages yet. Write to Ember below, or use Ask Ember… at the top of Home.");
    expect(micOffText(st.shortcuts.mute.label)).toBe("Microphone off");
    expect(describeEntry({ t, event: "stop", source: "hotkey" }, entryWords(st))?.what).toBe("Everything stopped (stop shortcut)");
    // Each OS's own way back, and the page as it was once Ember holds them again.
    expect(readable(apply(page(), homePatches(held(MAC, Object.values(SHORTCUTS.darwin).map(d => d.accel).concat(Object.values(FALLBACK_SHORTCUTS.darwin).map(d => d.accel)))))).join("\n"))
      .toContain("Open Ember again from Applications any time to come back here, or click Ember's handle.");
    expect(markup(apply(root, homePatches(held(LINUX, []))))).toBe(markup(page()));
  });

  describe("the question keys, each on its own (Allow and Not now)", () => {
    const question = (taken: string[]) => readable(apply(page(), homePatches(held(LINUX, taken)))).filter(l => l.includes("May I?"));
    const SR = " With a screen reader running, Ember also speaks its questions and results, unless you turn that off under Voice.";

    it("names both while Ember holds both, by the chords it holds", () => {
      expect(question([])).toEqual([CHORD_SENTENCES.allow]);
      expect(question(["Control+Alt+Y"])).toEqual([`When Ember asks “May I?”, press Ctrl+Alt+Shift+Y to allow or Ctrl+Alt+N for not now; you don't need the mouse.${SR}`]);
    });

    it("keeps the key Ember still holds when another app has the other, and says to answer that one in the bubble", () => {
      expect(question(["Control+Alt+N", "Control+Alt+Shift+N"])).toEqual([
        `When Ember asks “May I?”, press Ctrl+Alt+Y to allow; another app has the key for Not now, so answer that in its bubble.${SR}`]);
      expect(question(["Control+Alt+Y", "Control+Alt+Shift+Y", "Control+Alt+N"])).toEqual([
        `When Ember asks “May I?”, press Ctrl+Alt+Shift+N for not now; another app has the key for Allow, so answer that in its bubble.${SR}`]);
    });

    it("answers in the bubble only while Ember holds neither", () => {
      expect(question(["Control+Alt+Y", "Control+Alt+Shift+Y", "Control+Alt+N", "Control+Alt+Shift+N"])).toEqual([
        `When Ember asks “May I?”, answer in its bubble: another app has the keys for Allow and Not now.${SR}`]);
    });
  });
});
