// A game that failed to start, told after the fact: when Steam says one of Armcade's games stopped, the CLI is asked
// how its last run went (`run --last`), and a failed one is explained with what solves it. Nothing of a launch is
// touched, so nothing here can keep a game from starting: at worst, nothing is said.
//
// Pure: what the CLI answered, and what to do about it. Steam and the dialog are in FailedRun.tsx.
import type { CliError } from "./cli";

// How long before its game stopped a failed run counts as that stop's: a run fails within the second, or after
// installing its emulator, and is recorded as it fails. An older record is another launch's.
export const WINDOW = 30_000;
// The clock that stamped the record is the one read here; this much ahead is still now.
const AHEAD = 2_000;

export interface FailedRun {
  path: string; // as the CLI resolved it, or `bios:<system>`, `emulator:<id>`
  at: string;
  error: CliError;
}

// The failed run `run --last` tells of, if it failed just now: none for a run that started, an old record, no
// record, or an answer that is not one.
export function failedRun(answer: unknown, now: number): FailedRun | undefined {
  const a = answer as { ok?: unknown; data?: { path?: unknown; at?: unknown; status?: unknown; error?: unknown } };
  if (a?.ok !== true || a.data?.status !== "failed") return undefined;
  const { path, at } = a.data;
  const error = a.data.error as Partial<CliError> | undefined;
  if (typeof path !== "string" || typeof at !== "string" || typeof error?.code !== "string") return undefined;
  const age = now - Date.parse(at);
  if (!(age >= -AHEAD && age <= WINDOW)) return undefined; // not a date: neither
  return { path, at, error: { code: error.code, params: error.params, message: String(error.message ?? "") } };
}

// Whether the run was of this game: the CLI records the path with its links followed, which `games show` gives
// (`shown`), and a shortcut holds as the user gave it.
export const ofGame = (run: FailedRun, shortcut: string, shown?: string): boolean =>
  run.path === shortcut || (shown !== undefined && run.path === shown);

// What the dialog offers besides the reason: to prepare the game, to open its page in Armcade (which shows what is
// wrong and solves it), or only to close.
export type Offer = "prepare" | "page" | "close";

// Failures the game's page solves, or says more of.
const ON_PAGE = new Set([
  "system_files_missing",
  "game_unsupported",
  "download_failed",
  "build_unavailable",
  "disk_low",
  "invalid_file",
  "emulator_unsupported",
]);

// What to offer for a failure, or undefined to say nothing: a launch the user stopped is no failure to them.
// `game`: as `games show` gives it, if it did. Preparing one the installed build cannot run, or that nothing says it
// can, would take minutes for nothing. `preparing`: a game is being prepared, and there is one at a time.
export function offerFor(
  code: string,
  game: { problems?: readonly { code: string }[] } | undefined,
  preparing: boolean,
): Offer | undefined {
  if (code === "cancelled") return undefined;
  if (code === "game_not_prepared") {
    const runs = game !== undefined && !game.problems?.some((p) => p.code === "game_unsupported");
    return runs && !preparing ? "prepare" : "page";
  }
  return ON_PAGE.has(code) ? "page" : "close";
}

// The failures told already: Steam may say twice that a game stopped, and each is told once.
export function createTold() {
  const told = new Set<string>();
  return (run: FailedRun): boolean => {
    const key = `${run.at}\n${run.path}`;
    if (told.has(key)) return false;
    told.add(key);
    return true;
  };
}
