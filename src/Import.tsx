import { openFilePicker } from "@decky/api";
import {
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  DropdownItem,
  Field,
  Focusable,
  ProgressBarWithInfo,
  SteamSpinner,
  ToggleField,
} from "@decky/ui";
import { useEffect } from "react";
import * as cli from "./cli";
import type { CliError, GameDetail, Root } from "./cli";
import { withProgress } from "./jobs";
import { queueArtwork } from "./artwork";
import { errorText, nameOf, t } from "./i18n";
import { forgetLibrary } from "./library";
import { takeImportRequest } from "./navigation";
import { installDir, libraryDir, needed, notAGame, unknown } from "./install";
import { sizeText } from "./size";
import { createStore } from "./store";
import { useStore } from "./useStore";
import { addShortcut, armcadeShortcuts } from "./steam";

type Step =
  | { kind: "pick" }
  | { kind: "scanning"; dir?: string } // no dir: every root's ROMs folder
  | {
      kind: "select";
      dir?: string; // absent: the new games of every root's ROMs folder
      games: GameDetail[];
      inLibrary: Set<string>;
      selected: Set<string>;
      roots: Root[];
      dest: string | null; // the root to copy them to; null: they stay where they are
    }
  | { kind: "copying"; title: string; done: number; total: number; progress: number; job: string }
  | { kind: "adding"; done: number; total: number }
  | { kind: "installing"; emulator: string; progress: number }
  | { kind: "done"; added: number; failed: number; pending: string[] }
  | { kind: "error"; error: CliError };

// The picker opens where the last import was: a convenience only, nothing depends on it.
const LAST_DIR = "armcade.import.dir";
function lastDir(): string {
  try {
    return localStorage.getItem(LAST_DIR) ?? "/run/media";
  } catch {
    return "/run/media";
  }
}
function rememberDir(dir: string) {
  try {
    localStorage.setItem(LAST_DIR, dir);
  } catch {
    // Private storage unavailable: the picker opens at the default next time.
  }
}

// Where an import is and the emulators' names it shows: kept outside the page, so a copy that takes minutes is
// found again, with its progress and its cancel, after leaving the page and coming back.
const importStep = createStore<Step>({ kind: "pick" });
const emulatorNames = createStore<Record<string, string>>({});

// Files the CLI said are not games (an update, a file of another kind), so a search for new games does not read
// them again; forgotten when the plugin reloads.
const rejected = new Set<string>();

function emulatorsMissing(games: GameDetail[]): string[] {
  const ids = games.flatMap((g) =>
    g.problems.filter((p) => p.code === "emulator_missing").map((p) => String(p.params?.emulator)),
  );
  return [...new Set(ids)];
}

export function ImportSection() {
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
    try {
      // The real path: /run/media/SANDISK is a link to /run/media/armada/SANDISK, and a game is its path.
      dir = (await openFilePicker(1 /* FileSelectionType.FOLDER */, lastDir(), false, true)).realpath;
    } catch {
      return; // closed without a folder
    }
    rememberDir(dir);
    setStep({ kind: "scanning", dir });
    const list = await cli.gamesList(dir);
    if (!list.ok) return setStep({ kind: "error", error: list.error });
    // What runs each game, and what stops it, is games show's: the listing says what the files are.
    const shown = list.data.games.length > 0 ? await cli.gamesShowMany(list.data.games.map((g) => g.path)) : null;
    if (shown && !shown.ok) return setStep({ kind: "error", error: shown.error });
    const games = (shown?.data.games ?? []).filter((g): g is GameDetail => !("error" in g));
    const inLibrary = new Set((await armcadeShortcuts(await cli.cliPath())).map((s) => s.path));
    await review(games, inLibrary, await cli.roots(), dir);
  };

  const review = async (games: GameDetail[], inLibrary: Set<string>, roots: Root[], dir?: string) => {
    const known = await cli.emulatorsList();
    if (known.ok) setEmulators(Object.fromEntries(known.data.emulators.map((e) => [e.id, e.name])));
    const selected = new Set(games.map((g) => g.path).filter((p) => !inLibrary.has(p)));
    setStep({ kind: "select", dir, games, inLibrary, selected, roots, dest: null });
  };

  // The games in every root's ROMs folder that the library does not have. Files are listed by name, which costs
  // a walk, and only the new ones are opened to be recognised.
  const find = async () => {
    setStep({ kind: "scanning" });
    const inLibrary = new Set((await armcadeShortcuts(await cli.cliPath())).map((s) => s.path));
    const candidates: string[] = [];
    for (const root of await cli.roots()) {
      const list = await cli.gamesCandidates(libraryDir(root.path));
      if (list.ok) candidates.push(...list.data.games.map((g) => g.path));
      else if (list.error.code !== "not_found") return setStep({ kind: "error", error: list.error }); // no ROMs folder
    }
    const fresh = unknown(candidates, inLibrary, rejected);
    const shown = fresh.length > 0 ? await cli.gamesShowMany(fresh) : null;
    if (shown && !shown.ok) return setStep({ kind: "error", error: shown.error });
    const games: GameDetail[] = [];
    for (const g of shown?.data.games ?? []) {
      if (!("error" in g)) games.push(g);
      else if (notAGame(g.error.code)) rejected.add(g.path);
    }
    // They are in a root already: nowhere to copy them to.
    await review(games, inLibrary, []);
  };

  // Coming back: work under way and its result are shown as they are; a list read earlier is not, as the library
  // and the disks may have changed since.
  useEffect(() => {
    const kind = importStep.get().kind;
    if (kind === "select" || kind === "error") setStep({ kind: "pick" });
    const idle = kind !== "scanning" && kind !== "copying" && kind !== "adding" && kind !== "installing";
    if (takeImportRequest() && idle) pick();
  }, []);

  // Copies a game into its system's folder of the root, one at a time: the copy's path, or why there is none.
  const copy = (game: GameDetail, dest: string, done: number, total: number) => {
    const copying = { kind: "copying" as const, title: game.title, done, total };
    let running = "";
    return withProgress(
      (job) => {
        running = job;
        setStep({ ...copying, progress: 0, job });
        return cli.gamesCopy(job, game.path, installDir(dest, game.system));
      },
      (progress) => setStep({ ...copying, progress, job: running }),
    );
  };

  const add = async (games: GameDetail[], dest: string | null) => {
    const exe = await cli.cliPath();
    const added: { appid: number; title: string }[] = [];
    const here: GameDetail[] = []; // the games that made it: what they still need is asked of these only
    const failures: CliError[] = [];
    const notes: string[] = [];
    for (const [i, game] of games.entries()) {
      let path = game.path;
      if (dest) {
        const copied = await copy(game, dest, i, games.length);
        if (!copied.ok) {
          failures.push(copied.error);
          if (copied.error.code === "cancelled") break;
          continue;
        }
        path = copied.data.path;
        // Eden reads updates from one folder, which cannot follow games kept in several places.
        if (game.extras.length > 0) notes.push(t("import.extras_not_copied", { title: game.title }));
      }
      setStep({ kind: "adding", done: added.length, total: games.length });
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
    const pending = [...failures, ...here.flatMap((g) => g.problems).filter((p) => p.code !== "emulator_missing")];
    for (const emulator of emulatorsMissing(here)) {
      setStep({ kind: "installing", emulator, progress: 0 });
      const result = await withProgress(
        (job) => cli.emulatorsInstall(job, emulator),
        (progress) => setStep({ kind: "installing", emulator, progress }),
      );
      if (!result.ok) pending.push(result.error);
    }
    const texts = [...new Set([...pending.map((p) => errorText(p, emulators)), ...notes])];
    setStep({ kind: "done", added: added.length, failed: games.length - added.length, pending: texts });
  };

  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("import.title")}</DialogControlsSectionHeader>
      {body(step, emulators, { pick, find, add, setStep })}
    </DialogControlsSection>
  );
}

interface Actions {
  pick: () => void;
  find: () => void;
  add: (games: GameDetail[], dest: string | null) => void;
  setStep: (step: Step) => void;
}

function body(step: Step, emulators: Record<string, string>, { pick, find, add, setStep }: Actions) {
  switch (step.kind) {
    case "pick":
      return (
        <Focusable style={{ display: "flex", gap: "8px" }}>
          <DialogButton onClick={find}>{t("import.find")}</DialogButton>
          <DialogButton onClick={pick}>{t("import.pick")}</DialogButton>
        </Focusable>
      );
    case "scanning":
      return (
        <Field label={step.dir ? t("import.scanning", { dir: step.dir }) : t("import.finding")} focusable>
          <SteamSpinner />
        </Field>
      );
    case "error":
      return (
        <>
          <Field focusable description={errorText(step.error, emulators)} />
          <DialogButton onClick={pick}>{t("import.pick")}</DialogButton>
        </>
      );
    case "select": {
      if (step.games.length === 0) {
        return (
          <>
            <Field focusable label={step.dir ? t("import.none", { dir: step.dir }) : t("import.none_new")} />
            <DialogButton onClick={pick}>{t("import.pick")}</DialogButton>
          </>
        );
      }
      const chosen = step.games.filter((g) => step.selected.has(g.path));
      const toggle = (path: string, on: boolean) => {
        const selected = new Set(step.selected);
        if (on) selected.add(path);
        else selected.delete(path);
        setStep({ ...step, selected });
      };
      const root = step.roots.find((r) => r.path === step.dest);
      const size = sizeText(needed(chosen));
      const tooBig = root !== undefined && needed(chosen) > root.free;
      return (
        <>
          <Field label={step.dir ?? t("import.new")}>
            <DialogButton disabled={chosen.length === 0 || tooBig} onClick={() => add(chosen, step.dest)}>
              {t(root ? "import.copy" : "import.add", { count: chosen.length })}
            </DialogButton>
          </Field>
          {step.roots.length > 0 && (
            <DropdownItem
              label={t("import.destination")}
              description={root && t(tooBig ? "import.no_space" : "import.needed", { size })}
              rgOptions={[
                { data: null, label: t("import.in_place") },
                ...step.roots.map((r) => ({ data: r.path, label: rootLabel(r) })),
              ]}
              selectedOption={step.dest}
              onChange={(option) => setStep({ ...step, dest: option.data })}
            />
          )}
          {step.games.map((game) => (
            <ToggleField
              key={game.path}
              label={game.title}
              description={description(game, step.inLibrary.has(game.path), emulators)}
              checked={step.selected.has(game.path)}
              onChange={(on) => toggle(game.path, on)}
            />
          ))}
        </>
      );
    }
    case "copying":
      return (
        <>
          <ProgressBarWithInfo
            focusable
            nProgress={100 * step.progress}
            indeterminate={step.progress === 0}
            sOperationText={t("import.copying", { title: step.title, done: step.done + 1, total: step.total })}
          />
          <DialogButton onClick={() => cli.jobCancel(step.job)}>{t("import.cancel")}</DialogButton>
        </>
      );
    case "adding":
      return (
        <ProgressBarWithInfo
          focusable
          nProgress={(100 * step.done) / step.total}
          sOperationText={t("import.adding", { done: step.done, total: step.total })}
        />
      );
    case "installing":
      return (
        <ProgressBarWithInfo
          focusable
          nProgress={100 * step.progress}
          indeterminate={step.progress === 0}
          sOperationText={t("import.installing", { emulator: emulators[step.emulator] ?? step.emulator })}
        />
      );
    case "done":
      return (
        <>
          <Field
            focusable
            label={t("import.added", { count: step.added })}
            description={step.added > 0 ? t("import.artwork_later") : undefined}
          />
          {step.failed > 0 && <Field focusable label={t("import.not_added", { count: step.failed })} />}
          {step.pending.length > 0 && (
            <Field
              focusable
              label={t("import.pending")}
              description={step.pending.map((text) => (
                <div key={text}>{text}</div>
              ))}
            />
          )}
          <Focusable style={{ display: "flex", gap: "8px" }}>
            <DialogButton onClick={pick}>{t("import.another")}</DialogButton>
            <DialogButton onClick={() => setStep({ kind: "pick" })}>{t("import.finish")}</DialogButton>
          </Focusable>
        </>
      );
  }
}

export function rootLabel(root: Root): string {
  return `${root.name || t("import.internal")} · ${t("import.free", { size: sizeText(root.free) })}`;
}

function description(game: GameDetail, inLibrary: boolean, emulators: Record<string, string>) {
  const status = inLibrary
    ? [t("import.in_library")]
    : game.problems.length === 0
      ? [t("import.ready")]
      : game.problems.map((p) => errorText(p, emulators));
  const system = `${nameOf("system", game.system)} · ${sizeText(game.size)}`;
  return [system, ...status].map((text) => <div key={text}>{text}</div>);
}
