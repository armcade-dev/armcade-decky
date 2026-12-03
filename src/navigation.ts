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

// The quick access panel's "Import games" and "Review library" open Games with that action already started.
const requests = new Set<"import" | "review">();

export function openImport() {
  requests.add("import");
  open(GAMES);
}

export function openReview() {
  requests.add("review");
  open(GAMES);
}

export const takeImportRequest = () => requests.delete("import");
export const takeReviewRequest = () => requests.delete("review");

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
