import { DialogButton, Field } from "@decky/ui";
import { type ReactElement, type ReactNode, useEffect, useState } from "react";
import * as cli from "./cli";
import type { CliError, Emulator, Envelope, SystemFile } from "./cli";
import { ActionStatus, type Actions, lines, Loading, takesFocus, useActions } from "./common";
import { configBuildIn, coreName, namesOf } from "./emulators";
import { fileJob, installJob, waitsForBuild } from "./fixes";
import type { FilesFix, InstallFix, PrepareFix, ProblemFix } from "./fixes";
import { errorText, t } from "./i18n";
import { ToneIcon } from "./icons";
import type { JobKeys } from "./pageActions";
import { preparing } from "./prepare";
import { prepare, PrepareStatus, usePreparation } from "./PrepareStatus";
import { SystemFileRow } from "./SystemFileRow";
import { type FileRow, neededFiles } from "./systemFiles";
import { useKeptFocus } from "./useKeptFocus";

interface Props {
  fixes: ProblemFix[]; // fixesFor's, of the problems of one platform or one game
  system?: string; // the platform's, or the game's: what its files are listed for
  emulators: Emulator[]; // to name builds and cores, and to know a build's program
  busy: boolean; // no fix can be started: one is being done, or the problems are being read again
  onLoaded: (row: string) => void; // the files of a fix are drawn: filesRow
}

// What a row needs besides its fix.
interface RowContext extends Omit<Props, "fixes" | "system" | "onLoaded"> {
  text: (problem: CliError) => string;
  keepFocusOn: (row: string) => void;
}

// The problems of a platform or a game, each with its fix in place. A fix acts on what the problem names, never on the
// page it is drawn on.
export function Problems({ fixes, system, emulators, busy, onLoaded }: Props) {
  const focus = useKeptFocus();
  const names = namesOf(emulators);
  const text = (p: CliError) => {
    const core = p.params?.core;
    const named = typeof core === "string" ? { ...p, params: { ...p.params, core: coreName(emulators, core) } } : p;
    return errorText(named, names);
  };
  const context: RowContext = { emulators, busy, text, keepFocusOn: focus.keepFocusOn };
  const block = ({ problems, fix }: ProblemFix): ReactElement => {
    switch (fix.kind) {
      case "install":
        return <InstallRow key={`install:${fix.build}`} fix={fix} problems={problems} {...context} />;
      case "files":
        return (
          <FileRows
            key={filesRow(fix)}
            onLoaded={() => onLoaded(filesRow(fix))}
            fix={fix}
            system={system}
            problems={problems}
            awaitsInstall={waitsForBuild(fix, fixes)}
            {...context}
          />
        );
      case "prepare":
        return <PrepareRow key={`prepare:${fix.path}`} fix={fix} problems={problems} {...context} />;
      case "text":
        return (
          <TextRow key={JSON.stringify(problems)} id={JSON.stringify(problems)} label={lines(problems.map(text))} />
        );
    }
  };
  return <div {...focus.props}>{fixes.map(block)}</div>;
}

const filesRow = (fix: FilesFix) => `files:${fix.build}:${fix.core ?? ""}`;

// Whether the rows of all of them are drawn: the files of some are read apart.
export const problemsLoaded = (fixes: readonly ProblemFix[], isLoaded: (row: string) => boolean): boolean =>
  fixes.every(({ fix }) => fix.kind !== "files" || isLoaded(filesRow(fix)));

// The actions of one row: its job is found again from any page by what it does, and its progress and error show there.
function useRowActions(row: string, job: JobKeys, { busy, keepFocusOn }: RowContext): Actions {
  const actions = useActions(job);
  const runJob: Actions["runJob"] = (...args) => {
    keepFocusOn(row);
    return actions.runJob(...args);
  };
  return { ...actions, busy: busy || actions.busy, runJob };
}

function InstallRow({ fix, problems, ...context }: { fix: InstallFix; problems: CliError[] } & RowContext) {
  const { emulators, text } = context;
  const id = `install:${fix.build}`;
  const actions = useRowActions(id, installJob(fix), context);
  const names = namesOf(emulators);
  const install = () =>
    actions.runJob(
      fix.buildMissing
        ? t("import.installing", { emulator: names[fix.build] })
        : t("core.installing", { core: fix.cores.map((c) => coreName(emulators, c)) }),
      (job) => cli.emulatorsInstall(job, fix.build, fix.cores),
    );
  return (
    <div data-row={id}>
      <Field focusable={takesFocus(actions)} icon={<ToneIcon tone="warn" />} label={lines(problems.map(text))}>
        <DialogButton disabled={actions.busy} onClick={install}>
          {t("system.install")}
        </DialogButton>
      </Field>
      <ActionStatus actions={actions} names={names} />
    </div>
  );
}

// Preparing a game installs its emulator too, so the button also waits for an install of it started elsewhere, which
// shows here meanwhile. There is one preparation at a time: another game's is only said.
function PrepareRow({ fix, problems, ...context }: { fix: PrepareFix; problems: CliError[] } & RowContext) {
  const id = `prepare:${fix.path}`;
  const { own, busy: anotherGame } = usePreparation(fix.path);
  const install = useActions(installJob({ build: fix.build, buildMissing: true, cores: [] }));
  const underWay = preparing(own);
  const job = anotherGame ? undefined : install.job;
  const busy = context.busy || install.busy || anotherGame;
  const names = namesOf(context.emulators);
  const start = () => {
    context.keepFocusOn(id);
    void prepare(fix.path, fix.build);
  };
  // Under way, it is no longer a problem to fix.
  if (underWay) {
    return (
      <div data-row={id}>
        <PrepareStatus own={own} names={names} />
      </div>
    );
  }
  return (
    <div data-row={id}>
      <Field
        focusable={takesFocus({ busy, job })}
        icon={<ToneIcon tone="warn" />}
        label={lines(problems.map(context.text))}
        description={anotherGame ? errorText({ code: "prepare_busy", message: "" }) : undefined}
      >
        <DialogButton disabled={busy} onClick={start}>
          {t("game.prepare")}
        </DialogButton>
      </Field>
      {job ? (
        <ActionStatus actions={{ ...install, job, error: undefined }} names={names} />
      ) : (
        <PrepareStatus own={own} names={names} />
      )}
    </div>
  );
}

interface FileRowsProps extends RowContext {
  fix: FilesFix;
  system?: string;
  problems: CliError[];
  awaitsInstall: boolean; // its build's
  onLoaded: () => void;
}

// The problem says which files are needed; the emulator's list, only what each is and what it accepts.
function FileRows({ fix, system, problems, awaitsInstall, onLoaded, ...context }: FileRowsProps) {
  const [list, setList] = useState<Envelope<{ files: SystemFile[] }>>();
  // Again with each answer of doctor, which brings the problem anew: a list that failed gets another chance. The rows
  // stay meanwhile.
  useEffect(() => {
    let current = true;
    cli.emulatorsFilesList(fix.build, fix.core, system).then((r) => {
      if (!current) return;
      setList(r);
      onLoaded();
    });
    return () => void (current = false);
  }, [problems[0]]);
  if (!list) return <Loading />;
  const rows = list.ok ? neededFiles(fix, list.data.files) : [];
  return (
    <>
      {/* A file without a row of its own is still mentioned. */}
      {rows.length < fix.keys.length && (
        <TextRow
          id={filesRow(fix)}
          label={lines(problems.map(context.text))}
          description={list.ok ? undefined : errorText(list.error, namesOf(context.emulators))}
        />
      )}
      {rows.map((row) => (
        <NeededFile key={row.file.key} row={row} build={fix.build} awaitsInstall={awaitsInstall} {...context} />
      ))}
    </>
  );
}

interface NeededFileProps extends RowContext {
  row: FileRow;
  build: string;
  awaitsInstall: boolean;
}

function NeededFile({ row, build, awaitsInstall, ...context }: NeededFileProps) {
  const job = fileJob(build, row.file.key, configBuildIn(context.emulators));
  const id = job.running;
  const actions = useRowActions(id, job, context);
  const names = namesOf(context.emulators);
  return (
    <div data-row={id}>
      <SystemFileRow
        row={row}
        emulator={build}
        adapter={context.emulators.find((e) => e.id === build)?.adapter ?? build}
        actions={actions}
        icon={<ToneIcon tone="warn" />}
        focusable={awaitsInstall || takesFocus(actions)}
        blocked={awaitsInstall ? t("system.install_first", { emulator: names[build] ?? build }) : undefined}
      />
      <ActionStatus actions={actions} names={names} />
    </div>
  );
}

function TextRow({ id, label, description }: { id: string; label: ReactNode; description?: string }) {
  return (
    <div data-row={id}>
      <Field focusable icon={<ToneIcon tone="warn" />} label={label} description={description} />
    </div>
  );
}
