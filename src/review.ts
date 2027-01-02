// Games to add, by platform: pure, so it is tested without Steam or the CLI.

// Whether a platform's games are ticked: every one, none or some.
export type Check = "all" | "none" | "some";

export interface Platform<T> {
  system: string;
  games: T[];
  chosen: number; // games ticked
  size: number; // bytes of the games ticked
  check: Check;
}

// The platforms of the games, in the order they come, with how many of each are ticked and what those take.
export function platforms<T extends { system: string; path: string; size: number }>(
  games: T[],
  selected: Set<string>,
): Platform<T>[] {
  const groups = new Map<string, Platform<T>>();
  for (const game of games) {
    let group = groups.get(game.system);
    if (!group)
      groups.set(game.system, (group = { system: game.system, games: [], chosen: 0, size: 0, check: "none" }));
    group.games.push(game);
    if (selected.has(game.path)) {
      group.chosen++;
      group.size += game.size;
    }
  }
  for (const group of groups.values())
    group.check = group.chosen === 0 ? "none" : group.chosen === group.games.length ? "all" : "some";
  return [...groups.values()];
}

// What a platform's games need before they are played, in words: nothing (empty), what all of them need, or undefined
// when it is not the same for all, which each game's row tells.
export function sharedNeeds(games: string[][]): string[] | undefined {
  const [first = [], ...rest] = games;
  const shared = first.filter((need) => rest.every((needs) => needs.includes(need)));
  return shared.length > 0 || games.every((needs) => needs.length === 0) ? shared : undefined;
}

// Ticks every one of these games, or, when all of them were, none: what A does on a platform.
export function toggleAll(selected: Set<string>, paths: string[]): Set<string> {
  const next = new Set(selected);
  if (paths.every((p) => next.has(p))) for (const p of paths) next.delete(p);
  else for (const p of paths) next.add(p);
  return next;
}

// Ticks a game, or unticks it.
export function toggleOne(selected: Set<string>, path: string): Set<string> {
  const next = new Set(selected);
  if (!next.delete(path)) next.add(path);
  return next;
}

// How many games of each platform a search has found, with a batch more counted: platforms in the order they come.
export function countFound(counts: [string, number][], batch: { system: string }[]): [string, number][] {
  const next = new Map(counts);
  for (const { system } of batch) next.set(system, (next.get(system) ?? 0) + 1);
  return [...next];
}
