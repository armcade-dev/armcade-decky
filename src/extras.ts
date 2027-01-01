// Updates and DLC (Switch files, PSP DLC folders, 3DS CIAs and installed titles): which of those found in a folder
// belong to games of the library, and which to copy. Pure, so it is tested without Steam or the CLI. Where they go is
// install.ts's `updatesDest`.

import type { CliError } from "./cli";

// An update or DLC as `games list --long --kind update,dlc` gives it.
export interface Extra {
  path: string;
  kind: "update" | "dlc";
  identity?: string; // its own ("switch:0100152000022800")
  base?: string; // its game's ("switch:0100152000022000")
  version?: number; // Switch: 65536 per release (see `release`); 3DS: its TMD's (see `updateVersion`)
  title: string;
  files: string[];
  size: number;
  problems?: CliError[]; // why it cannot be played as it is (a 3DS CIA still encrypted): never copied
}

// One extra in the review: whether the updates folder has it already, and whether it is ticked to copy. One with
// problems is shown, with them, and never ticked.
export interface Offer {
  extra: Extra;
  present: boolean;
  picked: boolean;
}

export interface GameExtras {
  identity: string;
  title: string;
  offers: Offer[]; // the updates, newest first, then the DLC
}

// Whether a game reads the updates and DLC copied to an emulator's folder: it runs with a build of that program
// (builds share their folder), or with one that takes them from there (`extras_from`: a package Peanuts Native prepares).
// A game another emulator runs (a .nup, with Banana Native) would never see them. A CLI that does not say what runs a
// game: as before, every game does.
export function readsExtras(
  game: { emulator?: string; extras_from?: string[] },
  emulator: string,
  emulators: { id: string; adapter: string }[],
): boolean {
  if (!game.emulator) return true;
  const program = (id: string) => emulators.find((e) => e.id === id)?.adapter ?? id;
  return program(game.emulator) === program(emulator) || !!game.extras_from?.includes(program(emulator));
}

// The release number of an update, the one players know it by: its version counts 65536 per release, so v1507328
// is release 23. The version shown in game ("1.2.0") is not in the file.
export const release = (version: number): number => Math.floor(version / 65536);

// What an update is known by: a Switch update's release ("23"), a 3DS update's version as the eShop gives it
// (its TMD's 2112 is "2.4.0": 6 bits major, 6 minor, 4 micro); "" when its file gives none.
export function updateVersion(extra: Extra): string {
  if (extra.version === undefined) return "";
  if (systemOf(extra) === "n3ds") {
    const v = extra.version;
    return `${v >> 10}.${(v >> 4) & 0x3f}.${v & 0xf}`;
  }
  return String(release(extra.version));
}

// The platform an extra is for, from its game's identity ("switch:0100152000022000" → "switch"); "" when unknown.
export const systemOf = (extra: Extra): string => extra.base?.split(":")[0] ?? "";

// The updates and DLC among the items of a listing.
export function extrasIn(items: object[]): Extra[] {
  return items.filter((i) => "kind" in i && (i.kind === "update" || i.kind === "dlc")) as Extra[];
}

// Whether an extra can be copied: one with problems would not play.
export const usable = (extra: Extra): boolean => !extra.problems?.length;

// Whether a file of an extra's name where it goes may be another extra: without an identity (PSP DLC, whose packs all
// take their game's ID as name) only the name says it is there, so one not copied for its name is worth telling.
export const nameClash = (extra: Extra): boolean => extra.identity === undefined;

const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

// The extras found that belong to games of the library, by game; and how many belong to none. An extra is present
// when the updates folder has a file of its name, or the same content (identity, and version for an update). Ticked:
// the newest update that has no problems, unless one as new is there, and every DLC that is not and has none.
export function matchExtras(
  found: Extra[],
  games: { identity?: string; title: string }[],
  present: Extra[],
): { games: GameExtras[]; others: number } {
  const names = new Set(present.map((e) => fileName(e.path)));
  const isPresent = (e: Extra) =>
    names.has(fileName(e.path)) ||
    present.some((p) => p.identity === e.identity && p.identity !== undefined && p.version === e.version);
  const newestThere = (base: string) =>
    Math.max(-1, ...present.filter((p) => p.kind === "update" && p.base === base).map((p) => p.version ?? 0));

  const out: GameExtras[] = [];
  let others = 0;
  for (const extra of found) {
    const game = extra.base ? games.find((g) => g.identity === extra.base) : undefined;
    if (!game || !extra.base) {
      others++;
      continue;
    }
    let entry = out.find((g) => g.identity === extra.base);
    if (!entry) out.push((entry = { identity: extra.base, title: game.title, offers: [] }));
    entry.offers.push({ extra, present: isPresent(extra), picked: false });
  }
  for (const entry of out) {
    const updates = entry.offers
      .filter((o) => o.extra.kind === "update")
      .sort((a, b) => (b.extra.version ?? 0) - (a.extra.version ?? 0));
    const dlc = entry.offers.filter((o) => o.extra.kind === "dlc");
    const newest = updates.find((o) => usable(o.extra));
    if (newest && !newest.present && (newest.extra.version ?? 0) > newestThere(entry.identity)) newest.picked = true;
    for (const o of dlc) o.picked = !o.present && usable(o.extra);
    entry.offers = [...updates, ...dlc];
  }
  return { games: out, others };
}

// The paths of the offers ticked by default.
export function ticked(games: GameExtras[]): Set<string> {
  return new Set(games.flatMap((g) => g.offers.filter((o) => o.picked).map((o) => o.extra.path)));
}
