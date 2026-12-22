// The library's games and what the Games list does with them: pure, so it is tested without Steam or the CLI.
import type { CliError, Emulator, Game, SystemStatus } from "./cli";
import type { Shortcut } from "./steam";

// A game of the library: its Steam shortcut and what the CLI says of its file.
export interface LibraryGame {
  shortcut: Shortcut;
  hidden: boolean;
  game?: Game; // absent: the CLI cannot read it, `error` says why; its problems are its platform's and its own
  error?: CliError;
}

export interface Library {
  games: LibraryGame[];
  emulators: Emulator[];
  spare: Shortcut[]; // entries on the discs of a game that has one as a whole: to remove, once the user agrees
}

export const problemsOf = (g: LibraryGame): CliError[] => (g.error ? [g.error] : (g.game?.problems ?? []));

// A game with settings or an emulator of its own.
export const hasOwn = (g: LibraryGame): boolean => !!g.game?.own;

const parent = (path: string) => path.slice(0, path.lastIndexOf("/")) || "/";

// The folders to list for a library: each shortcut's, once. Listed alone (not their subfolders), they hold every
// game of the library and little else, in a few listings however many games there are.
export const libraryDirs = (paths: string[]): string[] => [...new Set(paths.map(parent))];

// Games with their platform's problems (doctor's: an emulator, a BIOS or keys missing) before their own. A game the
// CLI says runs with another emulator than its platform's (its own choice, a format only that one reads) has that
// emulator's problems instead, from `emulators list`.
export function withPlatform(
  games: Game[],
  systems: SystemStatus[],
  emulators: { id: string; problems: CliError[] }[] = [],
): Game[] {
  const platform = new Map(systems.map((s) => [s.system, s]));
  return games.map((g) => {
    const status = platform.get(g.system);
    const shared =
      g.emulator && g.emulator !== status?.emulator
        ? (emulators.find((e) => e.id === g.emulator)?.problems ?? [])
        : (status?.problems ?? []);
    return { ...g, problems: [...shared, ...(g.problems ?? [])] };
  });
}

// Each shortcut with what the listing says of its file: the game, with its platform's problems (doctor's), or its
// own emulator's, before its own; or why there is none (the file is gone, or is no game). A shortcut on one of a
// game's files is that game's: a disc of a multi-disc game listed as one.
export function joinLibrary(
  shortcuts: Shortcut[],
  hidden: (appid: number) => boolean,
  items: (Game | { path: string; reason: string })[],
  systems: SystemStatus[],
  emulators: { id: string; problems: CliError[] }[] = [],
): LibraryGame[] {
  const byPath = new Map(items.map((i) => [i.path, i]));
  const byFile = new Map(items.flatMap((i) => ("files" in i ? i.files.map((f) => [f, i] as const) : [])));
  return shortcuts.map((shortcut) => {
    const item = byPath.get(shortcut.path) ?? byFile.get(shortcut.path);
    const entry = { shortcut, hidden: hidden(shortcut.appid) };
    if (!item) return { ...entry, error: { code: "game_missing", params: { path: shortcut.path }, message: "" } };
    if (!("system" in item) || item.kind !== "game")
      return { ...entry, error: { code: "game_unknown", params: { path: shortcut.path }, message: "" } };
    return { ...entry, game: withPlatform([item], systems, emulators)[0] };
  });
}

export interface Filter {
  system?: string;
  problems?: boolean; // only the games something stops
  query: string;
}

// The games a filter leaves, by name.
export function filtered(games: LibraryGame[], filter: Filter): LibraryGame[] {
  const query = filter.query.trim().toLocaleLowerCase();
  const byName = (a: LibraryGame, b: LibraryGame) => a.shortcut.name.localeCompare(b.shortcut.name);
  return games
    .filter(
      (g) =>
        (!filter.system || g.game?.system === filter.system) &&
        (!filter.problems || problemsOf(g).length > 0) &&
        (!query || g.shortcut.name.toLocaleLowerCase().includes(query)),
    )
    .sort(byName);
}

// The platforms that have games, in the order of their first game by `systems`, with how many each has.
export function platformCounts(games: LibraryGame[], systems: string[]): [system: string, count: number][] {
  const counts = new Map<string, number>();
  for (const g of games) if (g.game) counts.set(g.game.system, (counts.get(g.game.system) ?? 0) + 1);
  const rank = (s: string) => (systems.includes(s) ? systems.indexOf(s) : systems.length);
  return [...counts].sort((a, b) => rank(a[0]) - rank(b[0]));
}
