import { Navigation } from "@decky/ui";

// The full page: one route, a sidebar page per section.
export const ROUTE = "/armcade";
export const GAMES = `${ROUTE}/games`;
export const PLATFORMS = `${ROUTE}/platforms`;
export const EMULATORS = `${ROUTE}/emulators`;
export const RETROACHIEVEMENTS = `${ROUTE}/retroachievements`;
export const STORAGE = `${ROUTE}/storage`;
export const SETTINGS = `${ROUTE}/settings`;

export function open(route: string) {
  Navigation.CloseSideMenus();
  Navigation.Navigate(route);
}

// Adding games and reviewing the library have a page each, outside the sidebar.
export const ADD_ROUTE = "/armcade-add";
export const REVIEW_ROUTE = "/armcade-review";

export const openImport = () => open(ADD_ROUTE);
export const openReview = () => open(REVIEW_ROUTE);

// A platform's "See games" opens Games filtered by it.
let gamesOf: string | undefined;

export function openGamesOf(system: string) {
  gamesOf = system;
  Navigation.Navigate(GAMES);
}

export function takeGamesOf(): string | undefined {
  const system = gamesOf;
  gamesOf = undefined;
  return system;
}

// Pages outside the sidebar: one game, one platform, one emulator.
export const GAME_ROUTE = "/armcade-game/:appid";
export const PLATFORM_ROUTE = "/armcade-platform/:system";
export const EMULATOR_ROUTE = "/armcade-emulator/:adapter";

export const gameRoute = (appid: number) => `/armcade-game/${appid}`;
export const platformRoute = (system: string) => `/armcade-platform/${system}`;
export const emulatorRoute = (adapter: string) => `/armcade-emulator/${adapter}`;
