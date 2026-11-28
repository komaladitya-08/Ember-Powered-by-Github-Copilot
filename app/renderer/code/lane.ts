/**
 * The capsules over the composer (P1-2 of the front-end study: opencode's composer lane and to-do pill, the activity
 * bar of Zed's agent panel as an idea): the to-do in hand ("Do the same in the OAuth callback · 2 of 4", opening the
 * Plan tab), each background agent or shell still running with its Stop (`tasks.cancel`), and, once a turn has
 * changed files, "3 files changed +12 −4" with Review (opening Changes). Only what applies shows; the row takes no
 * height when empty. The to-dos and tasks are read through the SDK when it says they changed (its signal-only
 * events bump the transcript's versions); what a turn changed is read from the transcript alone (turns.ts).
 */
import type { CodeApp, View } from "./app";
import { LANE_LABEL, REVIEW, STOP_TASK, changesCapsule, reviewLabel, stopTaskLabel, todoCapsule, todoCapsuleLabel } from "./copy-session";
import { byId, el } from "./dom";
import { todosFrom, type Todo } from "./plan-model";
import type { CodeState } from "./store";
import { taskRows, type TaskRow } from "./tasks-model";
import { changesIn, diffsByTool, lastTurn } from "./turns";

/** The to-do in hand: the one in progress, else the first not done; with its place counted from what is done. */
export function currentTodo(todos: readonly Todo[]): { title: string; n: number; total: number } | null {
  if (!todos.length) return null;
  const doing = todos.find(t => t.status === "in-progress") ?? todos.find(t => t.status === "pending" || t.status === "blocked");
  if (!doing) return null;
  const done = todos.filter(t => t.status === "done" || t.status === "skipped").length;
  return { title: doing.title, n: Math.min(todos.length, done + 1), total: todos.length };
}

export function mountLane(app: CodeApp, opts: { openTab(id: string): void }): View {
  const lane = byId("composer-lane");
  lane.setAttribute("aria-label", LANE_LABEL);
  let sessionId: string | null = null;
  let todos: Todo[] = [];
  let tasks: TaskRow[] = [];
  let read = { todos: -1, background: -1 };
  let drawn = "";

  async function readTodos(id: string): Promise<void> {
    const r = await app.rpc({ scope: "session", sessionId: id, method: "plan.readSqlTodos" });
    if (id !== sessionId) return;
    todos = r.ok ? todosFrom(r.value, false)?.todos ?? [] : [];
    draw(app.state);
  }
  async function readTasks(id: string): Promise<void> {
    const r = await app.rpc({ scope: "session", sessionId: id, method: "tasks.list" });
    if (id !== sessionId) return;
    tasks = r.ok ? taskRows(r.value).filter(t => t.background && t.state === "running") : [];
    draw(app.state);
  }

  function draw(s: CodeState): void {
    const t = sessionId ? s.transcripts[sessionId] : undefined;
    const todo = currentTodo(todos);
    const changes = t && !t.busy ? changesIn(lastTurn(t.items), diffsByTool(t)) : null;
    const sig = JSON.stringify([todo, tasks.map(x => [x.id, x.name]), changes && changes.files.length ? changes : null]);
    if (sig === drawn) return;
    drawn = sig;
    const caps: HTMLElement[] = [];
    if (todo) {
      const b = el("button", { type: "button", className: "capsule cap-todo", attrs: { "aria-label": todoCapsuleLabel(todo.title, todo.n, todo.total) } },
        el("span", { className: "cap-mark", data: { status: "running" }, attrs: { "aria-hidden": "true" } }), el("span", { className: "cap-words", textContent: todoCapsule(todo.title, todo.n, todo.total) }));
      b.addEventListener("click", () => opts.openTab("plan"));
      caps.push(b);
    }
    for (const task of tasks) {
      const stop = el("button", { type: "button", className: "cap-stop", textContent: STOP_TASK, attrs: { "aria-label": stopTaskLabel(task.name) } });
      stop.addEventListener("click", () => {
        const id = sessionId;
        if (!id) return;
        stop.disabled = true;
        void app.rpc({ scope: "session", sessionId: id, method: "tasks.cancel", params: { id: task.id } }).then(() => readTasks(id));
      });
      caps.push(el("span", { className: "capsule cap-task" },
        el("span", { className: "cap-mark", data: { status: "running" }, attrs: { "aria-hidden": "true" } }), el("span", { className: "cap-words", textContent: task.name }), stop));
    }
    if (changes && changes.files.length) {
      const review = el("button", { type: "button", className: "cap-stop", textContent: REVIEW, attrs: { "aria-label": reviewLabel(changes.files.length) } });
      review.addEventListener("click", () => opts.openTab("changes"));
      caps.push(el("span", { className: "capsule cap-changes" }, el("span", { className: "cap-words", textContent: changesCapsule(changes.files.length, changes.added, changes.removed, changes.counted) }), review));
    }
    lane.replaceChildren(...caps);
    lane.hidden = !caps.length;
  }

  function render(s: CodeState): void {
    const id = s.view.kind === "session" ? s.view.id : null;
    if (id !== sessionId) { sessionId = id; todos = []; tasks = []; read = { todos: -1, background: -1 }; drawn = ""; }
    const t = id ? s.transcripts[id] : undefined;
    if (!id || !t) { lane.hidden = true; lane.replaceChildren(); return; }
    // Read again when the SDK says the to-dos or the background work changed (and once for a session newly shown).
    if (t.versions.todos !== read.todos) { read.todos = t.versions.todos; void readTodos(id); }
    if (t.versions.background !== read.background) { read.background = t.versions.background; void readTasks(id); }
    draw(s);
  }

  return { render };
}
