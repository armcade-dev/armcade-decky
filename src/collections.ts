// What Steam's collections per platform are to hold: pure, so it is tested without Steam.
import type { LibraryGame } from "./filter";

// The apps of each platform's collection, by system: the platform's games. A game the CLI cannot show (its disk
// is not connected) has no system to go by and stays in the collection that holds it (`current`, the apps each
// existing collection has). A platform left with no apps is not here: its collection goes.
export function platformApps(games: LibraryGame[], current: Record<string, number[]>): Record<string, number[]> {
  const unreadable = new Set(games.filter((g) => !g.game).map((g) => g.shortcut.appid));
  const apps: Record<string, number[]> = {};
  for (const [system, held] of Object.entries(current)) {
    const kept = held.filter((appid) => unreadable.has(appid));
    if (kept.length) apps[system] = kept;
  }
  for (const g of games) if (g.game) (apps[g.game.system] ??= []).push(g.shortcut.appid);
  return apps;
}

// The apps to add to a collection and to take out of it, for it to hold `wanted`.
export function changes(held: number[], wanted: number[]): { add: number[]; remove: number[] } {
  return { add: wanted.filter((a) => !held.includes(a)), remove: held.filter((a) => !wanted.includes(a)) };
}
