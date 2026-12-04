// Where the plugin keeps the games it manages: `<root>/ROMs/<system>`, the folder names ES-DE uses. The CLI knows
// nothing of this layout: it lists, copies and moves in the folders it is given.
export function libraryDir(root: string): string {
  return `${root.replace(/\/+$/, "")}/ROMs`;
}

export function installDir(root: string, system: string): string {
  return `${libraryDir(root)}/${system}`;
}

// Bytes a copy of these games takes.
export function needed(games: { size: number }[]): number {
  return games.reduce((sum, g) => sum + g.size, 0);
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

// Whether a game is on a disk that may go away, outside a ROMs folder: picked from a USB disk or a card passing by.
// Left there, it plays only while that disk is connected.
export function mayLeave(path: string, roots: { path: string; removable: boolean }[]): boolean {
  return !kept(path, roots) && rootOf(path, roots)?.removable !== false;
}

// Where games picked from a folder are kept unless the user says otherwise: where they are (null), or, for games
// on a disk that may go away, the roomiest of the other disks.
export function defaultDest(paths: string[], roots: { path: string; removable: boolean; free: number }[]) {
  if (!paths.some((p) => mayLeave(p, roots))) return null;
  const sources = new Set(paths.map((p) => rootOf(p, roots)?.path));
  const others = roots.filter((r) => !sources.has(r.path)).sort((a, b) => b.free - a.free);
  return others[0]?.path ?? null;
}

// What the CLI answers for a file that is not a game (an update, a file of another kind). Any other error (a
// disk that failed to read) may be gone next time: the file is asked about again.
export function notAGame(code: string): boolean {
  return code === "game_unknown" || code === "not_a_game";
}

// The candidates worth recognising: not a game of the library, nor one the CLI already said is not a game.
export function unknown(candidates: string[], inLibrary: Set<string>, rejected: Set<string>): string[] {
  return candidates.filter((path) => !inLibrary.has(path) && !rejected.has(path));
}

// Games by platform, platforms and games in the order they come: what a review of many games is read by.
export function bySystem<T extends { system: string }>(games: T[]): [system: string, games: T[]][] {
  const groups = new Map<string, T[]>();
  for (const game of games) groups.set(game.system, [...(groups.get(game.system) ?? []), game]);
  return [...groups];
}
