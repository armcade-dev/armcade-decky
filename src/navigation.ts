import { Navigation } from "@decky/ui";
import { ADD_ROUTE, GAMES, REVIEW_ROUTE } from "./routes";

export * from "./routes";

export function open(route: string) {
  Navigation.CloseSideMenus();
  Navigation.Navigate(route);
}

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
