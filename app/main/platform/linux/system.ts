/**
 * Linux's SystemPlatform: thin adapters over the modules Ember has always used (XDG apps and gsettings in
 * hands/system.ts, the XDG autostart entry, /etc/ember/policy.json, the systemd journal, GNOME's accessibility
 * switches), called with today's arguments, so Linux behaves exactly as before (design §3). Constructing it touches
 * nothing (no Electron call, no file, no process): each member does its work when it is asked.
 */

import path from "node:path";
import type { PlatformDeps, SystemPlatform } from "../types";
import { which } from "../which";
import { linuxEnvironment, execAsync, execSync, type ExecAsync, type ExecSync } from "./environment";
import { linuxDoctorProbes } from "./doctor-probes";
import { SETTINGS, changeSetting, findApp, hasBuiltInShell, isTerminalApp, launchApp, listApps, programsOf } from "../../hands/system";
import { ADMIN_POLICY_FILE, loadAdminPolicy, providerApiKey } from "../../admin";
import { autostartFile, foreignAutostartNote, launchCommand, syncAutostart } from "../../autostart";
import { journalAvailable, journalSink } from "../../policy/audit";
import { isPromptWindow, isSecurityWindow } from "../../policy/policy";
import { CLIPBOARD_FORMATS } from "../../agent/clipboard-formats";
import { NEVER_LOOK_DEFAULTS } from "../../../shared/never-look";
import { KEYS, SHORTCUTS } from "../../../shared/shortcuts";
import { PLATFORM_WORDS } from "../../../shared/words";
import { watchDisplayGone } from "../../x11";

/** The machine's state as the adapters read it; tests pass fakes, Ember the real thing. */
export interface LinuxSystemIO {
  exec?: ExecSync;
  /** The setup check's asynchronous Python and GNOME probes (default: execAsync). */
  run?: ExecAsync;
  exists?: (file: string) => boolean;
  /** For the screen-reader cache (60 s, as before). */
  setTimeout?: (fn: () => void, ms: number) => { unref?(): unknown };
}

/** Where the settings window says the audit copy goes, when systemd-cat can write to the journal. */
const JOURNAL_COPY = "the system journal (journalctl -t ember-audit)";

/** The Linux SystemPlatform for `deps` (main's PlatformDeps). */
export function linuxSystem(deps: PlatformDeps, io: LinuxSystemIO = {}): SystemPlatform {
  const exec = io.exec ?? execSync;
  const later = io.setTimeout ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const whichLinux = (cmd: string) => which(cmd, { os: "linux", env: deps.env });
  const environment = linuxEnvironment({ env: deps.env, exec, run: io.run ?? execAsync });

  let screenReader = false;
  let readerFresh = false;
  let readerKnown = false;
  let readerLooking = false;
  /** GNOME's cached switch, refreshed off the main thread, plus Chromium's current accessibility state. */
  const screenReaderOn = (): boolean => {
    if (!readerFresh && !readerLooking) {
      readerLooking = true;
      void Promise.resolve().then(() => (io.run ?? execAsync)("gsettings", ["get", "org.gnome.desktop.a11y.applications", "screen-reader-enabled"], { timeout: 2000 }))
        .then(out => {
          readerKnown = typeof out === "string" && /^(true|false)$/.test(out.trim());
          screenReader = readerKnown && (out as string).trim() === "true";
        }, () => { readerKnown = false; screenReader = false; })
        .finally(() => {
          readerLooking = false;
          readerFresh = true;
          later(() => { readerFresh = false; }, 60_000).unref?.();
        });
    }
    return screenReader || deps.electron.app.isAccessibilitySupportEnabled();
  };

  return {
    os: "linux",
    words: PLATFORM_WORDS.linux,
    shortcuts: SHORTCUTS.linux,
    keys: KEYS.linux,
    paths: {
      userData: (appData, _home) => path.join(appData, "ember"),
      runtimeId: "linux-x64",
      runtimeExe: "copilot-runtime",
      // The folder Ember really uses (~/.config/ember unless EMBER_USER_DATA moved it), home-relative as macOS's is: About
      // showed ~/.config/ember/settings.json beside a log file elsewhere (UI audit #15).
      dataDirLabel: (userData, file) => {
        const home = deps.env.HOME ?? "";
        const shown = home && userData === home ? "~" : home && userData.startsWith(`${home}/`) ? `~${userData.slice(home.length)}` : userData;
        return file ? `${shown}/${file}` : shown;
      },
      // The XDG state folder (what an app keeps between runs that isn't configuration); a relative XDG_STATE_HOME is
      // ignored, as the specification says.
      codeState: (userData, appData, home) => {
        if (userData !== path.join(appData, "ember")) return `${userData}-code`;
        const xdg = deps.env.XDG_STATE_HOME;
        return path.join(xdg && path.isAbsolute(xdg) ? xdg : path.join(home, ".local", "state"), "ember-code");
      },
      renameRetries: 0,
    },
    apps: {
      list: () => listApps(deps.env),
      find: (apps, query) => findApp(apps, query),
      launch: app => launchApp(app),
      isTerminalApp: app => isTerminalApp(app),
      hasBuiltInShell: app => hasBuiltInShell(app),
      programsOf: app => programsOf(app),
      appKey: name => name.toLowerCase(),
    },
    settings: { available: SETTINGS, change: (name, value) => changeSetting(name, value) },
    adminPolicy: {
      location: ADMIN_POLICY_FILE,
      load: dev => (dev === undefined ? loadAdminPolicy() : loadAdminPolicy(dev)),
      providerApiKey: p => providerApiKey(p),
    },
    autostart: {
      sync: on => syncAutostart(on, launchCommand({ packaged: deps.packaged, execPath: deps.execPath, appPath: deps.appPath, env: deps.env }), autostartFile(deps.env)),
      launchedAtLogin: argv => argv.includes("--autostart"),
      // An entry the user or an admin made starts Ember whatever the switch says (review #85).
      note: () => foreignAutostartNote(autostartFile(deps.env)),
    },
    auditSink: onError => journalSink(onError),
    auditCopy: () => (journalAvailable(io.exists) ? JOURNAL_COPY : null),
    // Always "gh" from PATH, as before.
    ghCliPath: () => null,
    which: whichLinux,
    spawnDefaults: {},
    // Chromium on Linux speaks (speechSynthesis) only through speech-dispatcher, and only with this switch.
    chromiumSwitches: ["enable-speech-dispatcher"],
    environment,
    lookAgain: () => environment.again(),
    fixes: {
      ids: ["enable-accessibility"],
      apply: async fix => {
        if (fix !== "enable-accessibility") throw new Error(`unknown fix: ${fix}`);
        await (io.run ?? execAsync)("gsettings", ["set", "org.gnome.desktop.interface", "toolkit-accessibility", "true"], { timeout: 5000 });
      },
      label: () => "Turn on",
    },
    doctorProbes: () => linuxDoctorProbes({ execPath: deps.execPath, which: whichLinux, exec, exists: io.exists, env: deps.env }),
    a11y: {
      screenReaderOn,
      screenReaderState: () => {
        screenReaderOn();
        return deps.electron.app.isAccessibilitySupportEnabled() ? true : readerKnown && readerFresh && !readerLooking ? screenReader : null;
      },
      // A compositor can return while tasks run: the session bus must not hold up Stop (reliability-r7-2).
      systemReducedMotion: async () => {
        try {
          const out = await (io.run ?? execAsync)("gsettings", ["get", "org.gnome.desktop.interface", "enable-animations"], { timeout: 2000 });
          return typeof out !== "string" || out.trim() !== "true";
        } catch { return true; /* unchecked desktop preference: stay Calm */ }
      },
    },
    voice: {
      speakerMonitor: true,
      outputLevel: false,
      // Speech models installed with Ember's RPM (or unzipped there by IT), then those inside the AppImage.
      bundledModelDirs: resourcesPath => ["/usr/share/ember/voice-models", path.join(resourcesPath, "voice-models")],
      // sherpa-onnx's C API, inside the RPM's /opt/ember and the AppImage alike (stage.mjs puts it there).
      nativeSpeechDir: resourcesPath => path.join(resourcesPath, "voice-native"),
      naturalVoice: false,
    },
    // A pinentry, ssh-askpass or polkit agent's window stops all reading and every step while it is up (safety-privacy-3).
    privacy: { neverLookDefaults: NEVER_LOOK_DEFAULTS.linux, isSecurityWindow: w => isSecurityWindow(w), isPromptWindow: w => isPromptWindow(w) },
    clipboardFormats: CLIPBOARD_FORMATS.linux,
    lifecycle: {
      appUserModelId: null,
      ensureShortcut() { /* only Windows' toasts need a Start Menu shortcut */ },
      appMenu: false,
      reopenShowsSettings: false,
      quitsWithLastWindow: true,
      // Logging out of GNOME on Xorg ends the X server under Ember: Electron quits by itself (no will-quit).
      sessionEnd: "display-gone",
      watchDisplay: ended => watchDisplayGone(ended),
      focusOwnApp() { /* GNOME lets Ember's own windows take focus */ },
      activateOwnWithInput: true,
      activateForAsk: true,
    },
  };
}
