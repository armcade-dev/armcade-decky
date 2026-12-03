// Artwork for a game's shortcut from PlayMatch (RetroRealm): a keyless proxy of SteamGridDB's API.
import { fetchNoCors, toaster } from "@decky/api";
import { language, t } from "./i18n";
import { createStore } from "./store";

// Counts the games given artwork, for what shows a cover to read it again.
export const artworkChanges = createStore(0);

const BASE = "https://playmatch.retrorealm.dev/api/v2";

export interface Image {
  url: string;
  width: number;
  height: number;
  mime?: string;
  language?: string;
  nsfw?: boolean;
  humor?: boolean;
}

// A 429 throttles the plugin, not one call: every request waits out the same pause, doubling from 0.5 s to 15 s.
const ATTEMPTS = 7;
let cooldown: Promise<void> = Promise.resolve();
let wait = 500;

async function get<T>(path: string): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    await cooldown;
    const response = await fetchNoCors(BASE + path);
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

// Steam's asset types (ELibraryAssetType) and the size each is stored at.
export const enum Asset {
  Capsule = 0,
  Hero = 1,
  Logo = 2,
  Header = 3,
}

interface Slot {
  asset: Asset;
  kind: "grids" | "heroes" | "logos";
  fits: (image: Image) => boolean;
  width: number;
  height?: number; // none: keep the image's aspect (logos)
}

const near = (image: Image, ratio: number) => Math.abs(image.width / image.height - ratio) < 0.05;

const SLOTS: Slot[] = [
  { asset: Asset.Capsule, kind: "grids", fits: (i) => near(i, 600 / 900), width: 600, height: 900 },
  { asset: Asset.Header, kind: "grids", fits: (i) => near(i, 920 / 430), width: 920, height: 430 },
  { asset: Asset.Hero, kind: "heroes", fits: () => true, width: 1920, height: 620 },
  { asset: Asset.Logo, kind: "logos", fits: () => true, width: 1280 },
];

// The proxy does not apply filters and zeroes votes: keep the API's order and filter here. Static images only,
// the user's language first, then English.
export function choose(images: Image[], fits: (image: Image) => boolean, language: string): Image | undefined {
  const usable = images.filter(
    (i) => !i.nsfw && !i.humor && (i.mime === undefined || /png|jpe?g/.test(i.mime)) && i.width > 0 && fits(i),
  );
  const rank = (i: Image) => (i.language === language ? 0 : i.language === "en" ? 1 : 2);
  return [...usable].sort((a, b) => rank(a) - rank(b))[0];
}

// Scaled to Steam's size and encoded as base64, so a transfer to Steam stays a few hundred KB.
async function encode(url: string, slot: Slot): Promise<{ base64: string; type: "png" | "jpg" }> {
  const response = await fetchNoCors(url);
  if (!response.ok) throw new Error(`artwork ${url}: HTTP ${response.status}`);
  const bitmap = await createImageBitmap(await response.blob());
  const scale = slot.height ? 1 : Math.min(1, slot.width / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = slot.height ? slot.width : Math.round(bitmap.width * scale);
  canvas.height = slot.height ?? Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const type = slot.asset === Asset.Logo ? "png" : "jpg";
  const data = canvas.toDataURL(type === "png" ? "image/png" : "image/jpeg", 0.9);
  return { base64: data.slice(data.indexOf(",") + 1), type };
}

// Finds the game on SteamGridDB by its title and sets every asset found; returns how many were set. A missing
// asset leaves Steam's default.
export interface Match {
  id: number;
  name: string;
}

// SteamGridDB's games for a title, best first (at most 10).
export function searchArtwork(title: string): Promise<Match[]> {
  return get<Match[]>(`/sgdb/game/search?query=${encodeURIComponent(title)}`);
}

// Sets the artwork of a SteamGridDB game (the best match for the title when none is given).
export async function applyArtwork(appid: number, title: string, lang: string, match?: number): Promise<number> {
  const id = match ?? (await searchArtwork(title))[0]?.id;
  if (id === undefined) return 0;
  const kinds = [...new Set(SLOTS.map((slot) => slot.kind))];
  const lists = await Promise.all(
    kinds.map((kind) => get<Image[]>(`/sgdb/${kind}?game_id=${id}&filters=${encodeURIComponent("{}")}`)),
  );
  const images = Object.fromEntries(kinds.map((kind, i) => [kind, lists[i]]));
  const results = await Promise.allSettled(
    SLOTS.map(async (slot) => {
      const image = choose(images[slot.kind], slot.fits, lang);
      if (!image) return false;
      const { base64, type } = await encode(image.url, slot);
      await SteamClient.Apps.SetCustomArtworkForApp(appid, base64, type, slot.asset as number);
      return true;
    }),
  );
  const set = results.filter((r) => r.status === "fulfilled" && r.value).length;
  if (set > 0) artworkChanges.set(artworkChanges.get() + 1);
  return set;
}

// Games waiting for artwork, a few at a time. The plugin's code lives in Steam's shared context, so this goes on
// after the Import page closes; only Decky or Steam restarting stops it (those games keep Steam's default art).
const AT_ONCE = 4;
const waiting: { appid: number; title: string }[] = [];
let workers = 0;
let withArt = 0;

export function queueArtwork(games: { appid: number; title: string }[]) {
  waiting.push(...games);
  // Each worker takes its first game before returning, so `waiting` shrinks as workers start.
  while (workers < AT_ONCE && waiting.length > 0) {
    workers++;
    work();
  }
}

async function work() {
  for (let game = waiting.shift(); game; game = waiting.shift()) {
    const set = await applyArtwork(game.appid, game.title, language()).catch((e) => {
      console.warn("Armcade: artwork for", game!.title, e);
      return 0;
    });
    if (set > 0) withArt++;
  }
  if (--workers === 0) {
    toaster.toast({ title: "Armcade", body: t("artwork.done", { count: withArt }) });
    withArt = 0;
  }
}
