import {
  ConfirmModal,
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  Field,
  Navigation,
  ProgressBarWithInfo,
  showModal,
} from "@decky/ui";
import { useEffect, useState } from "react";
import * as cli from "./cli";
import type { CliError } from "./cli";
import { errorText, t } from "./i18n";
import { forgetLibrary, removeGames } from "./library";
import { gameRoute } from "./navigation";
import { armcadeShortcuts, Shortcut } from "./steam";

interface Result {
  checked: number;
  unplugged: { disk: string; count: number }[]; // never offered for removal: the card is out, not the games
  gone: Shortcut[];
  renames: { shortcut: Shortcut; title: string }[];
  problems: { shortcut: Shortcut; system?: string; problems: CliError[] }[];
}

type State = { kind: "idle" } | { kind: "running"; done: number; total: number } | { kind: "result"; result: Result };

// Goes through Armcade's shortcuts and asks the CLI about each game. Changes nothing: the user acts on the result.
async function review(onProgress: (done: number, total: number) => void): Promise<Result> {
  const shortcuts = await armcadeShortcuts(await cli.cliPath());
  const absent = await cli.absentMounts(shortcuts.map((s) => s.path));
  const disks = new Map<string, number>();
  for (const disk of Object.values(absent)) disks.set(disk, (disks.get(disk) ?? 0) + 1);
  const result: Result = {
    checked: shortcuts.length,
    unplugged: [...disks].map(([disk, count]) => ({ disk: disk.slice(disk.lastIndexOf("/") + 1), count })),
    gone: [],
    renames: [],
    problems: [],
  };
  const present = shortcuts.filter((s) => !(s.path in absent));
  for (const [i, shortcut] of present.entries()) {
    onProgress(i, present.length);
    // One process per game until the CLI takes several paths (roadmap 6).
    const game = await cli.gamesShow(shortcut.path);
    if (!game.ok) {
      if (game.error.code === "game_missing") result.gone.push(shortcut);
      else result.problems.push({ shortcut, problems: [game.error] });
      continue;
    }
    if (game.data.title && game.data.title !== shortcut.name) result.renames.push({ shortcut, title: game.data.title });
    if (game.data.problems.length > 0) {
      result.problems.push({ shortcut, system: game.data.system, problems: game.data.problems });
    }
  }
  return result;
}

function confirm(title: string, text: string, ok: string, onOK: () => void) {
  showModal(
    <ConfirmModal strTitle={title} strDescription={text} strOKButtonText={ok} bDestructiveWarning onOK={onOK} />,
  );
}

export function ReviewSection() {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [emulators, setEmulators] = useState<Record<string, string>>({});

  const start = async () => {
    setState({ kind: "running", done: 0, total: 0 });
    const known = await cli.emulatorsList();
    if (known.ok) setEmulators(Object.fromEntries(known.data.emulators.map((e) => [e.id, e.name])));
    const result = await review((done, total) => setState({ kind: "running", done, total }));
    setState({ kind: "result", result });
  };
  // Opening the page is asking for the review: it changes nothing by itself.
  useEffect(() => {
    start();
  }, []);

  // Applies an action and drops what it settled from the result.
  const settle = (change: (r: Result) => Result) => {
    if (state.kind === "result") setState({ kind: "result", result: change(state.result) });
  };
  const remove = (gone: Shortcut[]) => {
    removeGames(gone.map((s) => s.appid));
    const removed = new Set(gone.map((s) => s.appid));
    settle((r) => ({ ...r, gone: r.gone.filter((s) => !removed.has(s.appid)) }));
  };
  const rename = (shortcut: Shortcut, title: string) => {
    SteamClient.Apps.SetShortcutName(shortcut.appid, title);
    forgetLibrary();
    settle((r) => ({ ...r, renames: r.renames.filter((x) => x.shortcut.appid !== shortcut.appid) }));
  };

  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("review.title")}</DialogControlsSectionHeader>
      {state.kind === "running" ? (
        <ProgressBarWithInfo
          focusable
          indeterminate={state.total === 0}
          nProgress={state.total ? (100 * state.done) / state.total : 0}
          sOperationText={t("review.running", { done: state.done, total: state.total })}
        />
      ) : (
        <Field description={t("review.help")}>
          <DialogButton onClick={start}>{t(state.kind === "result" ? "review.again" : "review.start")}</DialogButton>
        </Field>
      )}
      {state.kind === "result" && (
        <Results result={state.result} emulators={emulators} remove={remove} rename={rename} />
      )}
    </DialogControlsSection>
  );
}

interface ResultsProps {
  result: Result;
  emulators: Record<string, string>;
  remove: (gone: Shortcut[]) => void;
  rename: (shortcut: Shortcut, title: string) => void;
}

function Results({ result, emulators, remove, rename }: ResultsProps) {
  const { gone, renames, problems, unplugged } = result;
  const clean = gone.length + renames.length + problems.length + unplugged.length === 0;
  return (
    <>
      <Field focusable label={t(clean ? "review.clean" : "review.checked", { count: result.checked })} />
      {unplugged.map(({ disk, count }) => (
        <Field key={disk} focusable label={t("review.unplugged", { disk, count })} description={t("review.kept")} />
      ))}
      {gone.length > 0 && (
        <Field label={t("review.gone", { count: gone.length })} description={t("review.gone_help")}>
          <DialogButton
            onClick={() =>
              confirm(
                t("review.remove_all_title", { count: gone.length }),
                t("review.remove_text"),
                t("review.remove"),
                () => remove(gone),
              )
            }
          >
            {t("review.remove_all")}
          </DialogButton>
        </Field>
      )}
      {gone.map((s) => (
        <Field key={s.appid} label={s.name} description={s.path}>
          <DialogButton
            onClick={() =>
              confirm(t("review.remove_title", { name: s.name }), t("review.remove_text"), t("review.remove"), () =>
                remove([s]),
              )
            }
          >
            {t("review.remove")}
          </DialogButton>
        </Field>
      ))}
      {renames.map(({ shortcut, title }) => (
        <Field key={shortcut.appid} label={shortcut.name} description={t("review.better_title", { title })}>
          <DialogButton onClick={() => rename(shortcut, title)}>{t("review.rename")}</DialogButton>
        </Field>
      ))}
      {problems.map(({ shortcut, problems }) => (
        <Field
          key={shortcut.appid}
          focusable
          label={shortcut.name}
          description={problems.map((p) => (
            <div key={p.code}>{errorText(p, emulators)}</div>
          ))}
          onActivate={() => Navigation.Navigate(gameRoute(shortcut.appid))}
        />
      ))}
    </>
  );
}
