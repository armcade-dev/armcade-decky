import type { GameDetail } from "./cli";

// What a game takes on disk, as its page lists it: its own files, its updates and DLC, and what its emulator made
// from it (a prepared game's pack). Sizes are shown where the CLI gives them: an older CLI gives none for updates
// and DLC or for what was made, and a newer one leaves out what it had no time to count.
export interface FileGroup {
  kind: "game" | "extras" | "generated";
  size?: number; // bytes of all of it, when known
  files: { name: string; size?: number }[];
  more: number; // files not named: a game of many tracks is not listed whole
}

// How many files a group names.
const NAMED = 6;

const baseName = (path: string): string => path.replace(/\/+$/, "").split("/").pop() || path;

// The paths in what the CLI gave as a list of them: anything else in it, or instead of it, is left out.
const paths = (list: unknown): string[] =>
  Array.isArray(list) ? list.filter((p): p is string => typeof p === "string" && p !== "") : [];

// A size the CLI gave, or undefined for anything else: a field that is missing or is no count of bytes.
const bytes = (n: unknown): number | undefined =>
  typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : undefined;

// The groups to show, in order; one with nothing in it is left out.
export function fileGroups(game: GameDetail): FileGroup[] {
  const listed = paths(game.files);
  const own = listed.length > 0 ? listed : paths([game.path]);
  const made: unknown[] = Array.isArray(game.generated?.files) ? game.generated.files : [];
  const groups: Omit<FileGroup, "more">[] = [
    { kind: "game", size: bytes(game.size), files: own.map((path) => ({ name: baseName(path) })) },
    {
      kind: "extras",
      size: bytes(game.extras_size),
      files: paths(game.extras).map((path) => ({ name: baseName(path) })),
    },
    {
      kind: "generated",
      size: bytes(game.generated?.size),
      files: made.flatMap((f) => {
        const file = (f ?? {}) as { path?: unknown; size?: unknown };
        return typeof file.path === "string" && file.path !== ""
          ? [{ name: baseName(file.path), size: bytes(file.size) }]
          : [];
      }),
    },
  ];
  return groups
    .filter((g) => g.files.length > 0)
    .map((g) => ({ ...g, files: g.files.slice(0, NAMED), more: Math.max(0, g.files.length - NAMED) }));
}
