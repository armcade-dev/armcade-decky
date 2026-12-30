import { Navigation } from "@decky/ui";
import { type FollowedLink, returned, withFollowed, withoutReturned } from "./followedLinks";
import { ADD_ROUTE, GAMES } from "./routes";

export * from "./routes";

export function open(route: string) {
  Navigation.CloseSideMenus();
  Navigation.Navigate(route);
}

export const openImport = () => open(ADD_ROUTE);

// Kept while the plugin is loaded: Steam may draw the full page anew between a link and its way back.
let here = ""; // the full page's path; "" while it is not shown
let followed: FollowedLink[] = [];

// Opens a page from a row of the one shown: Back from it gives the row the focus again (useReturnFocus).
export function follow(to: string, at?: number) {
  followed = withFollowed(followed, { from: here, to, at });
  Navigation.Navigate(to);
}

const withoutSlash = (path: string) => path.replace(/\/+$/, "");

// The link that a move to path comes back from, asked before arrive tells of the move.
export const returnedFrom = (path: string) => returned(followed, here, withoutSlash(path));

// The full page is now at path; "" once it is closed.
export function arrive(path: string) {
  followed = withoutReturned(followed, returnedFrom(path));
  here = withoutSlash(path);
}

// A platform's "See games" opens Games filtered by it.
let gamesOf: string | undefined;

export function openGamesOf(system: string) {
  gamesOf = system;
  follow(GAMES);
}

export function takeGamesOf(): string | undefined {
  const system = gamesOf;
  gamesOf = undefined;
  return system;
}
