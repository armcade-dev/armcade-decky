import { useEffect, useState } from "react";
import * as cli from "./cli";
import type { CliError, Game, RaItem, RaProgress, Unrecognised } from "./cli";
import { saveGroupDiscs, syncCollections } from "./collectionsSync";
import { joinLibrary, libraryDirs } from "./filter";
import type { Library } from "./filter";
import { withJob } from "./jobs";
import { progressDiffers, raByPath } from "./raView";
import { isSetPath, setMoves } from "./discSets";
import { armcadeShortcuts, isHidden, removeShortcuts, repoint } from "./steam";
import type { Shortcut } from "./steam";
import { createStore } from "./store";
import { useStore } from "./useStore";

// Takes games out of the library: their Steam entries go, and the library is read again.
export function removeGames(appids: number[]) {
  removeShortcuts(appids);
  forgetLibrary();
}

// Deletes a game's files, then its Steam entry; the entry stays when the files could not be deleted. A game on a
// disk that is not connected is not touched: the CLI would find no file and only its entry would go.
export async function deleteGame(
  shortcut: Shortcut,
  how: { extras: boolean; keepGenerated: boolean },
): Promise<CliError | "unplugged" | undefined> {
  if (shortcut.path in (await cli.absentMounts([shortcut.path]))) return "unplugged";
  const removed = await cli.gamesRemove(shortcut.path, how.extras, how.keepGenerated);
  if (!removed.ok) return removed.error;
  removeGames([shortcut.appid]);
  return undefined;
}

// Steam's shortcuts are the library. The CLI lists their folders, a few listings, and says per platform what stops
// its games (doctor). Kept until something changes it (an import, a removal, a rename).
let cached: Promise<Library | CliError> | undefined;
let settled = false; // whether the reading kept has ended
const listeners = new Set<() => void>();

// Points a shortcut at another path of the same game, with the emulator chosen for it there (`detail`: the game
// as shown at the path it leaves), or none when it had none: a choice left from before would come back. Undefined
// when the CLI refuses: the shortcut stays, and the next reading tries again.
async function point(shortcut: Shortcut, to: string, detail: cli.GameDetail): Promise<Shortcut | undefined> {
  const own = detail.emulator_choice === "game" || detail.core_choice === "game";
  const core = detail.core_choice === "game" ? (detail.core ?? null) : null;
  const used = await cli.gamesUse(to, own ? (detail.emulator ?? null) : null, core);
  if (!used.ok) return undefined;
  await repoint(shortcut.appid, to);
  return { ...shortcut, path: to };
}

// The shortcuts as multi-disc games need them, after every reading, so one cut short ends at the next. Games as
// one: a set with entries on its discs alone takes its first disc's; the rest are `spare`. Discs apart: an entry
// on a set (not listed, then) goes back to its first disc.
async function settle(
  shortcuts: Shortcut[],
  items: (Game | Unrecognised)[],
  grouped: boolean,
): Promise<{ shortcuts: Shortcut[]; spare: Shortcut[] }> {
  const pointed = new Map<number, Shortcut>();
  const move = async (shortcut: Shortcut, to: (shown: cli.GameDetail) => string | undefined) => {
    const shown = await cli.gamesShow(shortcut.path);
    const path = shown.ok ? to(shown.data) : undefined;
    const now = shown.ok && path ? await point(shortcut, path, shown.data) : undefined;
    if (now) pointed.set(shortcut.appid, now);
  };
  let spare: Shortcut[] = [];
  if (grouped) {
    const sets = setMoves(shortcuts, items);
    spare = sets.spare;
    for (const { shortcut, to } of sets.moves) await move(shortcut, () => to);
  } else {
    const listed = new Set(items.map((i) => i.path));
    for (const shortcut of shortcuts) {
      if (!listed.has(shortcut.path) && isSetPath(shortcut.path))
        await move(shortcut, (shown) => shown.discs?.[0]?.path);
    }
  }
  return { shortcuts: shortcuts.map((s) => pointed.get(s.appid) ?? s), spare };
}

async function load(): Promise<Library | CliError> {
  const [list, doctor] = [await cli.emulatorsList(), await cli.doctor()];
  if (!list.ok) return list.error;
  if (!doctor.ok) return doctor.error;
  const found = await armcadeShortcuts(await cli.cliPath());
  const dirs = libraryDirs(found.map((s) => s.path));
  // Read before the listing, which the backend makes by the same setting.
  const grouped = (await cli.loadSettings()).group_discs;
  const listed = dirs.length > 0 ? await withJob((job) => cli.gamesLibrary(job, dirs)) : null;
  if (listed && !listed.ok) return listed.error;
  const items = listed?.data.items ?? [];
  const { shortcuts, spare } = await settle(found, items, grouped);
  const gone = new Set(spare.map((s) => s.appid)); // shown with their game, not as games of their own
  const games = joinLibrary(
    shortcuts.filter((s) => !gone.has(s.appid)),
    isHidden,
    items,
    doctor.data.systems,
    list.data.emulators,
  );
  return { games, emulators: list.data.emulators, spare };
}

// Whether a multi-disc game is one game. Changing it reads the library again, which moves the shortcuts.
export async function setGroupDiscs(on: boolean) {
  await saveGroupDiscs(on);
  forgetLibrary();
}

// One reading at a time: each may move shortcuts, by what the one before left.
let turn: Promise<unknown> = Promise.resolve();

// The library as it is read now (or being read). Once read, Steam's collections are made to follow it, unless it changed
// meanwhile: the reading that started later has the last word.
export function readLibrary(): Promise<Library | CliError> {
  if (cached) return cached;
  // A failure shows as an error, not as a page loading for ever; the next reading tries again.
  // A reading that is stale before its turn comes is not made: it gives what the latest one does.
  const reading: Promise<Library | CliError> = turn
    .then(() => (cached === reading || !cached ? load() : cached))
    .catch((e): CliError => ({ code: "internal", message: String(e) }));
  turn = reading;
  cached = reading;
  settled = false;
  reading.then((l) => {
    if (cached !== reading) return;
    settled = true;
    if (!("code" in l)) syncCollections(l.games);
  });
  return reading;
}

// Read again what is kept, as Armcade's page opens: what the CLI says of a game changes without the plugin doing
// anything (a game prepared or an emulator updated from a terminal or the emulator's own launcher, a card put
// in). What was read stays shown until the new reading is in. A reading on its way is new enough.
export function refreshLibrary() {
  if (!cached || !settled) return;
  cached = undefined;
  readLibrary();
  for (const listener of listeners) listener();
}

// Read again at once, with or without a page showing it: the collections follow a game received with Armcade's
// page closed.
export function forgetLibrary() {
  cached = undefined;
  readLibrary();
  forgetRa();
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

// What RetroAchievements knows of the library's games, by path: read once the library is, over the same folders.
// Undefined (no marks) until a first reading is in. Its own cache, as it changes with the account (sign in or out)
// and a game's progress. A reading shows its items as they come, over what was shown before, then all it found.
const raShown = createStore<ReadonlyMap<string, RaItem> | undefined>(undefined);
// The last reading that ended well: what a game's page tells news from.
let raLast: ReadonlyMap<string, RaItem> | undefined;
let raCached: Promise<void> | undefined;
// A reading made stale by forgetRa is stopped: on a cold cache one takes minutes, and only the last one counts.
let raGeneration = 0;
let raJob: string | undefined;
const raListeners = new Set<() => void>();

async function loadRa(generation: number): Promise<boolean> {
  const library = await readLibrary();
  if ("code" in library || generation !== raGeneration) return false;
  const dirs = libraryDirs(library.games.map((g) => g.shortcut.path));
  let shown = new Map(raShown.get());
  const listed =
    dirs.length === 0
      ? undefined
      : await withJob(
          (job) => {
            raJob = job;
            return cli.raLibrary(job, dirs);
          },
          {
            onItems: (batch: (RaItem | Unrecognised)[]) => {
              if (generation !== raGeneration) return;
              shown = new Map([...shown, ...raByPath(batch)]);
              raShown.set(shown);
            },
          },
        );
  if (generation !== raGeneration) return false;
  raJob = undefined;
  if (listed && !listed.ok) {
    console.warn("Armcade: RetroAchievements of the library", listed.error.code, listed.error.message);
    return false;
  }
  raLast = raByPath(listed?.data.items ?? []);
  raShown.set(raLast);
  return true;
}

// A failure is not kept: the next reading tries again.
function readRa() {
  if (raCached) return;
  const generation = raGeneration;
  const reading = loadRa(generation)
    .catch((e) => {
      console.warn("Armcade: RetroAchievements of the library", e);
      return false;
    })
    .then((ok) => {
      if (!ok && raCached === reading) raCached = undefined;
    });
  raCached = reading;
}

// Read again for the pages showing it: after a sign in or a sign out, a change to the library. The reading under
// way, if any, is stopped.
export function forgetRa() {
  raGeneration++;
  if (raJob) cli.jobCancel(raJob);
  raJob = undefined;
  raCached = undefined;
  for (const listener of raListeners) listener();
}

// After a game's page reads its progress: the list is read again only when the progress is news to it. Before a
// first reading has ended, the one under way (or the next) brings it.
export function forgetRaIfChanged(path: string, progress: RaProgress | undefined) {
  if (raLast && progressDiffers(raLast.get(path), progress)) forgetRa();
}

// The last reading stays shown until the next is in, and when the next fails: coming back to the list shows it at
// once.
export function useRaLibrary(): ReadonlyMap<string, RaItem> | undefined {
  useEffect(() => {
    const read = () => readRa();
    read();
    raListeners.add(read);
    return () => {
      raListeners.delete(read);
    };
  }, []);
  return useStore(raShown);
}
