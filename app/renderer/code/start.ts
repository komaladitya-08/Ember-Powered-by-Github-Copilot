/**
 * The start flow, as a composer (P0-9 of the front-end study: opencode's composer-first new session): a heading, the
 * message box, and chips for the project (or a folder from main's picker), where Copilot works (the folder itself, or
 * a new git worktree from a branch), the model and its reasoning effort (client `models.list`), the agent mode, the
 * permission mode and, where custom agents exist, the agent. Enter or Start session creates the session and, when
 * something is typed, sends it as the first message; a create that fails leaves the words in the box with main's
 * sentence. The SDK names the session from what it is asked (`session.title_changed`); renaming stays in the sidebar.
 * Paths never come from the window: a folder is chosen only in main's picker (`addProject`).
 */
import { CODE_LIMITS, type CodeAgentMode, type CodeCreate, type CodePermissionMode } from "../../shared/code";
import type { CodeApp, View } from "./app";
import {
  DEFAULT_EFFORT, DEFAULT_MODEL, MODELS_UNAVAILABLE, START_AGENT, START_AGENT_MODE, START_BASE, START_CANCEL, START_CHOOSE_FOLDER, START_EFFORT,
  START_GO, START_IN_FOLDER, START_IN_WORKTREE, START_MODEL, START_NO_AGENT, START_NO_GIT, START_NO_PROJECT, START_PERMISSIONS, START_PROJECT,
  START_WHERE, START_WORKTREE_HINT, STARTING, agentModeHint, agentModeName, effortName, permissionModeHint, permissionModeName, startBaseHint, tooLong,
} from "./copy";
import { START_MESSAGE, START_MESSAGE_PLACEHOLDER, startHeading } from "./copy-session";
import { byId, el, setText } from "./dom";
import { chipPicker } from "./picker";
import { setNote, type CodeState } from "./store";

const AGENT_MODES: CodeAgentMode[] = ["interactive", "plan", "autopilot"];
const PERMISSION_MODES: CodePermissionMode[] = ["manual", "assisted", "allow-all"];
const CHOOSE = "__choose__";

export interface StartView extends View { focus(): void }

export function mountStart(app: CodeApp): StartView {
  const root = byId("start-view");
  /** A picker as a chip: its value shown, its name for a screen reader. */
  const chip = (id: string, label: string, control: HTMLSelectElement) =>
    el("span", { className: "picker" }, el("label", { htmlFor: id, textContent: label }), control);
  const project = el("select", { id: "start-project" });
  const isolationFolder = el("input", { type: "radio", name: "start-where", id: "start-folder", value: "folder", checked: true });
  const isolationTree = el("input", { type: "radio", name: "start-where", id: "start-worktree", value: "worktree" });
  const base = el("input", { type: "text", id: "start-base", maxLength: 255, autocomplete: "off", spellcheck: false, placeholder: "" });
  base.setAttribute("aria-describedby", "start-base-hint");
  const baseHint = el("span", { className: "sr", id: "start-base-hint" });
  const model = el("select", { id: "start-model" });
  const effort = el("select", { id: "start-effort" });
  const agentMode = el("select", { id: "start-agent-mode" }, ...AGENT_MODES.map(m => el("option", { value: m, textContent: agentModeName(m) })));
  const permission = el("select", { id: "start-permissions" }, ...PERMISSION_MODES.map(m => el("option", { value: m, textContent: permissionModeName(m) })));
  const agent = el("select", { id: "start-agent" });
  const text = el("textarea", { id: "start-text", rows: 1, placeholder: START_MESSAGE_PLACEHOLDER, maxLength: CODE_LIMITS.prompt + 1000 });
  const go = el("button", { type: "submit", className: "btn small", textContent: START_GO });
  const cancel = el("button", { type: "button", className: "btn quiet small", textContent: START_CANCEL });
  const status = el("p", { className: "start-status", attrs: { role: "status" } });
  const problem = el("p", { className: "start-problem", attrs: { role: "alert" } });
  const whereHint = el("p", { className: "hint", id: "start-tree-hint" });
  const modesHint = el("p", { className: "hint", id: "start-modes-hint" });
  const modelsNote = el("p", { className: "hint", id: "start-models-note" });
  agentMode.setAttribute("aria-describedby", modesHint.id);
  permission.setAttribute("aria-describedby", modesHint.id);
  const title = el("h1", { id: "start-title", tabIndex: -1 });
  const baseField = el("span", { className: "start-base" }, el("label", { htmlFor: base.id, textContent: START_BASE }), base, baseHint);
  const agentChip = chip("start-agent", START_AGENT, agent);
  const form = el("form", { className: "start-form", attrs: { "aria-labelledby": "start-title" } },
    el("div", { className: "start-chips" },
      chip("start-project", START_PROJECT, project),
      el("fieldset", { className: "segmented where" },
        el("legend", { className: "sr", textContent: START_WHERE }),
        el("label", { className: "seg" }, isolationFolder, el("span", { textContent: START_IN_FOLDER })),
        el("label", { className: "seg" }, isolationTree, el("span", { textContent: START_IN_WORKTREE }))),
      baseField),
    el("div", { className: "compose-box start-box" },
      el("label", { className: "sr", htmlFor: text.id, textContent: START_MESSAGE }),
      text,
      el("div", { className: "compose-bar" },
        chip("start-model", START_MODEL, model),
        chip("start-effort", START_EFFORT, effort),
        chip("start-agent-mode", START_AGENT_MODE, agentMode),
        chip("start-permissions", START_PERMISSIONS, permission),
        agentChip,
        el("span", { className: "send-group" }, cancel, go))),
    problem,
    el("div", { className: "start-notes" }, whereHint, modesHint, modelsNote),
    status);
  root.replaceChildren(el("div", { className: "start-inner" }, title, form));
  // The pickers as chips opening a command list (picker.ts), each mirroring its select.
  const pickDraws = ([[project, START_PROJECT], [model, START_MODEL], [effort, START_EFFORT], [agentMode, START_AGENT_MODE], [permission, START_PERMISSIONS], [agent, START_AGENT]] as const).map(([s, l]) => chipPicker(s, l));
  function redrawPickers(): void { for (const d of pickDraws) d(); }

  let starting = false;
  let lastProjects = "";
  let lastModels: unknown = null;
  let lastAgents: unknown = null;

  const current = (s: CodeState) => s.projects.byId[project.value];
  const drawWhere = (s: CodeState) => {
    const p = current(s);
    const git = !!p?.gitRoot;
    isolationTree.disabled = !git;
    if (!git) isolationFolder.checked = true;
    setText(whereHint, !p ? "" : git ? START_WORKTREE_HINT : START_NO_GIT);
    const tree = isolationTree.checked && git;
    base.disabled = !tree;
    base.placeholder = p?.branch ?? "";
    setText(baseHint, startBaseHint(p?.branch));
    baseField.hidden = !tree;
    setText(title, startHeading(p?.name));
    redrawPickers();
  };
  const drawEfforts = (s: CodeState) => {
    const m = s.catalog.models?.find(x => x.id === model.value);
    const want = effort.value;
    effort.replaceChildren(el("option", { value: "", textContent: m?.defaultEffort ? `${DEFAULT_EFFORT} (${effortName(m.defaultEffort)})` : DEFAULT_EFFORT }), ...(m?.efforts ?? []).map(e => el("option", { value: e, textContent: effortName(e) })));
    effort.value = m?.efforts.includes(want) ? want : "";
    effort.disabled = !m?.efforts.length;
    redrawPickers();
  };
  const drawHints = () => setText(modesHint, `${agentModeHint(agentMode.value)} ${permissionModeHint(permission.value)}`);
  /** The person's defaults for the project (main's `settings`: the project's over everyone's, within the organisation's modes). */
  let wantedModel = "";
  const has = (s: HTMLSelectElement, v: string) => [...s.options].some(o => o.value === v && !o.disabled);
  const applyDefaults = (id: string) => {
    if (!app.api.settings || !id || id === CHOOSE) return;
    void app.api.settings(id).then(r => {
      if (!r.ok || project.value !== id) return;
      const d = r.value.effective;
      if (d.isolation === "worktree" && !isolationTree.disabled) isolationTree.checked = true;
      else isolationFolder.checked = true;
      if (d.permissionMode && has(permission, d.permissionMode)) permission.value = d.permissionMode;
      if (d.agentMode) agentMode.value = d.agentMode;
      wantedModel = d.model ?? "";
      if (has(model, wantedModel)) model.value = wantedModel;
      drawEfforts(app.state);
      if (d.reasoningEffort && has(effort, d.reasoningEffort)) effort.value = d.reasoningEffort;
      drawWhere(app.state);
      drawHints();
    }, () => undefined);
  };

  project.addEventListener("change", () => {
    if (project.value !== CHOOSE) { drawWhere(app.state); applyDefaults(project.value); return; }
    void app.addProject().then(id => { project.value = id ?? project.options[0]?.value ?? ""; if (id) render(app.state, null); drawWhere(app.state); applyDefaults(project.value); });
  });
  isolationFolder.addEventListener("change", () => drawWhere(app.state));
  isolationTree.addEventListener("change", () => drawWhere(app.state));
  model.addEventListener("change", () => drawEfforts(app.state));
  agentMode.addEventListener("change", drawHints);
  permission.addEventListener("change", drawHints);
  cancel.addEventListener("click", () => app.showView({ kind: "none" }));
  text.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); form.requestSubmit(); }
  });
  form.addEventListener("submit", e => {
    e.preventDefault();
    if (starting) return;
    const p = current(app.state);
    if (!p) { setText(problem, START_NO_PROJECT); project.focus(); return; }
    const words = text.value;
    if (words.length > CODE_LIMITS.prompt) { setText(problem, tooLong(words.length, CODE_LIMITS.prompt)); text.focus(); return; }
    const tree = isolationTree.checked && !!p.gitRoot;
    const options: CodeCreate = {
      projectId: p.id, isolation: tree ? "worktree" : "folder",
      ...(tree && base.value.trim() ? { baseBranch: base.value.trim() } : {}),
      ...(model.value ? { model: model.value } : {}), ...(effort.value ? { reasoningEffort: effort.value } : {}),
      agentMode: agentMode.value as CodeAgentMode, permissionMode: permission.value as CodePermissionMode,
      ...(agent.value ? { agent: agent.value } : {}),
    };
    starting = true;
    go.disabled = true;
    setText(problem, "");
    setText(status, STARTING);
    void (async () => {
      try {
        // The session opens as soon as it is made; what was typed is its first message, shown at once as the person's.
        const id = await app.create(options);
        if (id && words.trim()) { text.value = ""; await app.send(id, words, []); }
      } finally { starting = false; go.disabled = false; setText(status, ""); }
    })();
  });

  function render(s: CodeState, prev: CodeState | null): void {
    const sig = JSON.stringify(s.projects.order.map(id => [id, s.projects.byId[id]?.name]));
    if (sig !== lastProjects) {
      lastProjects = sig;
      const want = project.value;
      project.replaceChildren(...s.projects.order.map(id => el("option", { value: id, textContent: s.projects.byId[id]?.name ?? id })), el("option", { value: CHOOSE, textContent: START_CHOOSE_FOLDER }));
      project.value = s.projects.byId[want] ? want : s.projects.order[0] ?? CHOOSE;
      if (project.value === CHOOSE && s.projects.order.length) project.value = s.projects.order[0];
      drawWhere(s);
    }
    if (s.catalog.models !== lastModels) {
      lastModels = s.catalog.models;
      const want = model.value || wantedModel;
      model.replaceChildren(el("option", { value: "", textContent: DEFAULT_MODEL }), ...(s.catalog.models ?? []).filter(m => m.enabled).map(m => el("option", { value: m.id, textContent: m.name })));
      model.value = s.catalog.models?.some(m => m.id === want) ? want : "";
      setText(modelsNote, s.catalog.modelsFailed ? MODELS_UNAVAILABLE : "");
      drawEfforts(s);
    }
    if (s.catalog.agents !== lastAgents) {
      lastAgents = s.catalog.agents;
      agent.replaceChildren(el("option", { value: "", textContent: START_NO_AGENT }), ...(s.catalog.agents ?? []).map(a => el("option", { value: a.id, textContent: a.name })));
      agentChip.hidden = !s.catalog.agents?.length;
    }
    const note = s.notes[""]?.start ?? "";
    if (note !== (prev?.notes[""]?.start ?? "")) setText(problem, note);
    drawHints();
    redrawPickers();
  }

  return {
    render,
    focus() {
      const v = app.state.view;
      if (v.kind === "start" && v.projectId && app.state.projects.byId[v.projectId]) { project.value = v.projectId; drawWhere(app.state); }
      applyDefaults(project.value);
      app.set(s => setNote(s, "", "start", ""));
      void app.loadCatalog();
      // The box takes the focus, as a composer's would; the heading names it for a screen reader.
      text.setAttribute("aria-describedby", "start-title");
      text.focus();
    },
  };
}
