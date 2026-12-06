import type { Candidate, Folder, Root, Volume } from "./cli";

// Where the picker starts from: internal storage and the removable volumes. One that is not mounted has no path:
// it is mounted before it can be opened.
export interface Place {
  kind: "internal" | "card" | "usb";
  name: string; // empty for internal storage
  path?: string;
  device?: string; // of a removable volume, to mount or eject it
  free?: number;
}

export function places(internal: Root | undefined, volumes: Volume[]): Place[] {
  const found: Place[] = internal ? [{ kind: "internal", name: "", path: internal.path, free: internal.free }] : [];
  for (const v of volumes) {
    found.push({
      kind: v.usb ? "usb" : "card",
      name: v.name,
      device: v.device,
      ...(v.path !== null && { path: v.path }),
      ...(v.free !== null && { free: v.free }),
    });
  }
  return found;
}

export interface Held {
  count: number;
  size: number;
}

export const isPlace = (path: string, all: Place[]) => all.some((p) => p.path === path);

// The place a path is in. The longest one wins: a card mounted inside the home folder is the card.
export function placeOf(path: string, all: Place[]): Place | undefined {
  const inside = (p: Place) => p.path !== undefined && (path === p.path || path.startsWith(`${p.path}/`));
  return all.filter(inside).sort((a, b) => b.path!.length - a.path!.length)[0];
}

// How many games each place holds and the bytes they take, by the place's path.
export function gamesIn(games: { path: string; size: number }[], all: Place[]): Map<string, Held> {
  const held = new Map<string, Held>();
  for (const game of games) {
    const at = placeOf(game.path, all)?.path;
    if (at === undefined) continue;
    const so = held.get(at) ?? { count: 0, size: 0 };
    held.set(at, { count: so.count + 1, size: so.size + game.size });
  }
  return held;
}

// A folder as people read it: the place it is in by its name, then the folders down to it ("SANDISK › ROMs › psx").
// `internal` names internal storage; a folder in no place keeps its path.
export function trail(path: string, all: Place[], internal: string): string {
  const place = placeOf(path, all);
  if (!place) return path;
  const rest = path.slice(place.path!.length).split("/").filter(Boolean);
  return [place.name || internal, ...rest].join(" › ");
}

// What the picker lists of a folder: folders to walk into, then what can be chosen there.
export type Row =
  | { kind: "folder" | "file"; name: string; path: string }
  | { kind: "game"; name: string; path: string; file: string };

// A folder's rows when games are picked: its folders, then the files and folders that may be games, by title. A
// folder that is a game (a PS3 dump) is a game: it is chosen, not walked into.
export function gameRows(entries: Folder["entries"], candidates: Candidate[]): Row[] {
  const games = new Set(candidates.map((c) => c.path));
  const folders: Row[] = entries
    .filter((e) => e.dir && !games.has(e.path))
    .map((e) => ({ kind: "folder", name: e.name, path: e.path }));
  const found: Row[] = candidates.map((c) => ({
    kind: "game",
    name: c.title,
    path: c.path,
    file: c.path.slice(c.path.lastIndexOf("/") + 1),
  }));
  return [...folders, ...found];
}

// Rows the picker draws at first, and adds each time the list's end comes into view: a folder may hold thousands.
export const WINDOW = 60;

// How many rows to draw for the one at `index` to be among them: whole windows, as scrolling down adds them.
export const windowTo = (index: number): number => (Math.floor(Math.max(index, 0) / WINDOW) + 1) * WINDOW;

// A folder with more rows than this has a search field: fewer fit a screen or two.
export const SEARCH_FROM = 30;

// The rows whose name, or file, has the query in it, whatever the case. An empty query leaves every row.
export function matching(rows: Row[], query: string): Row[] {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return rows;
  const has = (text: string) => text.toLocaleLowerCase().includes(q);
  return rows.filter((r) => has(r.name) || (r.kind === "game" && has(r.file)));
}

// What a pick of games searches: the files and folders ticked in a folder, in its order; nothing ticked, the folder.
export function toSearch(folder: string, rows: Row[], ticked: ReadonlySet<string>): string[] {
  const picked = rows.filter((r) => ticked.has(r.path)).map((r) => r.path);
  return picked.length > 0 ? picked : [folder];
}

// The ticks after one on a row is toggled: a game and a folder alike.
export function toggle(ticked: ReadonlySet<string>, path: string): Set<string> {
  const next = new Set(ticked);
  if (!next.delete(path)) next.add(path);
  return next;
}
