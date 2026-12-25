// The games just added, in the recent games of Steam's home as a purchase is: Steam puts there what was bought in the
// last week, after the game last played, and tags it as new. A shortcut has no purchase date and Steam cannot be given
// one, so it is set on what Steam holds in memory, and again whenever Steam reads the app anew.

const KEY = "armcade-new-games";
const WEEK = 7 * 86400; // Steam's own limit
// Home's row holds 20 games: adding a whole folder must not push out the ones being played.
const SHOWN = 5;

export interface NewGame {
  appid: number;
  added: number; // seconds, as Steam's dates
}

interface Dates {
  rt_purchased_time?: number;
  rt_recent_activity_time?: number;
}

export function parseNew(stored: string | null): NewGame[] {
  try {
    const games = JSON.parse(stored ?? "");
    return Array.isArray(games) ? games.filter((g) => typeof g?.appid === "number" && typeof g.added === "number") : [];
  } catch {
    return [];
  }
}

// The games still shown as new, newest first.
export function keepNew(games: NewGame[], now: number): NewGame[] {
  return games
    .filter((g) => g.added > now - WEEK)
    .sort((a, b) => b.added - a.added)
    .slice(0, SHOWN);
}

// One more game, dated after the others: several are added in a second, and Steam orders them by it.
export function addNew(games: NewGame[], appid: number, now: number): NewGame[] {
  const newest = Math.max(0, ...games.map((g) => g.added));
  return keepNew([...games, { appid, added: Math.max(now, newest + 1) }], now);
}

// Gives the games their dates; whether any changed.
export function applyNew(games: NewGame[], find: (appid: number) => Dates | null | undefined): boolean {
  let changed = false;
  for (const { appid, added } of games) {
    const app = find(appid);
    if (!app || app.rt_purchased_time === added) continue;
    app.rt_purchased_time = added;
    app.rt_recent_activity_time ||= added;
    changed = true;
  }
  return changed;
}

// Takes back the dates of games that are no longer new.
export function dropNew(games: NewGame[], find: (appid: number) => Dates | null | undefined) {
  for (const { appid, added } of games) {
    const app = find(appid);
    if (app?.rt_purchased_time !== added) continue;
    app.rt_purchased_time = undefined;
    if (app.rt_recent_activity_time === added) app.rt_recent_activity_time = 0;
  }
}

const now = () => Math.floor(Date.now() / 1000);
const stored = () => keepNew(parseNew(localStorage.getItem(KEY)), now());
const overview = (appid: number): Dates | null | undefined => (window as any).appStore?.GetAppOverviewByAppID(appid);

function refresh() {
  try {
    if (!applyNew(stored(), overview)) return;
    // Steam computes the home's games again only when its map of apps changes, not these dates. It skips empty apps.
    const apps = (window as any).appStore.m_mapApps;
    apps?.set(-1, null);
    apps?.delete(-1);
  } catch (e) {
    console.warn("Armcade: new games on Steam's home", e);
  }
}

// Shows a game just added as new. Steam may not know its app yet: it is dated once it does (keepNewGames).
export function showAsNew(appid: number) {
  const before = stored();
  const games = addNew(before, appid, now());
  localStorage.setItem(KEY, JSON.stringify(games));
  dropNew(
    before.filter((b) => !games.some((g) => g.appid === b.appid)),
    overview,
  );
  refresh();
}

// Keeps the new games' dates as Steam reads its apps, whose changes `onChange` tells of; returns what stops it.
export function keepNewGames(onChange: (listener: () => void) => () => void): () => void {
  refresh();
  return onChange(refresh);
}
