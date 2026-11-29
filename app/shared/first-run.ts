/**
 * First run's one agreement (owner decision of 2026-11-12, CLAUDE.md "Consent"): the consent step shows five rows, each
 * with its own switch, on by default, and its own card's full text, and agreeing records CONSENT_VERSION and then,
 * for each row left on, what agreeing to that row's own card records. Which rows are shown and which can be turned on
 * is decided here, from facts main reads (the organisation's policy, the speech models, what the user agreed to before),
 * so Home and main can't disagree about it. Pure: no DOM, no Electron, no Node.
 */

/** The rows, in the order the page shows them. */
export const FIRST_RUN_ROWS = ["commands", "memory", "voice", "screenshots", "interactive"] as const;
export type FirstRunRow = (typeof FIRST_RUN_ROWS)[number];

/** The switches as the user left them: true is on. */
export type FirstRunChoice = Readonly<Record<FirstRunRow, boolean>>;

/** What main reads before the rows are drawn and again when they are agreed to. */
export interface FirstRunFacts {
  /** The user agreed to an earlier CONSENT_VERSION: their own settings stand, and only Interactive's row is shown. */
  returning: boolean;
  /** The organisation's policy can't be used (or changed while Ember ran): every row is off and managed. */
  locked: boolean;
  /** What the organisation allows: false is a feature it turned off (commands: commands on this computer aren't "off"). */
  allowed: Readonly<Record<FirstRunRow, boolean>>;
  /** The speech models are on this computer, so listening can start; otherwise they must be downloaded first. */
  modelsReady: boolean;
  /** Interactive's card is agreed to as it reads now: nothing to ask a returning user. */
  interactiveAgreed: boolean;
  /** Main could build this computer's commands card (its text and hash) to show. */
  commandsCard: boolean;
  /**
   * The mode in force is above Interactive (Assisted or Autopilot, each on its own card: autonomy.ts standing): a
   * returning user's chosen mode stays as it is, so Interactive's row isn't offered, and the view says their mode stays
   * (first-run-c12-1: they were told switching the row off kept Ember asking, and that they could choose it "later").
   * Absent: Interactive or below.
   */
  modeAbove?: "assisted" | "autopilot" | null;
}

/** Why a shown row can't be turned on here. */
export type FirstRunWhy = "organisation" | "locked" | "models" | "unavailable";

/** One row as the page draws it. */
export interface FirstRunRowState {
  row: FirstRunRow;
  /** Its switch can be turned on (and starts on); otherwise it is off, and `why` says why. */
  offered: boolean;
  why: FirstRunWhy | null;
}

/**
 * The rows the consent step shows, in order: all five for someone new; for someone who agreed to an earlier version,
 * Interactive's alone while its card isn't agreed to (they are below Interactive until they agree to it), and none
 * once it is or while their Assisted or Autopilot is in force. A row the organisation turned off (every row under a lockdown) is shown off and managed; listening
 * without the speech models is shown off, saying they must be downloaded first.
 */
export function firstRunRows(f: FirstRunFacts): FirstRunRowState[] {
  // A returning user whose Assisted or Autopilot is in force: Interactive's card matters only if they move to it, and
  // Home asks for it then (first-run-c12-1).
  const rows = f.returning ? (f.interactiveAgreed || f.modeAbove ? [] : (["interactive"] as const)) : FIRST_RUN_ROWS;
  return rows.map(row => {
    const why: FirstRunWhy | null = f.locked ? "locked" : !f.allowed[row] ? "organisation"
      : row === "voice" && !f.modelsReady ? "models" : row === "commands" && !f.commandsCard ? "unavailable" : null;
    return { row, offered: why === null, why };
  });
}

/** The switches' starting positions: every offered row on, the rest off. */
export function firstRunDefaults(rows: readonly FirstRunRowState[]): FirstRunChoice {
  const on = new Set(rows.filter(r => r.offered).map(r => r.row));
  return Object.fromEntries(FIRST_RUN_ROWS.map(r => [r, on.has(r)])) as Record<FirstRunRow, boolean>;
}

/**
 * Whether the consent step offers the companion's own switch (docs/CODING-APP.md §5): to someone new only, off until
 * they turn it on, and the rows (all of them the companion's) only once it is on. A returning user's companion setting
 * stays as it is (settings.ts migrateCompanion), so they get no switch.
 */
export function firstRunOffersCompanion(f: Pick<FirstRunFacts, "returning">): boolean {
  return !f.returning;
}

/**
 * What the agreement does, from the facts as they are when it is pressed (read again then, not taken from the page):
 * `on`, the rows to turn on with their own consent, in order; `off`, a new user's rows that a fresh settings file
 * would otherwise start on (spoken replies and screenshots) and that aren't turned on here, switched off or not
 * offered, so each stays off as its row says; `companion`, whether to turn the companion on. A row that isn't shown,
 * isn't offered or was turned off gets no consent, and neither does any row of a new user's who left the companion
 * off (`companion` false: none of its parts runs); a returning user's own settings are never touched but for
 * Interactive's row.
 */
export function firstRunPlan(f: FirstRunFacts, choice: FirstRunChoice, companion = false): { on: FirstRunRow[]; off: FirstRunRow[]; companion: boolean } {
  const rows = firstRunRows(f);
  const withCompanion = firstRunOffersCompanion(f) && companion === true;
  const on = rows.filter(r => r.offered && choice[r.row] === true && (f.returning || withCompanion)).map(r => r.row);
  // One not offered is written off too: its row says it stays off, and spoken replies would otherwise speak through the
  // system's voices without the speech models (slice4-x9-2).
  const off = f.returning ? [] : rows.filter(r => !on.includes(r.row) && (r.row === "voice" || r.row === "screenshots")).map(r => r.row);
  return { on, off, companion: withCompanion };
}

/**
 * Whether the organisation leaves the listening row's two parts to the user: it turns on listening and spoken replies
 * together, so a policy that turned either off shows it managed (slice4-x9-2).
 */
export function firstRunAllowsVoice(features: { voice?: boolean; speak?: boolean }): boolean {
  return features.voice !== false && features.speak !== false;
}

/**
 * What the “Hey Ember” card's yes records in the voice settings, over what is there (Home's consent-yes and first run's
 * listening row both use it, so the two can't differ, slice4-x9-4): the consent, and nothing heard over Ember's own
 * voice taken as the user's.
 */
export const HEY_EMBER_YES = { consent: true, speakerRejection: true } as const;

/** Main's answer to the agreement. */
export interface FirstRunDone {
  /** CONSENT_VERSION was recorded: false, nothing was recorded or turned on (the notice says why). */
  ok: boolean;
  /** The rows that were left on but couldn't be turned on (a save or the audit log failed): each is off, without consent. */
  failed: FirstRunRow[];
}

/** This computer's commands card as main builds it (app/main/targets/consent.ts commandsConsent), shown whole in its row. */
export interface FirstRunCard { title: string; body: string[]; sha256: string }

/**
 * What the consent step is told: the rows, and the commands card's text when its row is shown. `keptMode`: a returning
 * user's Assisted or Autopilot, which stays in force, so the step says so beside what changed (first-run-c12-1).
 */
export interface FirstRunView {
  rows: FirstRunRowState[];
  commands: FirstRunCard | null;
  keptMode?: "assisted" | "autopilot";
  /** The companion's own switch is offered, off, with the rows shown only once it is on (firstRunOffersCompanion). */
  companion?: boolean;
}

/** Home's channels for first run's agreement: main takes them only from the settings window (app/main/first-run.ts). */
export const FIRST_RUN_IPC = {
  /** The rows to draw (FirstRunView). */
  view: "first-run:view",
  /**
   * The agreement: the switches as left, the hash of the commands card the row showed (null without it) and the
   * companion's switch. Main records CONSENT_VERSION (with the companion on, if it was switched on), then each row left
   * on through its own card's record, and answers FirstRunDone.
   */
  agree: "first-run:agree",
} as const;
