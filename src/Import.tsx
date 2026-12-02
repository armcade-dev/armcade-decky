import { openFilePicker } from "@decky/api";
import {
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  Field,
  Focusable,
  ProgressBarWithInfo,
  SteamSpinner,
  ToggleField,
} from "@decky/ui";
import { useEffect, useState } from "react";
import * as cli from "./cli";
import type { CliError, GameDetail } from "./cli";
import { withProgress } from "./jobs";
import { queueArtwork } from "./artwork";
import { errorText, nameOf, t } from "./i18n";
import { forgetLibrary } from "./library";
import { takeImportRequest } from "./navigation";
import { sizeText } from "./size";
import { addShortcut, armcadeShortcuts } from "./steam";

type Step =
  | { kind: "pick" }
  | { kind: "scanning"; dir: string }
  | { kind: "select"; dir: string; games: GameDetail[]; inLibrary: Set<string>; selected: Set<string> }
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

function emulatorsMissing(games: GameDetail[]): string[] {
  const ids = games.flatMap((g) =>
    g.problems.filter((p) => p.code === "emulator_missing").map((p) => String(p.params?.emulator)),
  );
  return [...new Set(ids)];
}

export function ImportSection() {
  const [step, setStep] = useState<Step>({ kind: "pick" });
  const [emulators, setEmulators] = useState<Record<string, string>>({});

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
    const known = await cli.emulatorsList();
    if (known.ok) setEmulators(Object.fromEntries(known.data.emulators.map((e) => [e.id, e.name])));
    const inLibrary = new Set((await armcadeShortcuts(await cli.cliPath())).map((s) => s.path));
    const selected = new Set(games.map((g) => g.path).filter((p) => !inLibrary.has(p)));
    setStep({ kind: "select", dir, games, inLibrary, selected });
  };

  useEffect(() => {
    if (takeImportRequest()) pick();
  }, []);

  const add = async (games: GameDetail[]) => {
    const exe = await cli.cliPath();
    const added: { appid: number; title: string }[] = [];
    for (const game of games) {
      setStep({ kind: "adding", done: added.length, total: games.length });
      try {
        added.push({ appid: await addShortcut(exe, game.title, game.path), title: game.title });
      } catch (e) {
        console.error("Armcade: adding a shortcut for", game.path, e);
      }
    }
    // Artwork takes seconds per game: it goes on in the background, past this page.
    queueArtwork(added);
    forgetLibrary();
    const pending = games.flatMap((g) => g.problems).filter((p) => p.code !== "emulator_missing");
    for (const emulator of emulatorsMissing(games)) {
      setStep({ kind: "installing", emulator, progress: 0 });
      const result = await withProgress(
        (job) => cli.emulatorsInstall(job, emulator),
        (progress) => setStep({ kind: "installing", emulator, progress }),
      );
      if (!result.ok) pending.push(result.error);
    }
    const texts = [...new Set(pending.map((p) => errorText(p, emulators)))];
    setStep({ kind: "done", added: added.length, failed: games.length - added.length, pending: texts });
  };

  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("import.title")}</DialogControlsSectionHeader>
      {body(step, emulators, { pick, add, setStep })}
    </DialogControlsSection>
  );
}

interface Actions {
  pick: () => void;
  add: (games: GameDetail[]) => void;
  setStep: (step: Step) => void;
}

function body(step: Step, emulators: Record<string, string>, { pick, add, setStep }: Actions) {
  switch (step.kind) {
    case "pick":
      return <DialogButton onClick={pick}>{t("import.pick")}</DialogButton>;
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
          <DialogButton onClick={pick}>{t("import.pick")}</DialogButton>
        </>
      );
    case "select": {
      if (step.games.length === 0) {
        return (
          <>
            <Field focusable label={t("import.none", { dir: step.dir })} />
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
      return (
        <>
          <Field label={step.dir}>
            <DialogButton disabled={chosen.length === 0} onClick={() => add(chosen)}>
              {t("import.add", { count: chosen.length })}
            </DialogButton>
          </Field>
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

function description(game: GameDetail, inLibrary: boolean, emulators: Record<string, string>) {
  const status = inLibrary
    ? [t("import.in_library")]
    : game.problems.length === 0
      ? [t("import.ready")]
      : game.problems.map((p) => errorText(p, emulators));
  const system = `${nameOf("system", game.system)} · ${sizeText(game.size)}`;
  return [system, ...status].map((text) => <div key={text}>{text}</div>);
}
