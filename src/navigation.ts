import { Navigation } from "@decky/ui";

// The full page: one route, a sidebar page per section.
export const ROUTE = "/armcade";
export const HOME = `${ROUTE}/home`;
export const GAMES = `${ROUTE}/games`;
export const MY_GAMES = `${ROUTE}/my-games`;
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

export function systemRoute(system: string): string {
  return `${ROUTE}/system/${system}`;
}

// A game's page: outside the sidebar, opened from the Games lists and the quick access panel.
export const GAME_ROUTE = "/armcade-game/:appid";

export function gameRoute(appid: number): string {
  return `/armcade-game/${appid}`;
}
