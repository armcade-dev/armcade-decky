import type { Game, GameDetail } from "./cli";

// What deleting a game takes with it, besides its files.

// Whether another game of the library is the same game in another file (a copy on another disk): what emulators
// made from it, and its updates and DLC, go by the game, not by its file, so they stay for that one.
export function hasAnotherCopy(game: GameDetail, library: (Game | undefined)[]): boolean {
  return (
    !!game.identity &&
    library.some(
      (other) => other && other.path !== game.path && other.kind === "game" && other.identity === game.identity,
    )
  );
}

// The bytes of what emulators made from the game; undefined when there is none, or the CLI could not count it.
export const generatedSize = (game: GameDetail): number | undefined => game.generated?.size;

// The bytes deleting the game frees: its files, and what was made from it unless that stays.
export function freed(game: GameDetail, keepGenerated: boolean): number {
  return game.size + (keepGenerated ? 0 : (generatedSize(game) ?? 0));
}
