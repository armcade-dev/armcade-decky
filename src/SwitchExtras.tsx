import { toaster } from "@decky/api";
import { DialogButton, Field, Focusable, Navigation, ProgressBarWithInfo } from "@decky/ui";
import { ReactNode, useEffect, useState } from "react";
import * as cli from "./cli";
import { lines, Loading, SubPage } from "./common";
import { copyExtras, type Copying, ExtrasReview, findPlace, listExtras, type Place } from "./ExtrasReview";
import { type GameExtras, matchExtras, type Offer, readsExtras, ticked } from "./extras";
import { errorText, nameOf, t, tn } from "./i18n";
import { useLibrary } from "./library";
import { pickPath } from "./Picker";
import { createStore, type Store } from "./store";
import { useStore } from "./useStore";

type Step =
  | { kind: "start" }
  | { kind: "scanning"; dir: string }
  | { kind: "review"; dir: string; games: GameExtras[]; others: number; picked: Set<string> }
  | ({ kind: "copying" } & Copying)
  | { kind: "done"; copied: number; failed: string[] }
  | { kind: "error"; text: string };

// Outlive the page: a copy goes on when it is left, and the page finds it again. One per platform, as each has a
// folder of its own: what was found for one must never be copied to another's.
const steps = new Map<string, Store<Step>>();
function stepOf(system: string): Store<Step> {
  let store = steps.get(system);
  if (!store) steps.set(system, (store = createStore<Step>({ kind: "start" })));
  return store;
}

export function SwitchExtrasPage({ system }: { system: string }) {
  const extrasStep = stepOf(system);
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
    const [found, there] = [await listExtras(dir), await listExtras(place.dest.dir)];
    if (!found.ok) return extrasStep.set({ kind: "error", text: errorText(found.error) });
    // Only the games that emulator runs read what is copied to its folder.
    const emulators = library && !("code" in library) ? library.emulators : [];
    const reading = games.filter((g) => readsExtras(g, place.emulator, emulators));
    const matched = matchExtras(found.data.items ?? [], reading, there.ok ? (there.data.items ?? []) : []);
    extrasStep.set({ kind: "review", dir, ...matched, picked: ticked(matched.games) });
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
    const { copied, failed } = await copyExtras(offers, place, (at) => extrasStep.set({ kind: "copying", ...at }));
    if (copied > 0) toaster.toast({ title: "Armcade", body: tn("extras.copied", copied) });
    extrasStep.set({ kind: "done", copied, failed });
  };

  const title = t("extras.title", { system: nameOf("system", system) });
  if (place === undefined) return <SubPage title={title}>{<Loading />}</SubPage>;
  if (typeof place === "string") return <SubPage title={title}>{<Field focusable description={place} />}</SubPage>;

  const where = place.setting ? place.dest.dir : t("extras.folder_new", { dir: place.dest.dir });
  return <SubPage title={title}>{body(step, place, where, { choose, copy, set: extrasStep.set })}</SubPage>;
}

interface Actions {
  choose: () => void;
  copy: (offers: Offer[]) => void;
  set: (step: Step) => void;
}

function body(step: Step, place: Place, where: string, on: Actions) {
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
            sOperationText={t("extras.copying", { done: step.done + 1, total: step.total, title: step.extra.title })}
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
      return <Review step={step} place={place} choose={choose} copy={on.copy} set={on.set} />;
  }
}

function Review(props: {
  step: Extract<Step, { kind: "review" }>;
  place: Place;
  choose: ReactNode;
  copy: (offers: Offer[]) => void;
  set: (step: Step) => void;
}) {
  const { step, place, choose, copy, set } = props;
  const others = step.others > 0 && <Field focusable description={tn("extras.others", step.others)} />;
  if (step.games.length === 0) {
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
    <ExtrasReview
      games={step.games}
      picked={step.picked}
      onPick={(picked) => set({ ...step, picked })}
      place={place}
      copy={copy}
    >
      {others}
      {choose}
    </ExtrasReview>
  );
}
