/** Linux's SystemPlatform (platform/linux/system.ts, design §3): every row is today's call with today's arguments. */

import { afterEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const fakes = vi.hoisted(() => ({ execFile: vi.fn(), spawn: vi.fn() }));
vi.mock("node:child_process", async importOriginal => ({ ...(await importOriginal<typeof import("node:child_process")>()), execFile: fakes.execFile, spawn: fakes.spawn }));

import { linuxSystem, type LinuxSystemIO } from "../../app/main/platform/linux/system";
import { accessibilityProbe, linuxEnvironment, type ExecAsync, type ExecSync } from "../../app/main/platform/linux/environment";
import { linuxDoctorProbes } from "../../app/main/platform/linux/doctor-probes";
import type { PlatformDeps } from "../../app/main/platform/types";
import { SETTINGS, findApp, hasBuiltInShell, isTerminalApp, listApps, programsOf, type DesktopApp } from "../../app/main/hands/system";
import { ADMIN_POLICY_FILE, AdminPolicySchema, loadAdminPolicy } from "../../app/main/admin";
import { autostartEntry, launchCommand } from "../../app/main/autostart";
import { journalAvailable, journalSink } from "../../app/main/policy/audit";
import { isSecurityWindow } from "../../app/main/policy/policy";
import { CLIPBOARD_FORMATS } from "../../app/main/agent/clipboard-formats";
import { NEVER_LOOK_DEFAULTS } from "../../app/shared/never-look";
import { KEYS, SHORTCUTS } from "../../app/shared/shortcuts";
import { PLATFORM_WORDS } from "../../app/shared/words";
import { KillSwitch } from "../../app/main/agent/killswitch";

/** Electron's screen throws on any property access before ready; app.getPath must not be called while composing. */
const throwing = new Proxy({}, { get: (_t, key) => { throw new Error(`screen.${String(key)} touched while composing`); } });
const deps = (over: Partial<PlatformDeps> = {}, a11y = false): PlatformDeps => ({
  electron: {
    app: {
      isPackaged: false, getPath: () => { throw new Error("app.getPath called while composing"); }, getAppPath: () => "/repo", getVersion: () => "0.0.0",
      isAccessibilitySupportEnabled: () => a11y, setLoginItemSettings: () => undefined, getLoginItemSettings: () => ({ openAtLogin: false }), focus: () => undefined,
    },
    screen: throwing as never, desktopCapturer: throwing as never, systemPreferences: { getAnimationSettings: () => ({ prefersReducedMotion: false }) },
    shell: { openExternal: async () => undefined }, powerMonitor: throwing as never, browserWindow: throwing as never,
  },
  packaged: false, execPath: "/repo/node_modules/electron/dist/electron", appPath: "/repo", resourcesPath: "/repo/resources", env: { PATH: "/usr/bin:/bin" },
  ...over,
});
/** An exec fake answering by the command line. */
const execFake = (answers: Record<string, string | Error>) => {
  const calls: { cmd: string; args: string[]; opts: unknown }[] = [];
  const exec: ExecSync = (cmd, args, opts) => {
    calls.push({ cmd, args, opts });
    const a = answers[[cmd, ...args].join(" ")];
    if (a === undefined || a instanceof Error) throw a ?? new Error(`${cmd}: not found`);
    return a;
  };
  return { exec, calls };
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ember-linux-system-"));

afterEach(() => { vi.clearAllMocks(); });

describe("composing Linux's SystemPlatform", () => {
  it("touches nothing of Electron's (screen throws before ready, app.getPath isn't safe yet)", () => {
    expect(() => linuxSystem(deps())).not.toThrow();
  });

  it("is Linux's words, shortcuts and key conventions", () => {
    const s = linuxSystem(deps());
    expect(s.os).toBe("linux");
    expect(s.words).toBe(PLATFORM_WORDS.linux);
    expect(s.shortcuts).toBe(SHORTCUTS.linux);
    expect(s.keys).toBe(KEYS.linux);
    expect(s.chromiumSwitches).toEqual(["enable-speech-dispatcher"]);
    expect(s.spawnDefaults).toEqual({});
    expect(s.ghCliPath()).toBeNull();
  });
});

describe("paths", () => {
  it("are today's: ~/.config/ember, the linux-x64 runtime, the real folder's name and no rename retries", () => {
    const p = linuxSystem(deps({ env: { PATH: "/usr/bin:/bin", HOME: "/home/u" } })).paths;
    // Built with path.join, as main.ts always did: the exact string on Linux, backslashes when this suite runs on Windows.
    expect(p.userData("/home/u/.config", "/home/u")).toBe(path.join("/home/u/.config", "ember"));
    expect([p.runtimeId, p.runtimeExe]).toEqual(["linux-x64", "copilot-runtime"]);
    expect(p.dataDirLabel("/home/u/.config/ember")).toBe("~/.config/ember");
    expect(p.dataDirLabel("/home/u/.config/ember", "settings.json")).toBe("~/.config/ember/settings.json");
    // Moved elsewhere (EMBER_USER_DATA): the folder it really uses, so About names the file it reads (UI audit #15).
    expect(p.dataDirLabel("/tmp/anything", "settings.json")).toBe("/tmp/anything/settings.json");
    expect(p.renameRetries).toBe(0);
  });

  it("keep the coding runtime's state beside the data folder, in the XDG state folder, never inside the data folder (docs/CODING-APP.md §3)", () => {
    const p = linuxSystem(deps({ env: { PATH: "/usr/bin:/bin", HOME: "/home/u" } })).paths;
    const own = path.join("/home/u/.config", "ember");
    expect(p.codeState(own, "/home/u/.config", "/home/u")).toBe(path.join("/home/u", ".local", "state", "ember-code"));
    const xdg = linuxSystem(deps({ env: { PATH: "/usr/bin:/bin", HOME: "/home/u", XDG_STATE_HOME: "/srv/state" } })).paths;
    expect(xdg.codeState(own, "/home/u/.config", "/home/u")).toBe(path.join("/srv/state", "ember-code"));
    // A relative XDG_STATE_HOME is ignored, as the specification says.
    const relative = linuxSystem(deps({ env: { PATH: "/usr/bin:/bin", HOME: "/home/u", XDG_STATE_HOME: "state" } })).paths;
    expect(relative.codeState(own, "/home/u/.config", "/home/u")).toBe(path.join("/home/u", ".local", "state", "ember-code"));
    // A data folder EMBER_USER_DATA moved keeps its coding state beside it.
    expect(p.codeState("/tmp/x/profile", "/home/u/.config", "/home/u")).toBe("/tmp/x/profile-code");
  });
});

describe("apps", () => {
  it("list the XDG desktop files listApps finds, from the platform's environment", () => {
    const data = tmp();
    fs.mkdirSync(path.join(data, "applications"));
    fs.writeFileSync(path.join(data, "applications", "org.example.Notes.desktop"), "[Desktop Entry]\nType=Application\nName=Notes\nExec=notes %U\n");
    const env = { XDG_DATA_HOME: data, XDG_DATA_DIRS: path.join(data, "none") };
    expect(linuxSystem(deps({ env })).apps.list()).toEqual(listApps(env));
    expect(linuxSystem(deps({ env })).apps.list().map(a => a.id)).toEqual(["org.example.Notes"]);
  });

  it("find, check and name apps with hands/system.ts's functions", () => {
    const apps = linuxSystem(deps()).apps;
    const sample: DesktopApp[] = [
      { id: "org.gnome.Terminal", name: "Terminal", file: "", keywords: [], exec: "gnome-terminal" },
      { id: "org.gnome.gedit", name: "Text Editor", file: "", keywords: ["text editor"], exec: "gedit %U", generic: "text editor" },
      { id: "emacs", name: "Emacs", file: "", keywords: [], exec: "emacs %F" },
    ];
    for (const q of ["terminal", "text editor", "emacs", "nothing"]) expect(apps.find(sample, q)).toBe(findApp(sample, q));
    for (const a of sample) {
      expect(apps.isTerminalApp(a), a.id).toBe(isTerminalApp(a));
      expect(apps.hasBuiltInShell(a), a.id).toBe(hasBuiltInShell(a));
      expect(apps.programsOf(a), a.id).toEqual(programsOf(a));
    }
    expect(apps.appKey("Gedit")).toBe("gedit");
    expect(apps.appKey("NOTEPAD.EXE")).toBe("notepad.exe");
  });

  it("launch through launchApp: terminals refused at once, others with gtk-launch from the home folder", () => {
    const apps = linuxSystem(deps()).apps;
    expect(() => apps.launch({ id: "xterm", name: "XTerm", file: "", keywords: [], exec: "xterm" })).toThrow("Ember doesn't run terminals, on its desk or anywhere else");
    fakes.spawn.mockReturnValue(Object.assign(new EventEmitter(), { unref: vi.fn() }));
    apps.launch({ id: "org.gnome.gedit", name: "Text Editor", file: "", keywords: [], exec: "gedit %U" });
    expect(fakes.spawn).toHaveBeenCalledWith("gtk-launch", ["org.gnome.gedit"], expect.objectContaining({ cwd: os.homedir(), detached: true }));
  });
});

describe("settings", () => {
  it("offer all six GNOME settings and change them with gsettings, read back", async () => {
    const s = linuxSystem(deps()).settings;
    expect(s.available).toBe(SETTINGS);
    const values: Record<string, string> = { "night-light-enabled": "false" };
    fakes.execFile.mockImplementation((_cmd: string, args: string[], _o: unknown, cb: (e: Error | null, out: string, err: string) => void) => {
      if (args[0] === "set") values[args[2]] = args[3];
      cb(null, args[0] === "get" ? values[args[2]] : "", "");
    });
    expect(await s.change("night_light", "on")).toEqual({ before: "false", after: "true" });
    // (The setup check's background look for pyatspi, started as the platform is made, is its own test's: rp-1.)
    expect(fakes.execFile.mock.calls.filter(c => c[0] === "gsettings" && !c[1].includes("toolkit-accessibility")).map(c => [c[0], ...c[1]].join(" "))).toEqual([
      "gsettings writable org.gnome.settings-daemon.plugins.color night-light-enabled",
      "gsettings get org.gnome.settings-daemon.plugins.color night-light-enabled",
      "gsettings set org.gnome.settings-daemon.plugins.color night-light-enabled true",
      "gsettings get org.gnome.settings-daemon.plugins.color night-light-enabled",
    ]);
  });
});

describe("the administrator's policy", () => {
  it("lives in /etc/ember/policy.json and loads as loadAdminPolicy always has", () => {
    const a = linuxSystem(deps()).adminPolicy;
    expect(a.location).toBe(ADMIN_POLICY_FILE);
    expect(a.load()).toEqual(loadAdminPolicy());
    const f = path.join(tmp(), "policy.json");
    fs.writeFileSync(f, JSON.stringify({ confirmEveryAction: true }));
    // EMBER_ADMIN_POLICY (development): today's loader, without the root-owner check.
    expect(a.load(f)).toEqual({ policy: AdminPolicySchema.parse({ confirmEveryAction: true }), source: f });
  });

  it("reads the provider key from its key file, else EMBER_PROVIDER_API_KEY", () => {
    const f = path.join(tmp(), "key");
    fs.writeFileSync(f, " sk-test \n");
    expect(linuxSystem(deps()).adminPolicy.providerApiKey({ type: "openai", baseUrl: "https://ai.example.org", apiKeyFile: f })).toBe("sk-test");
  });
});

describe("autostart", () => {
  it("writes and removes the XDG autostart entry for this Ember, and knows an --autostart start", () => {
    const config = tmp();
    const d = deps({ env: { XDG_CONFIG_HOME: config } });
    const a = linuxSystem(d).autostart;
    const file = path.join(config, "autostart", "ember.desktop");
    expect(a.sync(true)).toBe(true);
    expect(fs.readFileSync(file, "utf8")).toBe(autostartEntry(launchCommand({ packaged: false, execPath: d.execPath, appPath: d.appPath, env: d.env })));
    expect(a.sync(true)).toBe(false);
    expect(a.sync(false)).toBe(true);
    expect(fs.existsSync(file)).toBe(false);
    expect(a.launchedAtLogin(["/usr/bin/ember", "--autostart"])).toBe(true);
    expect(a.launchedAtLogin(["/usr/bin/ember"])).toBe(false);
    expect(a.note()).toBeNull();
  });
});

describe("the audit copy", () => {
  it("goes to the journal through journalSink, and the settings window names it only when there is one", () => {
    const both = (p: string) => p === "/usr/bin/systemd-cat" || p === "/run/systemd/journal/stdout";
    expect(linuxSystem(deps(), { exists: both }).auditCopy()).toBe("the system journal (journalctl -t ember-audit)");
    expect(linuxSystem(deps(), { exists: p => p === "/bin/systemd-cat" }).auditCopy()).toBeNull();
    expect(linuxSystem(deps(), { exists: () => false }).auditCopy()).toBeNull();
    expect(linuxSystem(deps()).auditSink(() => undefined) === undefined).toBe(journalSink() === undefined);
  });

  it("journalAvailable needs both systemd-cat and the journal's socket", () => {
    expect(journalAvailable(p => p === "/bin/systemd-cat" || p === "/run/systemd/journal/stdout")).toBe(true);
    expect(journalAvailable(p => p === "/run/systemd/journal/stdout")).toBe(false);
    expect(journalAvailable(p => p === "/usr/bin/systemd-cat")).toBe(false);
  });
});

describe("which", () => {
  it("searches PATH (default /usr/bin:/bin) for an executable", () => {
    const sh = linuxSystem(deps({ env: {} })).which("sh");
    if (process.platform !== "win32") expect(sh === "/usr/bin/sh" || sh === "/bin/sh").toBe(true);
    expect(linuxSystem(deps({ env: { PATH: tmp() } })).which("sh")).toBeNull();
  });
});

describe("the setup-check inputs", () => {
  const RELEASE = 'ID="rhel"\nVERSION_ID="8.4"\n';
  // EMBER_PYTHON pins the interpreter (pickPython prefers /usr/libexec/platform-python where it exists, as on RHEL 8).
  const env = { DISPLAY: ":0", XDG_SESSION_TYPE: "x11", PATH: "/usr/bin", EMBER_PYTHON: "python3" };
  const versions = { electron: "44.5.0", chrome: "152", node: "24.21.0" };

  it("are main.ts's readEnvironment construction, field by field", async () => {
    const { exec } = execFake({ "gsettings get org.gnome.desktop.interface toolkit-accessibility": "true\n", "python3 -c import pyatspi": "" });
    const read = linuxEnvironment({ env, platform: "linux", arch: "x64", versions, exec, run: async (cmd, args, opts) => exec(cmd, args, opts), readFile: () => RELEASE, report: () => ({ header: { glibcVersionRuntime: "2.28" } }), now: () => 0 });
    const windows = {} as never;
    // Today's construction (main.ts:141-156), with the same inputs.
    const today = {
      env, osRelease: RELEASE, glibc: "2.28", versions, platform: "linux", arch: "x64",
      accessibility: { enabled: true, pyatspi: true }, x11: true, shortcutsTaken: ["Control+Alt+X"],
    };
    await read.again();
    expect(read({ windows, shortcutsTaken: ["Control+Alt+X"] })).toEqual(today);
  });

  it("know the X display's state only once Ember has tried it (as x11Reachable did)", () => {
    const { exec } = execFake({});
    const read = (e: NodeJS.ProcessEnv) => linuxEnvironment({ env: e, platform: "linux", exec, readFile: () => "", report: () => undefined });
    expect(read(env)({ windows: undefined }).x11).toBeUndefined();
    expect(read(env)({ windows: null }).x11).toBe(false);
    expect(read(env)({ windows: {} as never }).x11).toBe(true);
    expect(read({})({ windows: null }).x11).toBeUndefined();
    expect(read(env)({ windows: null }).osRelease).toBe("");
    expect(read(env)({ windows: null }).glibc).toBeNull();
  });

  it("checks accessibility asynchronously and retries missing bindings every 30 seconds or on Check again (rp-1)", async () => {
    let t = 0;
    const fake = execFake({ "gsettings get org.gnome.desktop.interface toolkit-accessibility": "false\n" });
    const run: ExecAsync = async (cmd, args, opts) => fake.exec(cmd, args, opts);
    const probe = accessibilityProbe({ env: { EMBER_PYTHON: "/opt/py" }, exec: fake.exec, run, now: () => t });
    expect(probe()).toEqual({ enabled: null, pyatspi: null, checking: true });
    await probe.again();
    expect(probe()).toEqual({ enabled: false, pyatspi: false });
    expect(fake.calls).toEqual([
      { cmd: "gsettings", args: ["get", "org.gnome.desktop.interface", "toolkit-accessibility"], opts: { timeout: 2000 } },
      { cmd: "/opt/py", args: ["-c", "import pyatspi"], opts: { timeout: 5000 } },
    ]);
    t = 20_000;
    probe();
    expect(fake.calls.filter(c => c.cmd === "/opt/py")).toHaveLength(1);
    t = 30_001;
    probe();
    await probe.again();
    expect(fake.calls.filter(c => c.cmd === "/opt/py")).toHaveLength(2);
    t = 30_002;
    await probe.again();
    expect(fake.calls.filter(c => c.cmd === "/opt/py")).toHaveLength(3);
    const found = execFake({ "python3 -c import pyatspi": "" });
    const once = accessibilityProbe({ env: { EMBER_PYTHON: "python3" }, run: async (cmd, args, opts) => found.exec(cmd, args, opts), now: () => t });
    await once.again();
    expect(once()).toEqual({ enabled: null, pyatspi: true });
    t += 100_000;
    once();
    await once.again();
    expect(found.calls.filter(c => c.cmd === "python3")).toHaveLength(1);
  });

  it("never makes a status read wait on a pyatspi import that hangs once the first answer is in (rp-1)", async () => {
    let t = 0;
    const fake = execFake({ "gsettings get org.gnome.desktop.interface toolkit-accessibility": "true\n" });
    const asked: string[] = [];
    const settles: ((found: boolean) => void)[] = [];
    const run: ExecAsync = (cmd, args) => {
      if (cmd === "gsettings") return Promise.resolve("true\n");
      asked.push([cmd, ...args].join(" "));
      return new Promise<void>((resolve, reject) => { settles.push(found => (found ? resolve() : reject(new Error("No module named 'pyatspi'")))); });
    };
    const probe = accessibilityProbe({ env: { EMBER_PYTHON: "/opt/py" }, exec: fake.exec, run, now: () => t });
    // Asked as Ember starts, in the background: usually answered before the first read.
    await Promise.resolve();
    expect(asked).toEqual(["/opt/py -c import pyatspi"]);
    await Promise.resolve();
    settles[0](false);
    for (let i = 0; i < 8; i++) await Promise.resolve();
    expect(probe()).toEqual({ enabled: true, pyatspi: false });
    // While it is missing it is asked again every 30 s, never on the main thread: a read returns what is known now.
    t = 30_001;
    expect(probe().pyatspi).toBe(false);
    await Promise.resolve();
    expect(asked).toHaveLength(2);
    t = 60_002;
    // (Still hanging: not asked a third time meanwhile.)
    expect(probe().pyatspi).toBe(false);
    expect(asked).toHaveLength(2);
    expect(fake.calls.filter(c => c.cmd === "/opt/py")).toHaveLength(0);
    settles[1](true);
    await probe.again();
    expect(probe().pyatspi).toBe(true);
  });

  it("looks for pyatspi in the background when the user checks again, and never imports it in the read (reliability-performance-r2)", async () => {
    const fake = execFake({ "gsettings get org.gnome.desktop.interface toolkit-accessibility": "true\n" });
    const asked: string[] = [];
    const settles: ((found: boolean) => void)[] = [];
    const run: ExecAsync = (cmd, args) => {
      if (cmd === "gsettings") return Promise.resolve("true\n");
      asked.push([cmd, ...args].join(" "));
      return new Promise<void>((resolve, reject) => { settles.push(found => (found ? resolve() : reject(new Error("No module named 'pyatspi'")))); });
    };
    const probe = accessibilityProbe({ env: { EMBER_PYTHON: "/opt/py" }, exec: fake.exec, run, now: () => 1000 });
    await Promise.resolve();
    settles[0](false);
    for (let i = 0; i < 8; i++) await Promise.resolve();
    // Check again's own read returns at once with what is known: no import on the main thread (it hung for 5 s).
    expect(probe(true)).toEqual({ enabled: true, pyatspi: false });
    expect(fake.calls.filter(c => c.cmd === "/opt/py")).toHaveLength(0);
    // Its look runs in the background, a second press joins it, and the check waits for that answer, off the main thread.
    let answered = false;
    const looked = probe.again().then(() => { answered = true; });
    void probe.again();
    await Promise.resolve();
    expect(asked).toEqual(["/opt/py -c import pyatspi", "/opt/py -c import pyatspi"]);
    await Promise.resolve();
    expect(answered).toBe(false);
    settles[1](true);
    await looked;
    expect(probe(true).pyatspi).toBe(true);
    // Once pyatspi is there, checking again has nothing to wait for.
    await probe.again();
    expect(asked).toHaveLength(2);
    expect(fake.calls.filter(c => c.cmd === "/opt/py")).toHaveLength(0);
    // The platform's lookAgain is the same look.
    const sys = linuxSystem(deps(), { exec: fake.exec, run });
    expect(sys.lookAgain).toBeTypeOf("function");
  });

  it("leaves the first read checking until the background look answers (rp-1)", () => {
    const fake = execFake({ "/opt/py -c import pyatspi": "" });
    const probe = accessibilityProbe({ env: { EMBER_PYTHON: "/opt/py" }, exec: fake.exec, run: () => new Promise<void>(() => undefined), now: () => 0 });
    expect(probe()).toEqual({ enabled: null, pyatspi: null, checking: true });
    expect(fake.calls).toHaveLength(0);
  });

  it("leave accessibility out on an OS that isn't Linux (an unknown OS gets the Linux object)", () => {
    const { exec } = execFake({});
    expect(linuxEnvironment({ env, platform: "freebsd", exec, readFile: () => "", report: () => undefined })({ windows: undefined }).accessibility).toBeUndefined();
  });
});

describe("fixes", () => {
  it("lets Stop finish while Turn on is waiting for the session bus (reliability-r7-3)", async () => {
    let finish!: () => void;
    const waiting = new Promise<void>(resolve => { finish = resolve; });
    const sync = vi.fn(() => { throw new Error("the fix must not block the main loop"); });
    const run: ExecAsync = async (_cmd, args) => args[0] === "set" ? waiting : "true\n";
    let fixed = false;
    const fixing = linuxSystem(deps(), { exec: sync, run }).fixes.apply("enable-accessibility").then(() => { fixed = true; });
    // Observe the result even on the failing synchronous baseline, so it cannot leave an unhandled rejection.
    void fixing.catch(() => undefined);
    expect(sync).not.toHaveBeenCalled();
    const stop = vi.fn();
    await new KillSwitch(() => [{ name: "agent", stop }], { info() {}, warn() {} } as never).pull("hotkey");
    expect(stop).toHaveBeenCalledOnce();
    expect(fixed).toBe(false);
    finish();
    await fixing;
    expect(fixed).toBe(true);
  });
  it("offer only turning accessibility on, with today's gsettings command", async () => {
    const fake = execFake({ "gsettings set org.gnome.desktop.interface toolkit-accessibility true": "" });
    const run: ExecAsync = async (cmd, args, opts) => args[0] === "set" ? fake.exec(cmd, args, opts) : "true\n";
    const f = linuxSystem(deps(), { run }).fixes;
    expect(f.ids).toEqual(["enable-accessibility"]);
    expect(f.label("enable-accessibility")).toBe("Turn on");
    await f.apply("enable-accessibility");
    expect(fake.calls).toEqual([{ cmd: "gsettings", args: ["set", "org.gnome.desktop.interface", "toolkit-accessibility", "true"], opts: { timeout: 5000 } }]);
    await expect(f.apply("open-accessibility-settings")).rejects.toThrow("unknown fix: open-accessibility-settings");
  });

  it("let a failed gsettings reach the caller", async () => {
    const fake = execFake({ "gsettings set org.gnome.desktop.interface toolkit-accessibility true": new Error("gsettings: not found") });
    const run: ExecAsync = async (cmd, args, opts) => args[0] === "set" ? fake.exec(cmd, args, opts) : "true\n";
    await expect(linuxSystem(deps(), { run }).fixes.apply("enable-accessibility")).rejects.toThrow("gsettings: not found");
  });
});

describe("the doctor's probes", () => {
  const io = (over: Partial<Parameters<typeof linuxDoctorProbes>[0]> = {}) => linuxDoctorProbes({
    execPath: "/opt/ember/ember", which: () => null, exec: execFake({}).exec, readFile: () => { throw new Error("ENOENT"); }, stat: () => { throw new Error("ENOENT"); },
    exists: () => false, fileWatchers: () => null, desk: () => ({ ok: false, missing: ["Xvfb"] }), env: {}, ...over,
  });

  it("list PulseAudio's microphones without their monitors", async () => {
    const { exec, calls } = execFake({ "pactl list short sources": "0\talsa_output.monitor\tmodule\n1\talsa_input.analog-stereo\tmodule\n\n" });
    expect((await io({ exec })).microphones).toEqual(["alsa_input.analog-stereo"]);
    expect(calls[0].opts).toEqual({ encoding: "utf8", timeout: 3000 });
  });

  it("say null without pactl, and none found when pactl is there but failed", async () => {
    expect((await io()).microphones).toBeNull();
    expect((await io({ which: c => (c === "pactl" ? "/usr/bin/pactl" : null) })).microphones).toEqual([]);
  });

  it("find speech-dispatcher by its program or its library", async () => {
    expect((await io()).speechDispatcher).toBe(false);
    expect((await io({ which: c => (c === "speech-dispatcher" ? "/usr/bin/speech-dispatcher" : null) })).speechDispatcher).toBe(true);
    expect((await io({ exists: f => f === "/usr/lib64/libspeechd.so.2" })).speechDispatcher).toBe(true);
  });

  it("read the sandbox as before: user namespaces (off when Debian's switch says 0), or a setuid-root chrome-sandbox beside Ember", async () => {
    const files = (m: Record<string, string>) => (f: string) => { if (f in m) return m[f]; throw new Error("ENOENT"); };
    expect((await io({ readFile: files({ "/proc/sys/user/max_user_namespaces": "15000\n" }) })).sandbox).toEqual({ userNamespaces: true, suidHelper: false, appImage: false });
    expect((await io({ readFile: files({ "/proc/sys/user/max_user_namespaces": "15000\n", "/proc/sys/kernel/unprivileged_userns_clone": "0\n" }) })).sandbox?.userNamespaces).toBe(false);
    expect((await io({ readFile: files({ "/proc/sys/user/max_user_namespaces": "0\n" }) })).sandbox?.userNamespaces).toBe(false);
    // Built as doctor-probes builds it (path.join), so the case holds on a Windows or macOS CI runner too.
    const stat = (f: string) => { if (f === path.join("/opt/ember", "chrome-sandbox")) return { uid: 0, mode: 0o104755 }; throw new Error("ENOENT"); };
    expect((await io({ stat })).sandbox?.suidHelper).toBe(true);
    expect((await io({ stat: () => ({ uid: 1000, mode: 0o104755 }) })).sandbox?.suidHelper).toBe(false);
  });

  it("say when Ember runs as an AppImage, whose AppRun turns Chromium's sandbox off where user namespaces are off", async () => {
    expect((await io({ env: { APPIMAGE: "/home/ada/Apps/Ember-0.1.0-x86_64.AppImage" } })).sandbox?.appImage).toBe(true);
    expect((await io({ env: { APPIMAGE: "" } })).sandbox?.appImage).toBe(false);
    expect((await io()).sandbox?.appImage).toBe(false);
  });

  it("pass on the desk's and the file watchers' answers, and add no rows of their own", async () => {
    const p = await io({ fileWatchers: () => ({ used: 3, max: 128 }) });
    expect(p.desk).toEqual({ ok: false, missing: ["Xvfb"] });
    expect(p.fileWatchers).toEqual({ used: 3, max: 128 });
    expect(p.extra).toEqual([]);
  });

  it("are what linuxSystem's doctorProbes gathers", async () => {
    const p = await linuxSystem(deps(), { exec: execFake({}).exec, exists: () => false }).doctorProbes();
    expect(Object.keys(p).sort()).toEqual(["desk", "extra", "fileWatchers", "microphones", "sandbox", "speechDispatcher"]);
    expect(p.desk).not.toBeNull();
    expect(p.sandbox).not.toBeNull();
  });
});

describe("accessibility probes", () => {
  it("knows a screen reader from an asynchronous GNOME look, cached for a minute, or Chromium's current state (reliability-c7-1)", async () => {
    let fire: () => void = () => undefined;
    const fake = execFake({ "gsettings get org.gnome.desktop.a11y.applications screen-reader-enabled": "true\n" });
    const run: ExecAsync = async (cmd, args, opts) => fake.exec(cmd, args, opts);
    const io: LinuxSystemIO = { exec: fake.exec, run, setTimeout: (fn, ms) => { expect(ms).toBe(60_000); fire = fn; return {}; } };
    const a = linuxSystem(deps(), io).a11y;
    expect(a.screenReaderOn()).toBe(false);
    for (let i = 0; i < 8; i++) await Promise.resolve();
    expect(a.screenReaderOn()).toBe(true);
    const readerCalls = () => fake.calls.filter(c => c.args.includes("screen-reader-enabled"));
    expect(readerCalls()).toHaveLength(1);
    fire();
    // Keep a known reader for speaking while a fresh answer is pending.
    expect(a.screenReaderOn()).toBe(true);
    for (let i = 0; i < 8; i++) await Promise.resolve();
    expect(readerCalls()).toHaveLength(2);
    expect(linuxSystem(deps({}, true), { run, setTimeout: () => ({}) }).a11y.screenReaderOn()).toBe(true);
    expect(linuxSystem(deps({}, false), { run, setTimeout: () => ({}) }).a11y.screenReaderOn()).toBe(false);
  });

  it("lets Stop finish while the desktop motion query is still pending (reliability-r7-2)", async () => {
    let finish!: (out: string) => void;
    const waiting = new Promise<string>(resolve => { finish = resolve; });
    const sync = vi.fn(() => { throw new Error("a motion read must not block the main loop"); });
    const run: ExecAsync = async (_cmd, args) => args.includes("enable-animations") ? waiting : "true\n";
    const s = linuxSystem(deps(), { exec: sync, run });
    let checked = false;
    const motion = Promise.resolve(s.a11y.systemReducedMotion()).then(on => { checked = true; return on; });
    const stop = vi.fn();
    const kill = new KillSwitch(() => [{ name: "agent", stop }], { info() {}, warn() {} } as never);
    expect(sync).not.toHaveBeenCalled();
    expect(checked).toBe(false);
    await kill.pull("hotkey");
    expect(stop).toHaveBeenCalledOnce();
    expect(checked).toBe(false);
    finish("false\n");
    expect(await motion).toBe(true);
  });

  it("counts GNOME's Animations switch off and unchecked motion as Calm (reliability-r7-2)", async () => {
    for (const [out, calm] of [["false\n", true], ["true\n", false], ["", true], [undefined, true]] as const) {
      const run: ExecAsync = async () => out;
      expect(await linuxSystem(deps(), { run }).a11y.systemReducedMotion(), String(out)).toBe(calm);
    }
    const run: ExecAsync = async () => { throw new Error("session bus unavailable"); };
    expect(await linuxSystem(deps(), { run }).a11y.systemReducedMotion()).toBe(true);
  });
});

describe("voice, privacy, clipboard and lifecycle", () => {
  it("are today's Linux values", () => {
    const s = linuxSystem(deps());
    expect(s.voice.speakerMonitor).toBe(true);
    expect(s.voice.bundledModelDirs("/opt/ember/resources")).toEqual(["/usr/share/ember/voice-models", path.join("/opt/ember/resources", "voice-models")]);
    expect(s.voice.bundledModelDirs("")).toEqual(["/usr/share/ember/voice-models", "voice-models"]);
    expect(s.privacy.neverLookDefaults).toBe(NEVER_LOOK_DEFAULTS.linux);
  });

  it("finds native speech in the package's resources/voice-native, and never fetches the natural voice", () => {
    const s = linuxSystem(deps());
    expect(s.voice.nativeSpeechDir("/opt/ember/resources")).toBe(path.join("/opt/ember/resources", "voice-native"));
    expect(s.voice.naturalVoice).toBe(false);
  });

  it("keeps today's security windows", () => {
    const s = linuxSystem(deps());
    for (const w of [{ app: "polkit-gnome-authentication-agent-1" }, { title: "Authentication Required" }, { app: "gedit", title: "notes" }]) {
      expect(s.privacy.isSecurityWindow(w), JSON.stringify(w)).toBe(isSecurityWindow(w));
    }
    // A prompt's own window stops all reading while it is up, focused or not: only the prompts (safety-privacy-3).
    for (const app of ["pinentry-gtk-2", "gnome-ssh-askpass", "polkit-gnome-authentication-agent-1", "gcr-prompter"]) expect(s.privacy.isPromptWindow?.({ app }), app).toBe(true);
    for (const app of ["firewall-config", "gnome-shell", "gedit"]) expect(s.privacy.isPromptWindow?.({ app }), app).toBe(false);
    expect(s.clipboardFormats).toBe(CLIPBOARD_FORMATS.linux);
    const l = s.lifecycle;
    expect({ ...l, ensureShortcut: undefined, focusOwnApp: undefined, watchDisplay: undefined }).toEqual({ appUserModelId: null, appMenu: false, reopenShowsSettings: false, quitsWithLastWindow: true,
      sessionEnd: "display-gone", activateOwnWithInput: true, activateForAsk: true, ensureShortcut: undefined, focusOwnApp: undefined, watchDisplay: undefined });
    expect(l.watchDisplay).toBeTypeOf("function");
    expect(l.askMicrophone).toBeUndefined();
    expect(() => { l.ensureShortcut(); l.focusOwnApp(); }).not.toThrow();
  });
});
