// The library's games and what the Games list does with them: pure, so it is tested without Steam or the CLI.
import type { CliError, Emulator, GameDetail } from "./cli";
import type { Shortcut } from "./steam";

// A game of the library: its Steam shortcut and what the CLI says of its file.
export interface LibraryGame {
  shortcut: Shortcut;
  hidden: boolean;
  game?: GameDetail; // absent: the CLI cannot show it, `error` says why
  error?: CliError;
}

export interface Library {
  games: LibraryGame[];
  emulators: Emulator[];
}

export const problemsOf = (g: LibraryGame): CliError[] => (g.error ? [g.error] : (g.game?.problems ?? []));

// A game with settings or an emulator of its own.
export const hasOwn = (g: LibraryGame): boolean =>
  !!g.game && (g.game.emulator_choice === "game" || g.game.settings.some((s) => s.from === "game"));

export type Show = "all" | "problems" | "hidden" | "own" | "unidentified";

export function matches(g: LibraryGame, show: Show): boolean {
  switch (show) {
    case "problems":
      return problemsOf(g).length > 0;
    case "hidden":
      return g.hidden;
    case "own":
      return hasOwn(g);
    case "unidentified":
      return !!g.game && !g.game.identity;
    default:
      return true;
  }
}

export interface Filter {
  system?: string;
  show: Show;
  query: string;
  order: "name" | "platform";
}

// The games a filter leaves, in its order. `systems` gives the platforms' order.
export function filtered(games: LibraryGame[], filter: Filter, systems: string[]): LibraryGame[] {
  const query = filter.query.trim().toLocaleLowerCase();
  const rank = (g: LibraryGame) => (g.game ? systems.indexOf(g.game.system) : systems.length);
  const byName = (a: LibraryGame, b: LibraryGame) => a.shortcut.name.localeCompare(b.shortcut.name);
  return games
    .filter(
      (g) =>
        (!filter.system || g.game?.system === filter.system) &&
        matches(g, filter.show) &&
        (!query || g.shortcut.name.toLocaleLowerCase().includes(query)),
    )
    .sort(filter.order === "platform" ? (a, b) => rank(a) - rank(b) || byName(a, b) : byName);
}

// The platforms that have games, in the order of their first game by `systems`, with how many each has.
export function platformCounts(games: LibraryGame[], systems: string[]): [system: string, count: number][] {
  const counts = new Map<string, number>();
  for (const g of games) if (g.game) counts.set(g.game.system, (counts.get(g.game.system) ?? 0) + 1);
  const rank = (s: string) => (systems.includes(s) ? systems.indexOf(s) : systems.length);
  return [...counts].sort((a, b) => rank(a[0]) - rank(b[0]));
}
