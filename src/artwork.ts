// Artwork for a game's shortcut from PlayMatch (RetroRealm): a keyless proxy of SteamGridDB's API.
import { fetchNoCors, toaster } from "@decky/api";
import { language, tn } from "./i18n";
import { datTitle, forDecky, mergeMatches, ownFirst, SLOTS, usable } from "./artworkPick";
import type { Image, Kind, Match, Slot } from "./artworkPick";
import { createStore } from "./store";

// Counts the games given artwork, for what shows a cover to read it again.
export const artworkChanges = createStore(0);

const BASE = "https://playmatch.retrorealm.dev/api/v2";

// A 429 throttles the plugin, not one call: every request waits out the same pause, doubling from 0.5 s to 15 s.
const ATTEMPTS = 7;
let cooldown: Promise<void> = Promise.resolve();
let wait = 500;

async function get<T>(path: string): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    await cooldown;
    const response = await fetchNoCors(forDecky(BASE + path));
    if (response.status !== 429) {
      if (!response.ok) throw new Error(`PlayMatch ${path.split("?")[0]}: HTTP ${response.status}`);
      wait = 500;
      return (await response.json()) as T;
    }
    if (attempt === ATTEMPTS) throw new Error(`PlayMatch ${path.split("?")[0]}: rate limited`);
    const pause = wait;
    wait = Math.min(wait * 2, 15000);
    cooldown = cooldown.then(() => new Promise((resolve) => setTimeout(resolve, pause)));
  }
}

// Steam's asset types (ELibraryAssetType), by the picture each is.
const ASSETS: Record<Kind, number> = { capsule: 0, hero: 1, logo: 2, header: 3 };

// Scaled to Steam's size and encoded as base64, so a transfer to Steam stays a few hundred KB.
async function encode(url: string, slot: Slot): Promise<{ base64: string; type: "png" | "jpg" }> {
  const response = await fetchNoCors(forDecky(url));
  if (!response.ok) throw new Error(`artwork ${url}: HTTP ${response.status}`);
  const bitmap = await createImageBitmap(await response.blob());
  const scale = slot.height ? 1 : Math.min(1, slot.width / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = slot.height ? slot.width : Math.round(bitmap.width * scale);
  canvas.height = slot.height ?? Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const type = slot.kind === "logo" ? "png" : "jpg";
  const data = canvas.toDataURL(type === "png" ? "image/png" : "image/jpeg", 0.9);
  return { base64: data.slice(data.indexOf(",") + 1), type };
}

// SteamGridDB's games for a title, best first (at most 10).
async function searchSgdb(title: string, system?: string): Promise<Match[]> {
  return ownFirst(await get<Match[]>(`/sgdb/game/search?query=${encodeURIComponent(title)}`), system);
}

// PlayMatch's own platforms, by Armcade's system: its game table is searched by platform. It has no Switch.
const PLATFORMS: Record<string, string> = {
  gc: "17892425-b22f-4789-8c79-c3790eb23b30",
  wii: "a4d60b18-98e0-41d5-8d27-4777f95dd021",
  psx: "e57cd8f0-f61d-4691-bd6d-552938b64c2a",
  ps2: "e7fb83e7-5098-4302-a839-071e793dfdee",
  ps3: "0463816d-c87c-48f2-aae1-d412e57418d8",
  psp: "ba2070d7-14ea-4cd6-aa24-0169c34a2f03",
};

// How many of a platform's titles are looked up for their SteamGridDB game: one request each.
const TITLES = 6;

interface Provider {
  providerName: string;
  providerId?: string | null;
  matchType?: string;
}

// The platform's games for a title, as SteamGridDB games. PlayMatch's table holds DAT entries (one per region and
// revision, cheat discs too), so they are told apart by title, and each title asked for its SteamGridDB game.
async function searchPlatform(title: string, system: string): Promise<Match[]> {
  const platform = PLATFORMS[system];
  if (!platform) return [];
  const page = await get<{ data: { id: string; name: string }[] }>(
    `/games/search?query=${encodeURIComponent(title)}&limit=20&platformId=${platform}`,
  );
  const titles = new Map<string, string>(); // title → the first entry with it
  for (const entry of page.data) {
    if (/\((Unl|Demo|Beta)\)/.test(entry.name)) continue;
    const name = datTitle(entry.name);
    if (!titles.has(name)) titles.set(name, entry.id);
  }
  const found = await Promise.all(
    [...titles].slice(0, TITLES).map(async ([name, id]): Promise<Match | undefined> => {
      const record = await get<{ externalMetadata?: Provider[] }>(`/games/${id}`).catch(() => undefined);
      const sgdb = record?.externalMetadata?.find((p) => p.providerName === "SteamGridDB" && p.matchType !== "Failed");
      return sgdb?.providerId ? { id: Number(sgdb.providerId), name, system } : undefined;
    }),
  );
  return found.filter((m): m is Match => m !== undefined);
}

// The games whose artwork a game can take, for a title: its platform's first (each says its platform), then
// whatever SteamGridDB has by that name. Empty when neither search answers.
export async function searchMatches(title: string, system?: string): Promise<Match[]> {
  const [ofPlatform, others] = await Promise.all([
    system ? searchPlatform(title, system).catch(() => []) : [],
    searchSgdb(title, system).catch(() => []),
  ]);
  return mergeMatches(ofPlatform, others);
}

export type Images = Record<Slot["source"], Image[]>;

// Every image SteamGridDB has for a game, by the list it comes in.
export async function matchImages(id: number): Promise<Images> {
  const sources = [...new Set(SLOTS.map((slot) => slot.source))];
  const lists = await Promise.all(
    sources.map((source) => get<Image[]>(`/sgdb/${source}?game_id=${id}&filters=${encodeURIComponent("{}")}`)),
  );
  return Object.fromEntries(sources.map((source, i) => [source, lists[i]])) as Images;
}

// Sets one of a game's pictures in Steam.
export async function applyImage(appid: number, image: Image, kind: Kind): Promise<void> {
  const { base64, type } = await encode(image.url, SLOTS.find((s) => s.kind === kind)!);
  await SteamClient.Apps.SetCustomArtworkForApp(appid, base64, type, ASSETS[kind]);
  artworkChanges.set(artworkChanges.get() + 1);
}

// Sets the best image of each kind; returns the ones set. A kind without one keeps Steam's default.
export async function applyBest(appid: number, images: Images, lang: string): Promise<Partial<Record<Kind, Image>>> {
  const set: Partial<Record<Kind, Image>> = {};
  await Promise.allSettled(
    SLOTS.map(async (slot) => {
      const image = usable(images[slot.source], slot, lang)[0];
      if (!image) return;
      await applyImage(appid, image, slot.kind);
      set[slot.kind] = image;
    }),
  );
  return set;
}

interface Waiting {
  appid: number;
  title: string;
  system: string;
}

// Finds the game on SteamGridDB by its title and sets every picture found; returns how many were set.
async function applyArtwork({ appid, title, system }: Waiting, lang: string): Promise<number> {
  const id = (await searchSgdb(title, system))[0]?.id;
  if (id === undefined) return 0;
  return Object.keys(await applyBest(appid, await matchImages(id), lang)).length;
}

// Games waiting for artwork, a few at a time. The plugin's code lives in Steam's shared context, so this goes on
// after the Import page closes; only Decky or Steam restarting stops it (those games keep Steam's default art).
const AT_ONCE = 4;
const waiting: Waiting[] = [];
let workers = 0;
let withArt = 0;

export function queueArtwork(games: Waiting[]) {
  waiting.push(...games);
  // Each worker takes its first game before returning, so `waiting` shrinks as workers start.
  while (workers < AT_ONCE && waiting.length > 0) {
    workers++;
    work();
  }
}

async function work() {
  for (let game = waiting.shift(); game; game = waiting.shift()) {
    const set = await applyArtwork(game, language()).catch((e) => {
      console.warn("Armcade: artwork for", game!.title, e);
      return 0;
    });
    if (set > 0) withArt++;
  }
  if (--workers === 0) {
    toaster.toast({ title: "Armcade", body: tn("artwork.done", withArt) });
    withArt = 0;
  }
}
