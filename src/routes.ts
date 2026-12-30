// The full page: one route, a sidebar page per section. Free of Steam imports, so it is tested on its own.
import type { Emulator } from "./cli";

export const ROUTE = "/armcade";
export const ADD_ROUTE = `${ROUTE}/add`; // adding games: a section of its own, first, as what the rest starts from
export const GAMES = `${ROUTE}/games`;
export const PLATFORMS = `${ROUTE}/platforms`;
export const EMULATORS = `${ROUTE}/emulators`;
export const RETROACHIEVEMENTS = `${ROUTE}/retroachievements`;
export const STORAGE = `${ROUTE}/storage`;
export const SETTINGS = `${ROUTE}/settings`;

// The pages under a section (one game and its artwork, one platform, one emulator or core) are routes under that section's:
// the full page stays as it is and only its content changes, as in Steam's settings. A route of their own would
// make Steam leave the page and enter another, with its transition.
export const gameRoute = (appid: number) => `${GAMES}/game/${appid}`;
export const artworkRoute = (appid: number) => `${gameRoute(appid)}/artwork`;
export const achievementsRoute = (appid: number) => `${gameRoute(appid)}/achievements`;
export const platformRoute = (system: string) => `${PLATFORMS}/${system}`;
// A platform's updates and DLC: finding them in a folder and copying them where its emulator reads them.
export const extrasRoute = (system: string) => `${platformRoute(system)}/extras`;
export const emulatorRoute = (adapter: string) => `${EMULATORS}/${adapter}`;
// One of a frontend's (RetroArch) cores.
export const coreRoute = (adapter: string, core: string) => `${emulatorRoute(adapter)}/cores/${core}`;

export type Sub =
  | { kind: "game" | "artwork" | "achievements"; appid: number }
  | { kind: "platform" | "extras"; system: string }
  | { kind: "emulator"; adapter: string }
  | { kind: "core"; adapter: string; core: string };

// The page a path is, with the section it is under; undefined for a section itself or anything else.
export function subPage(path: string): { section: string; sub: Sub } | undefined {
  const [section, ...rest] = path
    .replace(/\/+$/, "")
    .slice(ROUTE.length + 1)
    .split("/");
  if (!path.startsWith(`${ROUTE}/`) || rest.length === 0) return undefined;
  const at = `${ROUTE}/${section}`;
  if (at === GAMES && rest.length === 2 && rest[0] === "game" && /^\d+$/.test(rest[1])) {
    return { section: at, sub: { kind: "game", appid: Number(rest[1]) } };
  }
  if (at === GAMES && rest.length === 3 && rest[0] === "game" && /^\d+$/.test(rest[1])) {
    if (rest[2] === "artwork") return { section: at, sub: { kind: "artwork", appid: Number(rest[1]) } };
    if (rest[2] === "achievements") return { section: at, sub: { kind: "achievements", appid: Number(rest[1]) } };
  }
  if (at === PLATFORMS && rest.length === 1) return { section: at, sub: { kind: "platform", system: rest[0] } };
  if (at === PLATFORMS && rest.length === 2 && rest[1] === "extras") {
    return { section: at, sub: { kind: "extras", system: rest[0] } };
  }
  if (at === EMULATORS && rest.length === 1) return { section: at, sub: { kind: "emulator", adapter: rest[0] } };
  if (at === EMULATORS && rest.length === 3 && rest[1] === "cores") {
    return { section: at, sub: { kind: "core", adapter: rest[0], core: rest[2] } };
  }
  return undefined;
}

// The page of what runs a platform's or a game's games, from the build and the core the CLI gives: the core's, which has
// settings and files of its own, else its program's. undefined for a build that is not listed.
export function runnerRoute(
  build: string | undefined,
  core: string | undefined,
  emulators: readonly Emulator[],
): string | undefined {
  const adapter = emulators.find((e) => e.id === build)?.adapter;
  if (!adapter) return undefined;
  return core ? coreRoute(adapter, core) : emulatorRoute(adapter);
}
