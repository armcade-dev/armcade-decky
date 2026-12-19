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

// Each platform's collection and the apps of the library it holds here, by system. A platform's collection is the one
// saved for it while it is there; with the setting on, else the one by its name (from another device, or the
// user's): Steam keeps one collection by a name, and making one would delete that one. With the setting off, none is
// looked for: a collection of the user's by a platform's name is not Armcade's. Only the library's apps (`ours`) are
// held: whatever else a collection holds is the user's and stays.
export function heldCollections(
  saved: Record<string, string>,
  systems: string[],
  on: boolean,
  ours: Set<number>,
  steam: { apps(id: string): number[] | undefined; named(system: string): string | undefined },
): { ids: Record<string, string>; held: Record<string, number[]> } {
  const ids: Record<string, string> = {};
  const held: Record<string, number[]> = {};
  for (const system of new Set([...Object.keys(saved), ...(on ? systems : [])])) {
    const id = saved[system] && steam.apps(saved[system]) ? saved[system] : on ? steam.named(system) : undefined;
    const apps = id && steam.apps(id);
    if (!id || !apps) continue;
    ids[system] = id;
    held[system] = apps.filter((a) => ours.has(a));
  }
  return { ids, held };
}

// What to do with each platform's collection, from the apps each one there is holds here (`held`) and the ones it is
// to hold (`wanted`). A collection is never deleted: it is the account's, and on another device it holds that
// device's games, which are not seen here (Steam keeps a collection's shortcuts per device). One whose platform has
// no games here is only emptied of what it holds here, and forgotten.
export type CollectionStep =
  | { system: string; create: number[] }
  | { system: string; add: number[]; remove: number[]; forget: boolean };

export function collectionSteps(held: Record<string, number[]>, wanted: Record<string, number[]>): CollectionStep[] {
  const steps: CollectionStep[] = [];
  for (const system of new Set([...Object.keys(held), ...Object.keys(wanted)])) {
    if (!held[system]) steps.push({ system, create: wanted[system] });
    else steps.push({ system, ...changes(held[system], wanted[system] ?? []), forget: !wanted[system] });
  }
  return steps;
}
