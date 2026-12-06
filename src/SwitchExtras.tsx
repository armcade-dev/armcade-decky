import { toaster } from "@decky/api";
import {
  DialogButton,
  DialogControlsSectionHeader,
  Field,
  Focusable,
  Navigation,
  ProgressBarWithInfo,
} from "@decky/ui";
import { ReactNode, useEffect, useState } from "react";
import { FaCheckSquare, FaRegSquare } from "react-icons/fa";
import * as cli from "./cli";
import type { Root } from "./cli";
import { lines, Loading, SubPage } from "./common";
import { type GameExtras, matchExtras, type Offer, release } from "./extras";
import { errorText, nameOf, t, tn } from "./i18n";
import { libraryRoots, needed, updatesDest } from "./install";
import { withJob, withProgress } from "./jobs";
import { useLibrary } from "./library";
import { pickPath, Row } from "./Picker";
import { sizeText } from "./size";
import { createStore } from "./store";
import { useStore } from "./useStore";

// The emulator setting that names the folder its updates and DLC are read from.
export const UPDATES_DIR = "updates.dir";

type Step =
  | { kind: "start" }
  | { kind: "scanning"; dir: string }
  | { kind: "review"; dir: string; games: GameExtras[]; others: number; picked: Set<string> }
  | { kind: "copying"; done: number; total: number; title: string; progress: number; job: string }
  | { kind: "done"; copied: number; failed: string[] }
  | { kind: "error"; text: string };

// Outlives the page: a copy goes on when it is left, and the page finds it again.
const extrasStep = createStore<Step>({ kind: "start" });

// Where this platform's updates are read from and where Armcade copies them.
interface Place {
  emulator: string;
  setting: string; // the folder set, "" when none
  dest: { dir: string; set: boolean };
  free?: number;
}

async function findPlace(system: string, gamePaths: string[]): Promise<Place | string> {
  const systems = await cli.systemsList();
  if (!systems.ok) return errorText(systems.error);
  const emulator = systems.data.systems.find((s) => s.system === system)?.emulator;
  if (!emulator) return errorText({ code: "emulator_unsupported", params: { system }, message: "" });
  const specs = await cli.configSpecs(emulator, null);
  if (!specs.ok) return errorText(specs.error);
  const setting = specs.data.settings.find((s) => s.key === UPDATES_DIR)?.value ?? "";
  const writable: Root[] = await cli.roots();
  const library = libraryRoots(writable, await cli.volumes());
  const dest = updatesDest(setting, writable, library, gamePaths);
  const root = [...writable].sort((a, b) => b.path.length - a.path.length).find((r) => dest.dir.startsWith(r.path));
  return { emulator, setting, dest, free: root?.free };
}

export function SwitchExtrasPage({ system }: { system: string }) {
  const step = useStore(extrasStep);
  const library = useLibrary();
  const [place, setPlace] = useState<Place | string | undefined>();
  const games =
    library && !("code" in library)
      ? library.games.flatMap((g) => (g.game?.system === system ? [{ ...g.game, title: g.shortcut.name }] : []))
      : undefined;

  useEffect(() => {
    if (games)
      findPlace(
        system,
        games.map((g) => g.path),
      ).then(setPlace);
  }, [games === undefined]);

  const scan = async (dir: string) => {
    if (!games || !place || typeof place === "string") return;
    extrasStep.set({ kind: "scanning", dir });
    const list = (dir: string) => withJob((job) => cli.gamesExtras(job, dir));
    const [found, there] = [await list(dir), await list(place.dest.dir)];
    if (!found.ok) return extrasStep.set({ kind: "error", text: errorText(found.error) });
    const matched = matchExtras(found.data.items ?? [], games, there.ok ? (there.data.items ?? []) : []);
    const picked = new Set(matched.games.flatMap((g) => g.offers.filter((o) => o.picked).map((o) => o.extra.path)));
    extrasStep.set({ kind: "review", dir, ...matched, picked });
  };

  const choose = async () => {
    try {
      await scan(await pickPath("folder"));
    } catch {
      // closed without a folder
    }
  };

  const copy = async (offers: Offer[]) => {
    if (!place || typeof place === "string") return;
    const failed: string[] = [];
    let copied = 0;
    for (const [i, { extra }] of offers.entries()) {
      const at = { kind: "copying" as const, done: i, total: offers.length, title: extra.title };
      const result = await withProgress(
        (job) => {
          extrasStep.set({ ...at, progress: 0, job });
          return cli.gamesCopy(job, extra.path, place.dest.dir);
        },
        (progress) => {
          const now = extrasStep.get();
          if (now.kind === "copying") extrasStep.set({ ...now, progress });
        },
      );
      if (result.ok) copied++;
      else if (result.error.code === "cancelled") break;
      else if (result.error.code !== "already_exists") failed.push(errorText(result.error));
    }
    if (copied > 0 && place.dest.set) {
      const set = await cli.configSet(place.emulator, UPDATES_DIR, place.dest.dir, null, null);
      if (!set.ok) failed.push(errorText(set.error));
    }
    if (copied > 0) toaster.toast({ title: "Armcade", body: tn("extras.copied", copied) });
    extrasStep.set({ kind: "done", copied, failed });
  };

  const title = t("extras.title", { system: nameOf("system", system) });
  if (place === undefined) return <SubPage title={title}>{<Loading />}</SubPage>;
  if (typeof place === "string") return <SubPage title={title}>{<Field focusable description={place} />}</SubPage>;

  const where = place.setting ? place.dest.dir : t("extras.folder_new", { dir: place.dest.dir });
  return <SubPage title={title}>{body(step, place, where, { choose, copy })}</SubPage>;
}

function body(step: Step, place: Place, where: string, on: { choose: () => void; copy: (offers: Offer[]) => void }) {
  const choose = <DialogButton onClick={on.choose}>{t("extras.choose")}</DialogButton>;
  switch (step.kind) {
    case "start":
      return (
        <Field label={t("extras.folder")} description={lines([where, t("extras.help")])}>
          {choose}
        </Field>
      );
    case "scanning":
      return (
        <>
          <Field focusable label={t("extras.scanning", { dir: step.dir })} />
          <Loading />
        </>
      );
    case "error":
      return (
        <Field focusable description={step.text}>
          {choose}
        </Field>
      );
    case "copying":
      return (
        <>
          <ProgressBarWithInfo
            focusable
            nProgress={(100 * (step.done + step.progress)) / step.total}
            sOperationText={t("extras.copying", { done: step.done + 1, total: step.total, title: step.title })}
          />
          <DialogButton onClick={() => cli.jobCancel(step.job)}>{t("import.cancel")}</DialogButton>
        </>
      );
    case "done":
      return (
        <>
          <Field focusable label={tn("extras.copied", step.copied)} description={place.dest.dir} />
          {step.failed.length > 0 && <Field focusable description={lines(step.failed)} />}
          <Focusable style={{ display: "flex", gap: "8px" }}>
            {choose}
            <DialogButton onClick={() => Navigation.NavigateBack()}>{t("import.finish")}</DialogButton>
          </Focusable>
        </>
      );
    case "review":
      return <Review step={step} place={place} where={where} choose={choose} copy={on.copy} />;
  }
}

function Review(props: {
  step: Extract<Step, { kind: "review" }>;
  place: Place;
  where: string;
  choose: ReactNode;
  copy: (offers: Offer[]) => void;
}) {
  const { step, place, where, choose, copy } = props;
  const offers = step.games.flatMap((g) => g.offers);
  const fresh = offers.filter((o) => !o.present);
  const chosen = fresh.filter((o) => step.picked.has(o.extra.path));
  const size = needed(chosen.map((o) => o.extra));
  const tooBig = place.free !== undefined && size > place.free;
  const ready = chosen.length > 0 && !tooBig;
  const toggle = (path: string) => {
    const picked = new Set(step.picked);
    if (!picked.delete(path)) picked.add(path);
    extrasStep.set({ ...step, picked });
  };
  const toggleAll = () =>
    extrasStep.set({
      ...step,
      picked: new Set(chosen.length === fresh.length ? [] : fresh.map((o) => o.extra.path)),
    });
  const go = () => copy(chosen);
  const action = tn("extras.copy", chosen.length);
  const others = step.others > 0 && <Field focusable description={tn("extras.others", step.others)} />;

  if (offers.length === 0) {
    return (
      <>
        <Field focusable label={t("extras.none", { dir: step.dir })}>
          {choose}
        </Field>
        {others}
      </>
    );
  }
  return (
    <Focusable
      onOptionsButton={toggleAll}
      onOptionsActionDescription={t("import.toggle_all")}
      onSecondaryButton={ready ? go : undefined}
      onSecondaryActionDescription={ready ? action : undefined}
    >
      <Field
        label={t("import.selected", { count: chosen.length, total: fresh.length, size: sizeText(size) })}
        description={
          tooBig
            ? t("extras.no_space", { size: sizeText(size), free: sizeText(place.free ?? 0) })
            : t("extras.to", { dir: where })
        }
      >
        <DialogButton disabled={!ready} onClick={go}>
          {action}
        </DialogButton>
      </Field>
      {step.games.map((game) => (
        <Focusable key={game.identity}>
          <DialogControlsSectionHeader>{game.title}</DialogControlsSectionHeader>
          {game.offers.map(({ extra, present }) => (
            <Row
              key={extra.path}
              icon={present || step.picked.has(extra.path) ? <FaCheckSquare /> : <FaRegSquare />}
              name={
                extra.kind === "update"
                  ? t("extras.update", { version: extra.version !== undefined ? release(extra.version) : "" }).trim()
                  : t("extras.dlc")
              }
              note={present ? t("extras.present") : `${extra.path.slice(extra.path.lastIndexOf("/") + 1)}`}
              end={sizeText(extra.size)}
              onClick={present ? undefined : () => toggle(extra.path)}
            />
          ))}
        </Focusable>
      ))}
      {others}
      {choose}
    </Focusable>
  );
}
