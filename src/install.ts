import type { CliError, CoreStatus, SystemStatus } from "./cli";

// Where the plugin keeps the games it manages: `<root>/ROMs/<system>`, the folder names ES-DE uses. The CLI knows
// nothing of this layout: it lists, copies and moves in the folders it is given.
export function libraryDir(root: string): string {
  return `${root.replace(/\/+$/, "")}/ROMs`;
}

export function installDir(root: string, system: string): string {
  return `${libraryDir(root)}/${system}`;
}

// The folders an emulator's games are installed into: its systems' in every root.
export function gameDirs(roots: { path: string }[], systems: string[]): string[] {
  return roots.flatMap((r) => systems.map((s) => installDir(r.path, s)));
}

// Bytes a copy of these games takes.
export function needed(games: { size: number }[]): number {
  return games.reduce((sum, g) => sum + g.size, 0);
}

// How far a copy of several games is (0–1), by their bytes: `before` are copied, and `progress` of one of `size`.
export function copied(before: number, size: number, progress: number, total: number): number {
  return total > 0 ? (before + size * progress) / total : 0;
}

// Seconds left of work that is `progress` (0–1) done after `elapsed` seconds, at the pace so far; undefined while
// there is too little to go by, as a first guess off by minutes is worse than none.
export function remaining(elapsed: number, progress: number): number | undefined {
  if (elapsed < 5 || progress < 0.02 || progress >= 1) return undefined;
  return (elapsed * (1 - progress)) / progress;
}

// The root a path is in: the deepest one, as a disk is mounted inside another's folder tree.
export function rootOf<R extends { path: string }>(path: string, roots: R[]): R | undefined {
  return roots
    .filter((r) => path.startsWith(`${r.path.replace(/\/+$/, "")}/`))
    .sort((a, b) => b.path.length - a.path.length)[0];
}

// Whether a game is in a root's ROMs folder: one the plugin keeps, which a search for new games finds again. A
// game added where it was (another folder, a disk that cannot be written) is not.
export function kept(path: string, roots: { path: string }[]): boolean {
  const root = rootOf(path, roots);
  return root !== undefined && path.startsWith(`${libraryDir(root.path)}/`);
}

// The roots games are kept on: internal storage and the cards. A USB disk is a place to bring games from, even one
// that can be written: it leaves with its games.
export function libraryRoots<R extends { path: string }>(roots: R[], volumes: { path: string | null; usb: boolean }[]) {
  const usb = new Set(volumes.filter((v) => v.usb).map((v) => v.path));
  return roots.filter((r) => !usb.has(r.path));
}

// Whether a game is on a disk that may go away: none of the library's (a USB disk). Left there, it plays only
// while that disk is connected.
export function mayLeave(path: string, library: { path: string }[]): boolean {
  return rootOf(path, library) === undefined;
}

// Where picked games are kept unless the user says otherwise: where they are (null), or, with games on a disk
// that may go away, the roomiest of the library's.
export function defaultDest(paths: string[], library: { path: string; free: number }[]): string | null {
  if (!paths.some((p) => mayLeave(p, library))) return null;
  return [...library].sort((a, b) => b.free - a.free)[0]?.path ?? null;
}

// The candidates the CLI did not recognise as games, given the items it listed for them: rejected for good, so a
// search for new games does not read them again. One it could not read, or did not find, may be there next time.
export function notGames(
  paths: string[],
  items: { path: string; kind?: string; reason?: string; files?: string[] }[],
): string[] {
  // A game's files are kept with it: the discs of a multi-disc game, recognised as one under another path.
  const kept = new Set(
    items
      .filter((i) => i.kind === "game" || i.reason === "unreadable" || i.reason === "missing")
      .flatMap((i) => [i.path, ...(i.files ?? [])]),
  );
  return paths.filter((p) => !kept.has(p));
}

// What these games lack that armcade installs: each emulator missing, or a frontend whose core is, with those cores.
// A game runs with its platform's emulator (doctor's status of each system) unless the CLI names another for it (its
// own choice, a format only that one reads): then that one is installed when missing (`emulators list`), not its
// platform's.
export function toInstall(
  systems: SystemStatus[],
  games: { system: string; emulator?: string }[],
  emulators: { id: string; problems: CliError[] }[] = [],
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const platform = new Map(systems.map((s) => [s.system, s.emulator]));
  const own = games.filter((g) => g.emulator && g.emulator !== platform.get(g.system));
  const wanted = new Set(games.filter((g) => !own.includes(g)).map((g) => g.system));
  for (const s of systems) {
    if (!wanted.has(s.system) || !s.emulator) continue;
    const missing = s.problems.some((p) => p.code === "emulator_missing");
    const cores = s.problems.filter((p) => p.code === "core_missing").map((p) => String(p.params?.core));
    if (!missing && cores.length === 0) continue;
    out.set(s.emulator, [...new Set([...(out.get(s.emulator) ?? []), ...cores])]);
  }
  for (const { emulator } of own) {
    const problems = emulators.find((e) => e.id === emulator)?.problems ?? [];
    if (emulator && !out.has(emulator) && problems.some((p) => p.code === "emulator_missing")) out.set(emulator, []);
  }
  return out;
}

// Whether a build, or one of these cores of it, is not installed, as `emulators list` says it.
export function lacks(
  emulators: { id: string; installed: boolean; cores?: CoreStatus[] }[],
  build: string,
  cores: string[],
): boolean {
  const found = emulators.find((e) => e.id === build);
  return !found?.installed || cores.some((id) => !found.cores?.find((c) => c.id === id)?.installed);
}

// The emulators whose install was cancelled and that are still missing, as `emulators list` says it, less the ones
// `told` already names: doctor tells of a platform's emulator, not of one a game has of its own.
export function untoldMissing(
  cancelled: string[],
  told: CliError[],
  emulators: { id: string; problems: CliError[] }[],
): CliError[] {
  const buildOf = (p: CliError) => p.params?.build ?? p.params?.emulator;
  const isTold = (id: string) => told.some((p) => p.code === "emulator_missing" && buildOf(p) === id);
  return emulators
    .filter((e) => cancelled.includes(e.id) && !isTold(e.id))
    .flatMap((e) => e.problems.filter((p) => p.code === "emulator_missing"));
}

// The candidates worth recognising: not a game of the library, nor one the CLI already said is not a game.
export function unknown(candidates: string[], inLibrary: Set<string>, rejected: Set<string>): string[] {
  return candidates.filter((path) => !inLibrary.has(path) && !rejected.has(path));
}

// Where a platform's updates go: the emulator's folder when it is set and on a disk Armcade can write to; else
// `<root>/ROMs/<system>_updates` on the library's root holding most of the platform's games (the first root, internal
// storage, when none does), which the emulator's setting is then pointed at.
export function updatesDest(
  system: string,
  setting: string,
  writable: { path: string }[],
  library: { path: string }[],
  gamePaths: string[],
): { dir: string; set: boolean } {
  if (setting && rootOf(setting, writable)) return { dir: setting, set: false };
  const count = (root: { path: string }) => gamePaths.filter((p) => rootOf(p, library) === root).length;
  const root = [...library].sort((a, b) => count(b) - count(a))[0];
  const dir = root ? installDir(root.path, `${system}_updates`) : "";
  return { dir, set: dir !== "" && dir !== setting };
}
