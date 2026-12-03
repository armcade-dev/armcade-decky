import type { Root, Volume } from "./cli";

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
