import { useEffect, useState } from "react";
import * as cli from "./cli";
import type { CliError } from "./cli";
import { syncCollections } from "./collectionsSync";
import { joinLibrary, libraryDirs } from "./filter";
import type { Library } from "./filter";
import { withJob } from "./jobs";
import { armcadeShortcuts, isHidden, removeShortcuts } from "./steam";
import type { Shortcut } from "./steam";

// Takes games out of the library: their Steam entries go, and the library is read again.
export function removeGames(appids: number[]) {
  removeShortcuts(appids);
  forgetLibrary();
}

// Deletes a game's files, then its Steam entry; the entry stays when the files could not be deleted. A game on a
// disk that is not connected is not touched: the CLI would find no file and only its entry would go.
export async function deleteGame(shortcut: Shortcut): Promise<CliError | "unplugged" | undefined> {
  if (shortcut.path in (await cli.absentMounts([shortcut.path]))) return "unplugged";
  const removed = await cli.gamesRemove(shortcut.path);
  if (!removed.ok) return removed.error;
  removeGames([shortcut.appid]);
  return undefined;
}

// Steam's shortcuts are the library. The CLI lists their folders, a few listings, and says per platform what stops
// its games (doctor). Kept until something changes it (an import, a removal, a rename).
let cached: Promise<Library | CliError> | undefined;
const listeners = new Set<() => void>();

async function load(): Promise<Library | CliError> {
  const [list, doctor] = [await cli.emulatorsList(), await cli.doctor()];
  if (!list.ok) return list.error;
  if (!doctor.ok) return doctor.error;
  const shortcuts = await armcadeShortcuts(await cli.cliPath());
  const dirs = libraryDirs(shortcuts.map((s) => s.path));
  const listed = dirs.length > 0 ? await withJob((job) => cli.gamesLibrary(job, dirs)) : null;
  if (listed && !listed.ok) return listed.error;
  const games = joinLibrary(shortcuts, isHidden, listed?.data.items ?? [], doctor.data.systems);
  return { games, emulators: list.data.emulators };
}

// The library as it is read now (or being read). Once read, Steam's collections are made to follow it, unless it changed
// meanwhile: the reading that started later has the last word.
export function readLibrary(): Promise<Library | CliError> {
  if (cached) return cached;
  // A failure shows as an error, not as a page loading for ever; the next reading tries again.
  const reading = load().catch((e): CliError => ({ code: "internal", message: String(e) }));
  cached = reading;
  reading.then((l) => {
    if (cached === reading && !("code" in l)) syncCollections(l.games);
  });
  return reading;
}

// Read again at once, with or without a page showing it: the collections follow a game received with Armcade's
// page closed.
export function forgetLibrary() {
  cached = undefined;
  readLibrary();
  for (const listener of listeners) listener();
}

// The library, loading (undefined) at first, then again after every change: the last reading stays shown until the
// next is in, as pages read it again after each of their actions.
export function useLibrary(): Library | CliError | undefined {
  const [library, setLibrary] = useState<Library | CliError | undefined>();
  useEffect(() => {
    let current = true;
    const read = () => {
      readLibrary().then((l) => current && setLibrary(l));
    };
    read();
    listeners.add(read);
    return () => {
      current = false;
      listeners.delete(read);
    };
  }, []);
  return library;
}
