// What the artwork picker decides without the network: which images fit each of Steam's four pictures of a game,
// and which games a search offers. Pure, so it is tested on its own.

export interface Image {
  url: string;
  thumb?: string; // a small copy, for a grid of many
  width: number;
  height: number;
  mime?: string;
  language?: string;
  nsfw?: boolean;
  humor?: boolean;
}

// The pictures Steam keeps for a game: its cover, its wide header, the background of its page, its logo.
export type Kind = "capsule" | "header" | "hero" | "logo";

export interface Slot {
  kind: Kind;
  source: "grids" | "heroes" | "logos"; // the SteamGridDB list its images come from
  fits: (image: Image) => boolean;
  width: number; // the size Steam stores it at
  height?: number; // none: keep the image's aspect (logos)
}

const near = (image: Image, ratio: number) => Math.abs(image.width / image.height - ratio) < 0.05;

export const SLOTS: Slot[] = [
  { kind: "capsule", source: "grids", fits: (i) => near(i, 600 / 900), width: 600, height: 900 },
  { kind: "header", source: "grids", fits: (i) => near(i, 920 / 430), width: 920, height: 430 },
  { kind: "hero", source: "heroes", fits: () => true, width: 1920, height: 620 },
  { kind: "logo", source: "logos", fits: () => true, width: 1280 },
];

// The images a slot can take, best first. The proxy does not apply filters and zeroes votes: the API's order is
// kept and the filtering is done here. Static images only, the user's language first, then English.
export function usable(images: Image[], slot: Slot, language: string): Image[] {
  const fit = images.filter(
    (i) => !i.nsfw && !i.humor && (i.mime === undefined || /png|jpe?g/.test(i.mime)) && i.width > 0 && slot.fits(i),
  );
  const rank = (i: Image) => (i.language === language ? 0 : i.language === "en" ? 1 : 2);
  return [...fit].sort((a, b) => rank(a) - rank(b));
}

// A game artwork can be taken from: SteamGridDB's id and name, and its platform when the search knew it.
export interface Match {
  id: number;
  name: string;
  system?: string;
  types?: string[]; // the stores SteamGridDB knows it in ("steam", "eshop"…)
}

// A DAT entry's name as a title: "Legend of Zelda, The - The Wind Waker (USA, Canada)" is
// "The Legend of Zelda - The Wind Waker".
export function datTitle(name: string): string {
  const bare = name.replace(/\s*[([][^)\]]*[)\]]/g, "").trim();
  return bare.replace(/^(.*?), (The|A|An)\b/, "$2 $1");
}

// The games a search offers: the ones of the game's platform first, then the rest, each SteamGridDB game once.
export function mergeMatches(ofPlatform: Match[], others: Match[]): Match[] {
  const seen = new Set<number>();
  return [...ofPlatform, ...others].filter((m) => !seen.has(m.id) && !!seen.add(m.id));
}

// The newest consoles, whose remakes often keep the name of the game they remake.
const REMAKES = new Set(["switch", "switch2"]);

// The matches of a search with the game's own first. Link's Awakening is two games to SteamGridDB, which says neither
// their platform nor their year: the Game Boy's came first. Its ids grow with time, so among the ones named as the
// first, the newest is the remake. Not when the first is on Steam too: that one is the Switch's (Resident Evil 4), and
// the newer a remake the Switch has not.
export function ownFirst(matches: Match[], system?: string): Match[] {
  const first = matches[0];
  if (!first || !system || !REMAKES.has(system) || first.types?.includes("steam")) return matches;
  const named = (m: Match) => m.name.toLowerCase() === first.name.toLowerCase();
  const own = matches.filter(named).reduce((a, b) => (b.id > a.id ? b : a));
  return [own, ...matches.filter((m) => m !== own)];
}

// A URL for Decky's fetchNoCors, whose backend decodes the URL once more than it should: "%26" would reach the
// server as "&" and cut the query ("Mario & Luigi" searched as "Mario "). Escaping every "%" undoes that decode.
export function forDecky(url: string): string {
  return url.replace(/%/g, "%25");
}
