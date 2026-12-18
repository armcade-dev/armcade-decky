import type { CliError, RaAchievement, RaGame, RaItem, RaProgress, RaShow, RaStory } from "./cli";

// What the Games list shows beside a game: its achievements, unlocked of total. `unlocked` absent: signed out.
export type RaMark = { unlocked?: number; total: number };

export function raMark(item: RaItem | undefined): RaMark | undefined {
  if (!item?.game) return undefined;
  const { achievements: total } = item.game;
  return item.progress ? { unlocked: item.progress.unlocked, total } : { total };
}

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

// Each group keeps the CLI's order.
export function achievementGroups(list: RaAchievement[]): { unlocked: RaAchievement[]; locked: RaAchievement[] } {
  return { unlocked: list.filter((a) => a.unlocked), locked: list.filter((a) => !a.unlocked) };
}
