import type { CliError, RaAchievement, RaGame, RaItem, RaProgress, RaShow, RaStory, Unrecognised } from "./cli";

// What the Games list shows beside a game: its achievements, unlocked of total. `unlocked` absent: signed out.
export type RaMark = { unlocked?: number; total: number };

export function raMark(item: RaItem | undefined): RaMark | undefined {
  if (!item?.game) return undefined;
  const { achievements: total } = item.game;
  return item.progress ? { unlocked: item.progress.unlocked, total } : { total };
}

// What `ra list` says of each file, by path; files it did not recognise have nothing to show.
export const raByPath = (items: (RaItem | Unrecognised)[]): Map<string, RaItem> =>
  new Map(items.filter((i): i is RaItem => !("reason" in i)).map((i) => [i.path, i]));

// Whether a game's progress, read on its page, is news to the list's item for it: only then is the list read again.
export const progressDiffers = (known: RaItem | undefined, progress: RaProgress | undefined) =>
  progress !== undefined &&
  (known?.progress === undefined ||
    known.progress.unlocked !== progress.unlocked ||
    known.progress.unlocked_hardcore !== progress.unlocked_hardcore);

export type RaSection =
  | { kind: "none" } // no section: ra_unsupported without a format
  | { kind: "note"; error: CliError } // one line: unknown dump, unhashable, unsupported format, or no game offline
  | {
      kind: "game";
      game: RaGame;
      progress?: RaProgress;
      story?: RaStory;
      next?: RaAchievement;
      signedIn: boolean;
      notice?: CliError; // auth_failed or download_failed, beside what is known
    };

const NOTES = ["ra_unsupported", "ra_unhashable", "ra_dump_unknown", "download_failed"];

export function raSection(show: RaShow): RaSection {
  const { game, problems } = show;
  if (!game) {
    const error = problems.find((p) => NOTES.includes(p.code));
    if (!error) return { kind: "none" };
    if (error.code === "ra_unsupported" && !error.params?.format) return { kind: "none" };
    return { kind: "note", error };
  }
  const notice = problems.find((p) => p.code === "auth_failed" || p.code === "download_failed");
  // Offline, progress is missing but the user may well be signed in: do not ask them to sign in.
  const signedIn = show.progress !== undefined || notice !== undefined;
  const next = show.story?.next;
  return {
    kind: "game",
    game,
    progress: show.progress,
    story: show.story,
    next: next === undefined ? undefined : show.achievements?.find((a) => a.id === next),
    signedIn,
    notice,
  };
}

// What an achievement's row notes under its description: its rarity, earned in hardcore, and its type when it has a
// label (RetroAchievements may add types).
export type TypeLabel = "ra.type_progression" | "ra.type_win_condition" | "ra.type_missable";
const TYPE_LABELS = new Map<string, TypeLabel>([
  ["progression", "ra.type_progression"],
  ["win_condition", "ra.type_win_condition"],
  ["missable", "ra.type_missable"],
]);

export function achievementNotes(a: RaAchievement): { rarity: number; hardcore: boolean; type?: TypeLabel } {
  const type = a.type === undefined ? undefined : TYPE_LABELS.get(a.type);
  return { rarity: a.rarity, hardcore: a.unlocked_hardcore, ...(type ? { type } : {}) };
}

// How far through the set, in percent.
export const progressPercent = (game: RaGame, progress: RaProgress) =>
  game.achievements ? (100 * progress.unlocked) / game.achievements : 0;

// Each group keeps the CLI's order.
export function achievementGroups(list: RaAchievement[]): { unlocked: RaAchievement[]; locked: RaAchievement[] } {
  return { unlocked: list.filter((a) => a.unlocked), locked: list.filter((a) => !a.unlocked) };
}
