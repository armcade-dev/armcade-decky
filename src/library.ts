import { useEffect, useState } from "react";
import * as cli from "./cli";
import type { CliError } from "./cli";
import { syncCollections } from "./collectionsSync";
import type { Library } from "./filter";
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

// Steam's shortcuts are the library; the CLI is asked about all of them in one go. Kept until something changes it
// (an import, a removal, a rename), as asking again reads every game file.
let cached: Promise<Library | CliError> | undefined;
const listeners = new Set<() => void>();

async function load(): Promise<Library | CliError> {
  const list = await cli.emulatorsList();
  if (!list.ok) return list.error;
  const shortcuts = await armcadeShortcuts(await cli.cliPath());
  const shown = await cli.gamesShowMany(shortcuts.map((s) => s.path));
  if (!shown.ok) return shown.error;
  const games = shortcuts.map((shortcut, i) => {
    const entry = shown.data.games[i];
    const hidden = isHidden(shortcut.appid);
    return "error" in entry ? { shortcut, hidden, error: entry.error } : { shortcut, hidden, game: entry };
  });
  return { games, emulators: list.data.emulators };
}

// The library as it is read now. Once read, Steam's collections are made to follow it, unless it changed
// meanwhile: the reading that started later has the last word.
function readLibrary(): Promise<Library | CliError> {
  if (cached) return cached;
  const reading = load();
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
