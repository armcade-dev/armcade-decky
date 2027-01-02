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

// Where a player stands in a game, in one row: the story's next achievement while there is one, else all they unlocked.
// undefined signed out, or for a game with no achievements.
export interface Standing {
  next?: RaAchievement;
  unlocked: number;
  total: number;
}

export function standing(show: RaShow): Standing | undefined {
  const section = raSection(show);
  if (section.kind !== "game" || !section.progress || section.game.achievements === 0) return undefined;
  const { story, next, progress, game } = section;
  if (story && next) return { next, unlocked: story.unlocked, total: story.total };
  return { unlocked: progress.unlocked, total: game.achievements };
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

// The points of the unlocked achievements.
export const earnedPoints = (list: RaAchievement[]) => list.reduce((sum, a) => sum + (a.unlocked ? a.points : 0), 0);

// The story's bar: a segment per step, then the win condition's. With the list, its progression achievements in
// RetroAchievements' order, and one win segment earned once any win condition is. Without it, the story's counts:
// the unlocked steps first, and the win earned only once the game is beaten, as the story does not say which step
// was unlocked.
export type StorySegment = "earned" | "locked" | "win" | "win_earned";

export function storySegments(story: RaStory, achievements?: RaAchievement[]): StorySegment[] {
  if (achievements?.length) {
    const segments: StorySegment[] = achievements
      .filter((a) => a.type === "progression")
      .map((a) => (a.unlocked ? "earned" : "locked"));
    const wins = achievements.filter((a) => a.type === "win_condition");
    if (wins.length) segments.push(wins.some((a) => a.unlocked) ? "win_earned" : "win");
    return segments;
  }
  const steps = story.win_condition ? story.total - 1 : story.total;
  const segments: StorySegment[] = Array.from({ length: steps }, (_, i) => (i < story.unlocked ? "earned" : "locked"));
  if (story.win_condition) segments.push(story.beaten ? "win_earned" : "win");
  return segments;
}

// The full list's tabs. The story is what beats the game: progression and win conditions.
export type AchievementTab = "all" | "pending" | "earned" | "story" | "missable";
const TABS: Record<AchievementTab, (a: RaAchievement) => boolean> = {
  all: () => true,
  pending: (a) => !a.unlocked,
  earned: (a) => a.unlocked,
  story: (a) => a.type === "progression" || a.type === "win_condition",
  missable: (a) => a.type === "missable",
};

// Each tab keeps RetroAchievements' order.
export const inTab = (list: RaAchievement[], id: AchievementTab) => list.filter(TABS[id]);

// Every tab with achievements in it; all, always. Signed out the CLI gives no list, so no tabs.
export const achievementTabs = (list: RaAchievement[]): { id: AchievementTab; count: number }[] =>
  (Object.keys(TABS) as AchievementTab[])
    .map((id) => ({ id, count: inTab(list, id).length }))
    .filter((tab) => tab.id === "all" || tab.count > 0);

// The card's percent, whole: 100 only once all are unlocked, and at least 1 once one is.
export function shownPercent(game: RaGame, progress: RaProgress): number {
  const percent = Math.floor(progressPercent(game, progress));
  return progress.unlocked > 0 ? Math.max(1, percent) : percent;
}

// How many players have an achievement, in whole percent: "<1" rather than a 0 that says nobody.
export const rarityText = (rarity: number) => (rarity < 0.5 ? "<1" : String(Math.round(rarity)));
