// Multi-disc games as one: what the library's shortcuts need for the CLI's disc sets. Pure, so it is tested without
// Steam or the CLI.
import type { Game } from "./cli";
import type { Shortcut } from "./steam";

// A shortcut to point at the set its disc is of.
export interface SetMove {
  shortcut: Shortcut;
  to: string; // the set's path
}

// What the shortcuts on the discs of the listed sets (the games the CLI gives `discs` for) become. A set with no shortcut of its own takes the one of
// its first disc that has one (the same appid: playtime and artwork stay); the others on its discs are `spare`,
// entries of a game the library now shows once. It looks only at what is there, so a migration cut short ends
// when run again.
export function setMoves(
  shortcuts: Shortcut[],
  items: (Game | { path: string })[],
): { moves: SetMove[]; spare: Shortcut[] } {
  const paths = new Set(shortcuts.map((s) => s.path));
  const moves: SetMove[] = [];
  const spare: Shortcut[] = [];
  for (const item of items) {
    if (!("discs" in item) || !item.discs) continue;
    const order = new Map(item.discs.map((d, i) => [d.path, i]));
    const onDiscs = shortcuts.filter((s) => order.has(s.path)).sort((a, b) => order.get(a.path)! - order.get(b.path)!);
    if (onDiscs.length === 0) continue;
    const kept = paths.has(item.path) ? 0 : 1;
    if (kept) moves.push({ shortcut: onDiscs[0], to: item.path });
    spare.push(...onDiscs.slice(kept));
  }
  return { moves, spare };
}

// Whether two readings of the library left the same entries spare.
export const sameEntries = (a: Shortcut[], b: Shortcut[]): boolean =>
  a.length === b.length && a.every((x) => b.some((y) => y.appid === x.appid));

// Whether a path is a disc set's: its playlist, which may not be a file yet. With sets off the CLI does not list
// it, and only it can say what it holds.
export const isSetPath = (path: string): boolean => path.toLowerCase().endsWith(".m3u");
