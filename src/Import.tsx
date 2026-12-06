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
  SteamSpinner,
} from "@decky/ui";
import { useEffect } from "react";
import { FaCheckSquare, FaChevronRight, FaFolderOpen, FaRegSquare, FaSearch, FaWifi } from "react-icons/fa";
import * as cli from "./cli";
import type { CliError, GameDetail, Root } from "./cli";
import { withProgress } from "./jobs";
import { queueArtwork } from "./artwork";
import { errorText, nameOf, t, tn } from "./i18n";
import { forgetLibrary } from "./library";
import { GAMES, platformRoute } from "./navigation";
import { ToneIcon } from "./icons";
import { lines } from "./common";
import { blockedPlatforms } from "./problems";
import { pickGames, Row } from "./Picker";
import {
  bySystem,
  copied,
  defaultDest,
  installDir,
  kept,
  libraryDir,
  libraryRoots,
  mayLeave,
  needed,
  notAGame,
  remaining,
  unknown,
} from "./install";
import { sizeText } from "./size";
import { createStore } from "./store";
import { useStore } from "./useStore";
import { addShortcut, armcadeShortcuts } from "./steam";

type Step =
  | { kind: "pick" }
  | { kind: "scanning"; dir: string }
  | {
      kind: "select";
      dir?: string; // absent: the new games of the library's ROMs folders
      games: GameDetail[];
      inLibrary: Set<string>;
      selected: Set<string>;
      roots: Root[]; // the library's: where games can be copied to
      dest: string | null; // the root to copy them to; null: they stay where they are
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
  // pending: what failed and notes; blocked: what each platform of the games added still needs, to fix on its page.
  | { kind: "done"; added: number; failed: number; pending: string[]; blocked: Blocked[] }
  | { kind: "error"; error: CliError };

// Where an import is and the emulators' names it shows: kept outside the page, so a copy that takes minutes is
// found again, with its progress and its cancel, after leaving the page and coming back.
const importStep = createStore<Step>({ kind: "pick" });
const emulatorNames = createStore<Record<string, string>>({});
// The games copied by hand into the library's ROMs folders that the library does not have: looked for each time
// the page opens, and offered when there are some.
const newGames = createStore<GameDetail[]>([]);

// Where games are kept: internal storage and the cards.
const library = async () => libraryRoots(await cli.roots(), await cli.volumes());

// Files the CLI said are not games (an update, a file of another kind), so a search for new games does not read
// them again; forgotten when the plugin reloads.
const rejected = new Set<string>();

// What the games lack and armcade installs: each emulator missing, or a frontend whose core is, with those cores.
function toInstall(games: GameDetail[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const g of games) {
    const missing = g.problems.some((p) => p.code === "emulator_missing");
    const cores = g.problems.filter((p) => p.code === "core_missing").map((p) => String(p.params?.core));
    if (!g.emulator || (!missing && cores.length === 0)) continue;
    out.set(g.emulator, [...new Set([...(out.get(g.emulator) ?? []), ...cores])]);
  }
  return out;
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
      ({ path: dir, games: paths } = await pickGames());
    } catch {
      return; // closed without a choice
    }
    setStep({ kind: "scanning", dir });
    if (paths.length === 0) {
      // The whole folder, subfolders too: recognised, which leaves out what is not a game.
      const list = await cli.gamesList(dir);
      if (!list.ok) return setStep({ kind: "error", error: list.error });
      paths = list.data.games.map((g) => g.path);
    }
    // What runs each game, and what stops it, is games show's: the listing says what the files are.
    const shown = paths.length > 0 ? await cli.gamesShowMany(paths) : null;
    if (shown && !shown.ok) return setStep({ kind: "error", error: shown.error });
    const games = (shown?.data.games ?? []).filter((g): g is GameDetail => !("error" in g));
    const inLibrary = new Set((await armcadeShortcuts(await cli.cliPath())).map((s) => s.path));
    await review(games, inLibrary, await library(), dir);
  };

  const review = async (games: GameDetail[], inLibrary: Set<string>, roots: Root[], dir?: string) => {
    const known = await cli.emulatorsList();
    if (known.ok) setEmulators(Object.fromEntries(known.data.emulators.map((e) => [e.id, e.name])));
    const selected = new Set(games.map((g) => g.path).filter((p) => !inLibrary.has(p)));
    setStep({ kind: "select", dir, games, inLibrary, selected, roots, dest: defaultDest([...selected], roots) });
  };

  // The games in the library's ROMs folders that the library does not have. Files are listed by name, which costs
  // a walk, and only the new ones are opened to be recognised. A folder that cannot be read has none.
  const findNew = async () => {
    const inLibrary = new Set((await armcadeShortcuts(await cli.cliPath())).map((s) => s.path));
    const candidates: string[] = [];
    for (const root of await library()) {
      const list = await cli.gamesCandidates(libraryDir(root.path));
      if (list.ok) candidates.push(...list.data.games.map((g) => g.path));
    }
    const fresh = unknown(candidates, inLibrary, rejected);
    const shown = fresh.length > 0 ? await cli.gamesShowMany(fresh) : null;
    const games: GameDetail[] = [];
    for (const g of (shown?.ok && shown.data.games) || []) {
      if (!("error" in g)) games.push(g);
      else if (notAGame(g.error.code)) rejected.add(g.path);
    }
    newGames.set(games);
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
  const copy = (game: GameDetail, dest: string, copying: Copying, overall: (progress: number) => number) => {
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

  const add = async (games: GameDetail[], dest: string | null) => {
    const exe = await cli.cliPath();
    const added: { appid: number; title: string }[] = [];
    const here: GameDetail[] = []; // the games that made it: what they still need is asked of these only
    const failures: CliError[] = [];
    const notes: string[] = [];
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
        // Eden reads updates from one folder, which cannot follow games kept in several places.
        if (game.extras.length > 0) notes.push(t("import.extras_not_copied", { title: game.title }));
      }
      // A shortcut takes no time: between two copies the bar stays the copy's.
      if (!dest) setStep({ kind: "adding", done: added.length, total: games.length });
      try {
        added.push({ appid: await addShortcut(exe, game.title, path), title: game.title });
        here.push(game);
      } catch (e) {
        console.error("Armcade: adding a shortcut for", path, e);
      }
    }
    // Artwork takes seconds per game: it goes on in the background, past this page.
    queueArtwork(added);
    forgetLibrary();
    const pending = [...failures];
    for (const [emulator, cores] of toInstall(here)) {
      const installing = { kind: "installing" as const, emulator, started: Date.now() };
      setStep({ ...installing, progress: 0 });
      const result = await withProgress(
        (job) => cli.emulatorsInstall(job, emulator, cores),
        (progress) => setStep({ ...installing, progress }),
      );
      if (!result.ok) pending.push(result.error);
    }
    forgetLibrary(); // the emulators just installed take their games' problems away
    // Asked once the emulators are in: a platform whose emulator was missing only now tells what else it needs.
    const doctor = await cli.doctor();
    const systems = new Set(here.map((g) => g.system));
    const blocked = doctor.ok ? blockedPlatforms(doctor.data, systems, (p) => errorText(p, emulators)) : [];
    if (doctor.ok) pending.push(...doctor.data.device);
    else pending.push(doctor.error);
    const texts = [...new Set([...pending.map((p) => errorText(p, emulators)), ...notes])];
    setStep({ kind: "done", added: added.length, failed: games.length - added.length, pending: texts, blocked });
  };

  return body(step, emulators, fresh.length, { pick, find, add, setStep, onReceive });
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
  add: (games: GameDetail[], dest: string | null) => void;
  setStep: (step: Step) => void;
  onReceive: () => void;
}

function body(
  step: Step,
  emulators: Record<string, string>,
  fresh: number,
  { pick, find, add, setStep, onReceive }: Actions,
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
    case "scanning":
      return (
        <Field label={t("import.scanning", { dir: step.dir })} focusable>
          <SteamSpinner />
        </Field>
      );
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
      const chosen = fresh.filter((g) => step.selected.has(g.path));
      const toggle = (path: string) => {
        const selected = new Set(step.selected);
        if (!selected.delete(path)) selected.add(path);
        setStep({ ...step, selected });
      };
      const toggleAll = () =>
        setStep({ ...step, selected: new Set(chosen.length === fresh.length ? [] : fresh.map((g) => g.path)) });
      const root = step.roots.find((r) => r.path === step.dest);
      const size = sizeText(needed(chosen));
      const tooBig = root !== undefined && needed(chosen) > root.free;
      const ready = chosen.length > 0 && !tooBig;
      const go = () => add(chosen, step.dest);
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
          onOptionsButton={toggleAll}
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
          {bySystem(fresh).map(([system, games]) => (
            <Focusable key={system} style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <div style={{ margin: "14px 0 4px", fontSize: "0.8em", fontWeight: "bold", opacity: 0.7 }}>
                {nameOf("system", system)} ({games.length})
              </div>
              {games.map((game) => (
                <Row
                  key={game.path}
                  icon={step.selected.has(game.path) ? <FaCheckSquare /> : <FaRegSquare />}
                  name={game.title}
                  note={`${sizeText(game.size)} · ${status(game, emulators)}`}
                  onClick={() => toggle(game.path)}
                />
              ))}
            </Focusable>
          ))}
          {known > 0 && <Field focusable description={tn("import.known", known)} />}
        </Focusable>
      );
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
    case "done":
      return (
        <>
          <Field
            focusable
            label={tn("import.added", step.added)}
            description={step.added > 0 ? t("import.artwork_later") : undefined}
          />
          {step.failed > 0 && <Field focusable label={tn("import.not_added", step.failed)} />}
          {(step.blocked.length > 0 || step.pending.length > 0) && (
            <DialogControlsSectionHeader>{t("import.pending")}</DialogControlsSectionHeader>
          )}
          {step.blocked.map((b) => (
            <Field
              key={b.system}
              icon={<ToneIcon tone="warn" />}
              label={nameOf("system", b.system)}
              description={lines(b.problems)}
            >
              <DialogButton onClick={() => Navigation.Navigate(platformRoute(b.system))}>
                {t("game.fix_button")}
              </DialogButton>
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

// A platform of the games added that still needs something, in the user's words.
interface Blocked {
  system: string;
  problems: string[];
}

export function rootLabel(root: Root): string {
  return `${root.name || t("import.internal")} · ${t("import.free", { size: sizeText(root.free) })}`;
}

// What a game still needs, or that it needs nothing.
function status(game: GameDetail, emulators: Record<string, string>): string {
  return game.problems.length === 0 ? t("import.ready") : game.problems.map((p) => errorText(p, emulators)).join(" · ");
}
