import {
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  DropdownItem,
  Field,
  Focusable,
  ModalRoot,
  Navigation,
  ProgressBar,
  showModal,
} from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  FaCheckSquare,
  FaChevronLeft,
  FaChevronRight,
  FaFolderOpen,
  FaMinusSquare,
  FaRegSquare,
  FaSearch,
  FaWifi,
} from "react-icons/fa";
import * as cli from "./cli";
import type { CliError, Envelope, Game, Listing, Root, Unrecognised } from "./cli";
import { withJob, withProgress } from "./jobs";
import { queueArtwork } from "./artwork";
import { errorText, nameOf, t, tn } from "./i18n";
import { forgetLibrary, readLibrary } from "./library";
import { GAMES, platformRoute } from "./navigation";
import { ToneIcon } from "./icons";
import { lines, Loading, WindowedRows } from "./common";
import { ROWS_PER_WINDOW } from "./listWindow";
import { blockedPlatforms } from "./problems";
import { copyExtras, ExtrasReview, findPlace, listExtras } from "./ExtrasReview";
import type { Place } from "./ExtrasReview";
import { extrasIn, matchExtras, readsExtras, systemOf, ticked } from "./extras";
import type { Extra, GameExtras, Offer } from "./extras";
import { pickGames, Row } from "./Picker";
import {
  copied,
  defaultDest,
  installDir,
  kept,
  lacks,
  libraryDir,
  libraryRoots,
  mayLeave,
  needed,
  notGames,
  remaining,
  toInstall,
  unknown,
  untoldMissing,
} from "./install";
import { installLacking } from "./installLacking";
import { withPlatform } from "./filter";
import { canFix, fixesFor, installJob } from "./fixes";
import { inPlatformOrder } from "./platforms";
import { countFound, platforms, toggleAll, toggleOne } from "./review";
import type { Check, Platform } from "./review";
import { sizeText } from "./size";
import { runJob, whenFree, whenInstalled } from "./running";
import { createStore } from "./store";
import { useStore } from "./useStore";
import { showAsNew } from "./newGames";
import { addShortcut, armcadeShortcuts } from "./steam";

type Step =
  | { kind: "pick" }
  // found: how many games of each platform so far; walking: the folder being searched, shown in place of dir;
  // job: the search's, to stop it ("" until it is under way).
  | { kind: "scanning"; dir: string; found: [system: string, count: number][]; walking?: string; job: string }
  | {
      kind: "select";
      dir?: string; // absent: the new games of the library's ROMs folders
      games: Game[];
      inLibrary: Set<string>;
      selected: Set<string>;
      roots: Root[]; // the library's: where games can be copied to
      dest: string | null; // the root to copy them to; null: they stay where they are
      needs: Record<string, CliError[]>; // what each platform still needs, from doctor
      platform?: string; // the platform whose games are listed; none: every platform
      extras: Extra[]; // the updates and DLC found with the games, offered once these are added
    }
  // `progress` is that of every game being copied, `bytes` their size; `started` (ms) is when the first one began.
  | {
      kind: "copying";
      title: string;
      done: number;
      total: number;
      progress: number;
      bytes: number;
      started: number;
      job: string; // "" until the CLI's job is under way
    }
  | { kind: "adding"; done: number; total: number }
  | { kind: "installing"; emulator: string; progress: number; started: number }
  // The updates and DLC found for the games added and those of the library, to tick the ones to copy; then done.
  // One platform at a time, as each has its own folder: rest are the other platforms', offered next, with added.
  | {
      kind: "extras";
      games: GameExtras[];
      picked: Set<string>;
      place: Place;
      done: Done;
      rest: Extra[];
      added: Game[];
    }
  // pending: what failed; blocked: what each platform of the games added still needs, to fix on its page.
  // copied: how many updates and DLC were copied; extrasOnly: no game was to add, only those.
  | {
      kind: "done";
      added: number;
      failed: number;
      pending: string[];
      blocked: Blocked[];
      copied?: number;
      extrasOnly?: boolean;
    }
  // Looking up the next platform's updates and DLC, with nothing to press meanwhile.
  | { kind: "loading" }
  | { kind: "error"; error: CliError };

// Where an import is and the emulators' names it shows: kept outside the page, so a copy that takes minutes is
// found again, with its progress and its cancel, after leaving the page and coming back.
const importStep = createStore<Step>({ kind: "pick" });
const emulatorNames = createStore<Record<string, string>>({});
// The games copied by hand into the library's ROMs folders that the library does not have: looked for each time
// the page opens, and offered when there are some.
const newGames = createStore<Game[]>([]);

// Where games are kept: internal storage and the cards.
const library = async () => libraryRoots(await cli.roots(), await cli.volumes());

// Files the CLI said are not games (an update, a file of another kind), so a search for new games does not read
// them again; forgotten when the plugin reloads.
const rejected = new Set<string>();

// The games of a listing: what is no game (an update, a file not recognised) is left out.
const gamesOf = (items: (Game | Unrecognised)[] = []): Game[] =>
  items.filter((i): i is Game => "kind" in i && i.kind === "game");

// The library's games, with their identity: whose updates and DLC an import also offers.
async function libraryGames(): Promise<Game[]> {
  const library = await readLibrary();
  if ("code" in library) return [];
  return library.games.flatMap((g) => (g.game ? [{ ...g.game, title: g.shortcut.name }] : []));
}

// What an import is doing right now, for the Games page to show while it goes on; undefined when it does nothing.
export function useImportActivity(): string | undefined {
  const step = useStore(importStep);
  const emulators = useStore(emulatorNames);
  switch (step.kind) {
    case "scanning":
      return t("import.scanning", { dir: step.dir });
    case "copying":
      return t("import.copying", { title: step.title, done: step.done + 1, total: step.total });
    case "adding":
      return t("import.adding", { done: step.done, total: step.total });
    case "installing":
      return t("import.installing", { emulator: emulators[step.emulator] ?? step.emulator });
    default:
      return undefined;
  }
}

// Bringing games in, from choosing where they come from to what was added. `onReceive` opens the third way,
// receiving over the network, which is a screen of its own.
export function ImportFlow({ onReceive }: { onReceive: () => void }) {
  const step = useStore(importStep);
  const setStep = importStep.set;
  const emulators = useStore(emulatorNames);
  const setEmulators = emulatorNames.set;
  // An import's outcome is shown once: leaving the page that showed it starts the next import afresh. One that ends
  // while the page is closed is still shown when it opens again.
  useEffect(
    () => () => {
      if (["done", "error"].includes(importStep.get().kind)) importStep.set({ kind: "pick" });
    },
    [],
  );

  const pick = async () => {
    let dir: string;
    let paths: string[];
    try {
      // The picker gives real paths: /run/media/SANDISK is a link to /run/media/armada/SANDISK, and a game is
      // its path.
      ({ path: dir, search: paths } = await pickGames());
    } catch {
      return; // closed without a choice
    }
    // What is found, and the folder being searched, show as they come, at most five times a second: a big folder
    // sends hundreds of batches, and drawing each one would slow the device down. The folder shows that a long walk
    // through folders with no games goes on.
    const found: Game[] = [];
    const extras: Extra[] = [];
    let counts: [string, number][] = [];
    let walking: string | undefined;
    let job = "";
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = () => {
      timer = undefined;
      if (importStep.get().kind === "scanning") setStep({ kind: "scanning", dir, found: counts, walking, job });
    };
    setStep({ kind: "scanning", dir, found: [], job });
    // The files and folders picked, subfolders too, or else the whole folder: recognised, in one listing, which
    // leaves out what is not a game. The title names the folder they were picked in.
    const list = await withJob<Envelope<Listing<Game | Unrecognised>>, Game | Unrecognised>(
      (id) => {
        job = id;
        show();
        return cli.gamesRecognise(id, paths, true);
      },
      {
        onItems: (batch) => {
          const games = gamesOf(batch);
          found.push(...games);
          extras.push(...extrasIn(batch));
          counts = countFound(counts, games);
          timer ??= setTimeout(show, 200);
        },
        onStep: (_, item) => {
          walking = item;
          timer ??= setTimeout(show, 200);
        },
      },
    );
    clearTimeout(timer);
    // Stopped, what was found so far is what to choose from; with nothing, back to where games come from.
    const stopped = !list.ok && list.error.code === "cancelled";
    if (stopped && found.length === 0 && extras.length === 0) return setStep({ kind: "pick" });
    if (!list.ok && !stopped) return setStep({ kind: "error", error: list.error });
    const games = list.ok ? gamesOf(list.data.items) : found;
    const extrasFound = list.ok ? extrasIn(list.data.items ?? []) : extras;
    const inLibrary = new Set((await armcadeShortcuts(await cli.cliPath())).map((s) => s.path));
    // Only updates and DLC of games the library has (picked alone, or with games it has): straight to them.
    if (games.every((g) => inLibrary.has(g.path)) && (await offerExtras(extrasFound, []))) return;
    await review(games, inLibrary, await library(), dir, extrasFound);
  };

  // What stops each game is its platform's (doctor's) and its own.
  const review = async (listed: Game[], inLibrary: Set<string>, roots: Root[], dir?: string, extras: Extra[] = []) => {
    const [known, doctor] = [await cli.emulatorsList(), await cli.doctor()];
    if (known.ok) setEmulators(Object.fromEntries(known.data.emulators.map((e) => [e.id, e.name])));
    const games = doctor.ok ? withPlatform(listed, doctor.data.systems, known.ok ? known.data.emulators : []) : listed;
    const selected = new Set(games.map((g) => g.path).filter((p) => !inLibrary.has(p)));
    const needs = doctor.ok ? Object.fromEntries(doctor.data.systems.map((s) => [s.system, s.problems])) : {};
    const dest = defaultDest([...selected], roots);
    setStep({ kind: "select", dir, games, inLibrary, selected, roots, dest, needs, extras });
  };

  // The games in the library's ROMs folders that the library does not have. Files are listed by name, which costs
  // a walk, and only the new ones are opened to be recognised. A folder that cannot be read has none.
  const findNew = async () => {
    const inLibrary = new Set((await armcadeShortcuts(await cli.cliPath())).map((s) => s.path));
    // A library game's files are in the library with it: the discs of a multi-disc game, listed here by name.
    const read = await readLibrary();
    if (!("code" in read)) for (const g of read.games) for (const file of g.game?.files ?? []) inLibrary.add(file);
    const candidates: string[] = [];
    for (const root of await library()) {
      const list = await withJob((job) => cli.gamesCandidates(job, libraryDir(root.path)));
      if (list.ok) candidates.push(...(list.data.items ?? []).map((g) => g.path));
    }
    const fresh = unknown(candidates, inLibrary, rejected);
    if (fresh.length === 0) return newGames.set([]);
    const list = await withJob((job) => cli.gamesRecognise(job, fresh, false));
    if (!list.ok) return newGames.set([]);
    for (const path of notGames(fresh, list.data.items ?? [])) rejected.add(path);
    newGames.set(gamesOf(list.data.items).filter((g) => !inLibrary.has(g.path)));
  };
  const fresh = useStore(newGames);
  useEffect(() => {
    if (step.kind === "pick") findNew();
  }, [step.kind]);
  // Offered once: after their review they are looked for again.
  const find = async () => {
    newGames.set([]);
    await review(fresh, new Set(), await library());
  };

  // Coming back: work under way and its result are shown as they are; a list read earlier is not, as the library
  // and the disks may have changed since.
  useEffect(() => {
    const kind = importStep.get().kind;
    if (kind === "select" || kind === "error") setStep({ kind: "pick" });
  }, []);

  // Copies a game into its system's folder of the root, one at a time: the copy's path, or why there is none.
  // `overall` turns the game's own progress into that of every game being copied, which is what the bar shows.
  type Copying = Extract<Step, { kind: "copying" }>;
  const copy = (game: Game, dest: string, copying: Copying, overall: (progress: number) => number) => {
    let running = "";
    return withProgress(
      (job) => {
        running = job;
        setStep({ ...copying, progress: overall(0), job });
        return cli.gamesCopy(job, game.path, installDir(dest, game.system));
      },
      (progress) => setStep({ ...copying, progress: overall(progress), job: running }),
    );
  };

  const add = async (games: Game[], dest: string | null, extras: Extra[]) => {
    const exe = await cli.cliPath();
    const added: { appid: number; title: string; system: string }[] = [];
    const here: Game[] = []; // the games that made it: what they still need is asked of these only
    const failures: CliError[] = [];
    const bytes = needed(games);
    const started = Date.now();
    const copying = (i: number): Copying => {
      return {
        kind: "copying",
        title: games[i].title,
        done: i,
        total: games.length,
        progress: 0,
        bytes,
        started,
        job: "",
      };
    };
    // The step is set before the modal opens, which closes itself once nothing is under way.
    setStep(dest ? copying(0) : { kind: "adding", done: 0, total: games.length });
    showModal(<ProgressModal />);
    let before = 0; // bytes of the games gone through, copied or not
    for (const [i, game] of games.entries()) {
      let path = game.path;
      if (dest) {
        const sofar = before;
        before += game.size;
        const result = await copy(game, dest, copying(i), (p) => copied(sofar, game.size, p, bytes));
        if (!result.ok) {
          failures.push(result.error);
          if (result.error.code === "cancelled") break;
          continue;
        }
        path = result.data.path;
      }
      // A shortcut takes no time: between two copies the bar stays the copy's.
      if (!dest) setStep({ kind: "adding", done: added.length, total: games.length });
      try {
        const appid = await addShortcut(exe, game.title, path);
        showAsNew(appid);
        added.push({ appid, title: game.title, system: game.system });
        here.push({ ...game, path });
      } catch (e) {
        console.error("Armcade: adding a shortcut for", path, e);
      }
    }
    // Artwork takes seconds per game: it goes on in the background, past this page.
    queueArtwork(added);
    forgetLibrary();
    const pending = [...failures];
    const systems = new Set(here.map((g) => g.system));
    const [platforms, known] = [await cli.doctor(), await cli.emulatorsList()];
    if (!platforms.ok) pending.push(platforms.error);
    // Each game's emulator, which may not be its platform's.
    const lacking = platforms.ok ? toInstall(platforms.data.systems, here, known.ok ? known.data.emulators : []) : [];
    const cancelled: string[] = []; // the user stopped their install, here or on another page that showed it
    for (const [emulator, cores] of lacking) {
      // Each install shows its own pace: the time left is told from when it started.
      const showInstall = () => {
        const started = Date.now();
        const show = (progress: number) => setStep({ kind: "installing", emulator, progress, started });
        show(0);
        return show;
      };
      const keys = installJob({ build: emulator, buildMissing: true, cores });
      const text = t("import.installing", { emulator: emulators[emulator] ?? emulator });
      const result = await installLacking({
        whenInstalled: () => whenInstalled(keys, showInstall()),
        whenFree: () => {
          showInstall(); // how far a preparation is says nothing of the install
          return whenFree(keys);
        },
        lacks: async () => {
          const now = await cli.emulatorsList();
          return !now.ok || lacks(now.data.emulators, emulator, cores);
        },
        install: () => runJob(keys, text, (job) => cli.emulatorsInstall(job, emulator, cores), showInstall()),
      });
      if (result.ok) continue;
      if (result.error.code === "cancelled") cancelled.push(emulator);
      else pending.push(result.error);
    }
    forgetLibrary(); // the emulators just installed take their games' problems away
    // Asked once the emulators are in: a platform whose emulator was missing only now tells what else it needs.
    const doctor = await cli.doctor();
    const stopped = doctor.ok ? blockedPlatforms(doctor.data, systems, (p) => p) : [];
    if (cancelled.length > 0) {
      const now = await cli.emulatorsList();
      const told = stopped.flatMap((b) => b.problems);
      pending.push(...(now.ok ? untoldMissing(cancelled, told, now.data.emulators) : [now.error]));
    }
    const blocked = stopped.map((b) => ({
      system: b.system,
      problems: b.problems.map((p) => errorText(p, emulators)),
      fixable: canFix(fixesFor(b.problems, known.ok ? known.data.emulators : [])),
    }));
    if (doctor.ok) pending.push(...doctor.data.device);
    else pending.push(doctor.error);
    const texts = [...new Set(pending.map((p) => errorText(p, emulators)))];
    const done: Done = {
      kind: "done",
      added: added.length,
      failed: games.length - added.length,
      pending: texts,
      blocked,
    };
    await offerExtras(extras, here, done);
  };

  // The updates and DLC found for the games just added or those of the library: offered, to copy where the emulator
  // reads them, one platform after the other; without any, done (whether there is anything to offer, when there is
  // no `done` to go to).
  const offerExtras = async (extras: Extra[], added: Game[], done?: Done): Promise<boolean> => {
    const finish = done ?? { kind: "done", added: 0, failed: 0, pending: [], blocked: [], extrasOnly: true };
    const all = extras.length > 0 ? [...added, ...(await libraryGames())] : [];
    const of = (games: Game[], among: Extra[]) =>
      among.filter((e) => games.some((g) => g.identity !== undefined && g.identity === e.base));
    const none = () => {
      if (done) setStep(done);
      return false;
    };
    const found = of(all, extras);
    if (found.length === 0) return none();
    const system = systemOf(found[0]);
    const rest = found.filter((e) => systemOf(e) !== system);
    const place = await findPlace(
      system,
      all.filter((g) => g.system === system).map((g) => g.path),
    );
    if (typeof place === "string") {
      await nextExtras(rest, added, { ...finish, pending: [...finish.pending, place] });
      return true;
    }
    // Only the games that emulator runs read what is copied to its folder.
    const known = await cli.emulatorsList();
    const games = all.filter(
      (g) => g.system === system && readsExtras(g, place.emulator, known.ok ? known.data.emulators : []),
    );
    const wanted = of(games, found);
    if (wanted.length === 0) return rest.length > 0 ? offerExtras(rest, added, done) : none();
    const there = await listExtras(place.dest.dir);
    const matched = matchExtras(wanted, games, there.ok ? (there.data.items ?? []) : []);
    const picked = ticked(matched.games);
    setStep({ kind: "extras", games: matched.games, picked, place, done: finish, rest, added });
    return true;
  };

  // After a platform's updates and DLC: the next platform's, else done.
  const nextExtras = async (rest: Extra[], added: Game[], done: Done) => {
    if (rest.length > 0) setStep({ kind: "loading" });
    if (rest.length === 0 || !(await offerExtras(rest, added, done))) setStep(done);
  };

  // Copies the updates and DLC ticked, in the same modal as the games, with their bytes as the bar's; then the next
  // platform's.
  const copyAll = async (offers: Offer[], place: Place, done: Done, rest: Extra[], added: Game[]) => {
    const bytes = needed(offers.map((o) => o.extra));
    const started = Date.now();
    const copying = (i: number): Copying => {
      const title = offers[i].extra.title;
      return { kind: "copying", title, done: i, total: offers.length, progress: 0, bytes, started, job: "" };
    };
    setStep(copying(0));
    showModal(<ProgressModal />);
    const { copied: count, failed } = await copyExtras(offers, place, (at) => {
      const before = needed(offers.slice(0, at.done).map((o) => o.extra));
      const progress = copied(before, at.extra.size, at.progress, bytes);
      setStep({ ...copying(at.done), progress, job: at.job });
    });
    await nextExtras(rest, added, {
      ...done,
      copied: (done.copied ?? 0) + count,
      pending: [...done.pending, ...failed],
    });
  };

  return body(step, emulators, fresh.length, { pick, find, add, copyAll, nextExtras, setStep, onReceive });
}

type Working = Extract<Step, { kind: "copying" | "adding" | "installing" }>;

const working = (step: Step): step is Working => ["copying", "adding", "installing"].includes(step.kind);

// How long is left of what began at `started` (ms) and is `progress` done; undefined while it cannot be told.
function remainingText(started: number, progress: number): string | undefined {
  const seconds = remaining((Date.now() - started) / 1000, progress);
  if (seconds === undefined) return undefined;
  return seconds < 60 ? t("import.remaining_soon") : tn("import.remaining", Math.round(seconds / 60));
}

// An import under way: what it does, how far it is as a whole and, for a copy or a download, how much is left.
// `focusable` where nothing else on the page takes the focus.
function ImportProgress(props: { step: Working; emulators: Record<string, string>; focusable?: boolean }) {
  const { step, emulators, focusable } = props;
  let text: string;
  let progress: number;
  let detail: (string | undefined)[] = [];
  switch (step.kind) {
    case "copying":
      text = t("import.copying", { title: step.title, done: step.done + 1, total: step.total });
      progress = step.progress;
      detail = [
        t("import.copied", { done: sizeText(progress * step.bytes), total: sizeText(step.bytes) }),
        remainingText(step.started, progress),
      ];
      break;
    case "adding":
      text = t("import.adding", { done: step.done, total: step.total });
      progress = step.done / step.total;
      break;
    case "installing":
      text = t("import.installing", { emulator: emulators[step.emulator] ?? step.emulator });
      progress = step.progress;
      detail = [remainingText(step.started, progress)];
      break;
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px", margin: "8px 0 16px" }}>
      <div>{text}</div>
      <ProgressBar focusable={focusable} nProgress={100 * progress} indeterminate={progress === 0} />
      <div style={{ opacity: 0.7, minHeight: "1.3em" }}>{detail.filter(Boolean).join(" · ")}</div>
    </div>
  );
}

// Cancels the copy under way; the games already copied stay added.
function CancelCopy({ step }: { step: Working }) {
  if (step.kind !== "copying") return null;
  return (
    <DialogButton disabled={!step.job} onClick={() => cli.jobCancel(step.job)}>
      {t("import.cancel")}
    </DialogButton>
  );
}

// The import under way, over the page that started it. Hidden (its button, or B), the import goes on and the Add
// games page shows the same progress; it closes by itself when the import ends, leaving the page's result in sight.
function ProgressModal({ closeModal }: { closeModal?: () => void }) {
  const step = useStore(importStep);
  const emulators = useStore(emulatorNames);
  const going = working(step);
  useEffect(() => {
    if (!going) closeModal?.();
  }, [going]);
  if (!going) return null;
  return (
    <ModalRoot closeModal={closeModal} bHideCloseIcon bDisableBackgroundDismiss>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("import.progress")}</DialogControlsSectionHeader>
        <ImportProgress step={step} emulators={emulators} />
        <Focusable style={{ display: "flex", gap: "8px" }}>
          <DialogButton onClick={closeModal}>{t("import.hide")}</DialogButton>
          <CancelCopy step={step} />
        </Focusable>
        <div style={{ opacity: 0.7, marginTop: "12px" }}>{t("import.hide_help")}</div>
      </DialogControlsSection>
    </ModalRoot>
  );
}

interface Actions {
  pick: () => void;
  find: () => void;
  add: (games: Game[], dest: string | null, extras: Extra[]) => void;
  copyAll: (offers: Offer[], place: Place, done: Done, rest: Extra[], added: Game[]) => void;
  nextExtras: (rest: Extra[], added: Game[], done: Done) => void;
  setStep: (step: Step) => void;
  onReceive: () => void;
}

function body(
  step: Step,
  emulators: Record<string, string>,
  fresh: number,
  { pick, find, add, copyAll, nextExtras, setStep, onReceive }: Actions,
) {
  const sources = () => setStep({ kind: "pick" });
  switch (step.kind) {
    case "pick":
      return (
        <Focusable style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
          <Row
            icon={<FaFolderOpen />}
            name={t("add.folder")}
            note={t("add.folder_note")}
            end={<FaChevronRight />}
            onClick={pick}
          />
          {fresh > 0 && (
            <Row
              icon={<FaSearch />}
              name={tn("add.new", fresh)}
              note={t("add.new_note")}
              end={<FaChevronRight />}
              onClick={find}
            />
          )}
          <Row
            icon={<FaWifi />}
            name={t("add.receive")}
            note={t("add.receive_note")}
            end={<FaChevronRight />}
            onClick={onReceive}
          />
        </Focusable>
      );
    case "scanning": {
      const counts = new Map(step.found);
      const total = step.found.reduce((sum, [, count]) => sum + count, 0);
      return (
        <>
          <Field
            label={t("import.scanning", { dir: step.walking ?? step.dir })}
            description={tn("import.found", total)}
          >
            <DialogButton disabled={!step.job} onClick={() => cli.jobCancel(step.job)}>
              {total > 0 ? t("import.stop") : t("import.cancel")}
            </DialogButton>
          </Field>
          <ProgressBar indeterminate nProgress={0} />
          {inPlatformOrder([...counts.keys()]).map((system) => (
            <Field key={system} label={nameOf("system", system)}>
              {counts.get(system)}
            </Field>
          ))}
        </>
      );
    }
    case "loading":
      return <Loading />;
    case "error":
      return (
        <>
          <Field focusable description={errorText(step.error, emulators)} />
          <DialogButton onClick={sources}>{t("add.back")}</DialogButton>
        </>
      );
    case "select": {
      if (step.games.length === 0) {
        return (
          <>
            <Field focusable label={t("import.none", { dir: step.dir ?? "ROMs" })} />
            <DialogButton onClick={sources}>{t("add.back")}</DialogButton>
          </>
        );
      }
      // The ones the library has are counted, not listed: there is nothing to choose about them.
      const fresh = step.games.filter((g) => !step.inLibrary.has(g.path));
      const known = step.games.length - fresh.length;
      if (fresh.length === 0) {
        return (
          <>
            <Field focusable label={tn("import.known", known)} />
            <DialogButton onClick={sources}>{t("add.back")}</DialogButton>
          </>
        );
      }
      return <Review step={step} fresh={fresh} known={known} emulators={emulators} add={add} setStep={setStep} />;
    }
    case "copying":
    case "adding":
    case "installing":
      return (
        <>
          <ImportProgress focusable step={step} emulators={emulators} />
          <CancelCopy step={step} />
        </>
      );
    case "extras":
      return (
        <>
          <DialogControlsSectionHeader>{t("import.extras")}</DialogControlsSectionHeader>
          <ExtrasReview
            games={step.games}
            picked={step.picked}
            onPick={(picked) => setStep({ ...step, picked })}
            place={step.place}
            copy={(offers) => copyAll(offers, step.place, step.done, step.rest, step.added)}
          >
            <DialogButton onClick={() => nextExtras(step.rest, step.added, step.done)}>{t("import.skip")}</DialogButton>
          </ExtrasReview>
        </>
      );
    case "done":
      return (
        <>
          {!step.extrasOnly && (
            <Field
              focusable
              label={tn("import.added", step.added)}
              description={step.added > 0 ? t("import.artwork_later") : undefined}
            />
          )}
          {step.copied !== undefined && <Field focusable label={tn("extras.copied", step.copied)} />}
          {step.failed > 0 && <Field focusable label={tn("import.not_added", step.failed)} />}
          {(step.blocked.length > 0 || step.pending.length > 0) && (
            <DialogControlsSectionHeader>{t("import.pending")}</DialogControlsSectionHeader>
          )}
          {step.blocked.map((b) => (
            <Field
              key={b.system}
              focusable={b.fixable ? undefined : true}
              icon={<ToneIcon tone="warn" />}
              label={nameOf("system", b.system)}
              description={lines(b.problems)}
            >
              {b.fixable && (
                <DialogButton onClick={() => Navigation.Navigate(platformRoute(b.system))}>
                  {t("game.fix_button")}
                </DialogButton>
              )}
            </Field>
          ))}
          {step.pending.length > 0 && <Field focusable description={lines(step.pending)} />}
          <Focusable style={{ display: "flex", gap: "8px" }}>
            <DialogButton
              onClick={() => {
                sources();
                Navigation.Navigate(GAMES);
              }}
            >
              {t("add.see")}
            </DialogButton>
            <DialogButton onClick={sources}>{t("add.more")}</DialogButton>
          </Focusable>
        </>
      );
  }
}

type Select = Extract<Step, { kind: "select" }>;
type Done = Extract<Step, { kind: "done" }>;

const column: CSSProperties = { display: "flex", flexDirection: "column", gap: "4px" };
const checkIcon: Record<Check, ReactNode> = {
  all: <FaCheckSquare />,
  none: <FaRegSquare />,
  some: <FaMinusSquare />,
};

interface ReviewProps {
  step: Select;
  fresh: Game[]; // the games the library does not have
  known: number; // how many it has
  emulators: Record<string, string>;
  add: Actions["add"];
  setStep: (step: Step) => void;
}

// Choosing the games to add: a row per platform, ticked whole with A. A platform opened (its arrow, or the Menu
// button) lists its games, to untick some.
function Review({ step, fresh, known, emulators, add, setStep }: ReviewProps) {
  const [limit, setLimit] = useState(ROWS_PER_WINDOW);
  const list = useRef<HTMLDivElement>(null);
  // Opening a platform or leaving it takes away the row in focus, and Steam would send the focus off to the
  // sidebar: it goes to the first row, or back to the platform's.
  const refocus = useRef(false);
  const left = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    const within = step.platform ? list.current : list.current?.querySelector(`[data-system="${left.current}"]`);
    within?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
  }, [step.platform]);
  const open = (system: string | undefined) => {
    refocus.current = true;
    left.current = step.platform;
    setLimit(ROWS_PER_WINDOW);
    setStep({ ...step, platform: system });
  };

  const groups = platforms(fresh, step.selected);
  const order = inPlatformOrder(groups.map((p) => p.system));
  groups.sort((a, b) => order.indexOf(a.system) - order.indexOf(b.system));
  const group = groups.find((p) => p.system === step.platform);
  // How many of its games are ticked and what they take, and what the platform still needs.
  const platformNote = (p: Platform<Game>) => {
    const ticked = t("import.selected", { count: p.chosen, total: p.games.length, size: sizeText(p.size) });
    return `${ticked} · ${status(step.needs[p.system] ?? [], emulators)}`;
  };
  const chosen = fresh.filter((g) => step.selected.has(g.path));
  const tick = (paths: string[]) => setStep({ ...step, selected: toggleAll(step.selected, paths) });
  const root = step.roots.find((r) => r.path === step.dest);
  const size = sizeText(needed(chosen));
  const tooBig = root !== undefined && needed(chosen) > root.free;
  const ready = chosen.length > 0 && !tooBig;
  const go = () => add(chosen, step.dest, step.extras);
  const action = tn(root ? "import.copy" : "import.add", chosen.length);
  // What the choice of a place means, said before it is taken.
  const place = root && (root.name || t("import.internal"));
  const outcome = root
    ? tooBig
      ? t("import.no_space", { size, place, free: sizeText(root.free) })
      : t("import.needed", { size, place })
    : chosen.some((g) => mayLeave(g.path, step.roots))
      ? t("import.stay_away")
      : t("import.stay");
  // The action is one press away from any row (X), not only on its button above the list.
  return (
    <Focusable
      onOptionsButton={() => tick(fresh.map((g) => g.path))}
      onOptionsActionDescription={t("import.toggle_all")}
      onSecondaryButton={ready ? go : undefined}
      onSecondaryActionDescription={ready ? action : undefined}
    >
      <Field
        label={t("import.selected", { count: chosen.length, total: fresh.length, size })}
        description={step.dir ?? t("import.new")}
      >
        <DialogButton disabled={!ready} onClick={go}>
          {action}
        </DialogButton>
      </Field>
      {/* Games in a ROMs folder are where they are kept: nothing to choose. */}
      {step.roots.length > 0 && fresh.some((g) => !kept(g.path, step.roots)) && (
        <DropdownItem
          label={t("import.destination")}
          menuLabel={t("import.destination")}
          description={outcome}
          rgOptions={[
            ...step.roots.map((r) => ({ data: r.path, label: rootLabel(r) })),
            { data: null, label: t("import.in_place") },
          ]}
          selectedOption={step.dest}
          onChange={(option) => setStep({ ...step, dest: option.data })}
        />
      )}
      <div ref={list}>
        {group ? (
          // B, like the row at the top, goes back to every platform; Y ticks this one's games.
          <Focusable
            style={column}
            onCancelButton={() => open(undefined)}
            onCancelActionDescription={t("import.all_platforms")}
            onOptionsButton={() => tick(group.games.map((g) => g.path))}
            onOptionsActionDescription={t("import.toggle_all")}
          >
            <Row icon={<FaChevronLeft />} name={t("import.all_platforms")} onClick={() => open(undefined)} />
            <Row
              icon={checkIcon[group.check]}
              name={nameOf("system", group.system)}
              note={platformNote(group)}
              onClick={() => tick(group.games.map((g) => g.path))}
            />
            <WindowedRows
              rows={group.games}
              limit={limit}
              onMore={() => setLimit((n) => n + ROWS_PER_WINDOW)}
              keyOf={(game) => game.path}
            >
              {(game) => (
                <Row
                  icon={step.selected.has(game.path) ? <FaCheckSquare /> : <FaRegSquare />}
                  name={game.title}
                  note={`${sizeText(game.size)} · ${status(game.problems, emulators)}`}
                  onClick={() => setStep({ ...step, selected: toggleOne(step.selected, game.path) })}
                />
              )}
            </WindowedRows>
          </Focusable>
        ) : (
          <Focusable style={column}>
            {groups.map((p) => (
              <div key={p.system} data-system={p.system}>
                <Focusable flow-children="horizontal" style={{ display: "flex", gap: "4px" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Row
                      icon={checkIcon[p.check]}
                      name={nameOf("system", p.system)}
                      note={platformNote(p)}
                      onClick={() => tick(p.games.map((g) => g.path))}
                      actions={{ onMenuButton: () => open(p.system), onMenuActionDescription: t("import.choose") }}
                    />
                  </div>
                  <DialogButton
                    style={{ minWidth: 0, width: "56px", flexShrink: 0 }}
                    onClick={() => open(p.system)}
                    onOKActionDescription={t("import.choose")}
                  >
                    <FaChevronRight />
                  </DialogButton>
                </Focusable>
              </div>
            ))}
          </Focusable>
        )}
      </div>
      {known > 0 && <Field focusable description={tn("import.known", known)} />}
    </Focusable>
  );
}

// A platform of the games added that still needs something, in the user's words.
interface Blocked {
  system: string;
  problems: string[];
  fixable: boolean; // its page has something to press for them
}

export function rootLabel(root: Root): string {
  return `${root.name || t("import.internal")} · ${t("import.free", { size: sizeText(root.free) })}`;
}

// What a game or a platform still needs, or that it needs nothing.
function status(problems: CliError[], emulators: Record<string, string>): string {
  return problems.length === 0 ? t("import.ready") : problems.map((p) => errorText(p, emulators)).join(" · ");
}
