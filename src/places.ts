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

export const isPlace = (path: string, all: Place[]) => all.some((p) => p.path === path);

// A folder as people read it: the place it is in by its name, then the folders down to it ("SANDISK › ROMs › psx").
// `internal` names internal storage; a folder in no place keeps its path.
export function trail(path: string, all: Place[], internal: string): string {
  const inside = (p: Place) => p.path !== undefined && (path === p.path || path.startsWith(`${p.path}/`));
  // The longest place wins: a card mounted inside the home folder is the card.
  const place = all.filter(inside).sort((a, b) => b.path!.length - a.path!.length)[0];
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
