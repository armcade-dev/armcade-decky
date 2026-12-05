import {
  ConfirmModal,
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  Field,
  Focusable,
  Navigation,
  showModal,
} from "@decky/ui";
import { Fragment, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { FaChevronDown, FaChevronUp } from "react-icons/fa";
import * as cli from "./cli";
import type { CliError, Emulator, SystemChoice, SystemFile } from "./cli";
import { ActionStatus, lines, Loading, SubPage, tappable, useActions } from "./common";
import type { Actions } from "./common";
import { EmulatorSettings } from "./EmulatorSettings";
import { iconOf, namesOf, Program, programs } from "./emulators";
import { EmulatorIcon, PlatformIcon, State } from "./icons";
import { errorText, fileHelp, nameOf, t, tn } from "./i18n";
import { emulatorRoute, platformRoute } from "./navigation";
import { pickPath } from "./Picker";
import { openBios } from "./steam";
import { emulatorUpdates, forgetUpdates, Update, updatesFailed } from "./updates";

const systemNames = (p: Program) => p.systems.map((s) => nameOf("system", s)).join(", ");

// Every emulator built for the device: the installed ones, and the ones to install. Importing games installs what
// they need, so this page is for adding one by hand, updating and configuring.
export function EmulatorsPage() {
  const [list, setList] = useState<Emulator[] | CliError | undefined>();
  const [updates, setUpdates] = useState<Update[]>([]);
  const refresh = async () => {
    const result = await cli.emulatorsList();
    setList(result.ok ? result.data.emulators : result.error);
  };
  useEffect(() => {
    refresh();
    emulatorUpdates().then(setUpdates);
  }, []);
  const actions = useActions("emulators", refresh);

  if (list === undefined) return <Loading />;
  if ("code" in list) return <Field focusable description={errorText(list)} />;

  const names = namesOf(list);
  const all = programs(list);
  const installed = all.filter((p) => p.builds.some((b) => b.installed));
  const available = all.filter((p) => !p.builds.some((b) => b.installed));
  const open = (p: Program) => Navigation.Navigate(emulatorRoute(p.adapter));
  return (
    <>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("emulators.installed")}</DialogControlsSectionHeader>
        {installed.length === 0 && <Field focusable description={t("emulators.none_installed")} />}
        {installed.length > 0 && <CheckUpdates onChecked={setUpdates} />}
        {installed.map((p) => {
          const builds = p.builds.filter((b) => b.installed);
          const pending = updates.filter((u) => builds.some((b) => b.id === u.emulator));
          const problems = [...new Map(builds.flatMap((b) => b.problems).map((x) => [x.code, x])).values()];
          return (
            <Field
              key={p.adapter}
              focusable
              icon={<EmulatorIcon name={p.name} icon={iconOf(p.builds)} />}
              label={p.name}
              description={lines([
                `${systemNames(p)} · ${builds.map((b) => `${b.name} ${b.current?.version ?? ""}`.trim()).join(", ")}`,
                ...pending.map((u) => t("emulators.update_available", { emulator: u.name, latest: u.latest })),
                ...problems.map((x) => errorText(x, names)),
              ])}
              {...tappable}
              onActivate={() => open(p)}
            >
              {problems.length > 0 ? (
                <State tone="warn">{tn("state.problems", problems.length)}</State>
              ) : pending.length > 0 ? (
                <State tone="update">{t("emulators.update")}</State>
              ) : (
                <State tone="ok">{t("state.ready")}</State>
              )}
            </Field>
          );
        })}
      </DialogControlsSection>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("emulators.available")}</DialogControlsSectionHeader>
        {available.length === 0 && <Field focusable description={t("emulators.all_installed")} />}
        {available.map((p) => (
          <Fragment key={p.adapter}>
            <Field icon={<EmulatorIcon name={p.name} />} label={p.name} description={systemNames(p)}>
              <Focusable style={{ display: "flex", gap: "8px" }}>
                <DialogButton
                  disabled={actions.busy}
                  onClick={() =>
                    actions.runJob(
                      t("import.installing", { emulator: p.builds[0].name }),
                      (j) => cli.emulatorsInstall(j, p.builds[0].id),
                      p.adapter,
                    )
                  }
                >
                  {t("system.install")}
                </DialogButton>
                <DialogButton onClick={() => open(p)}>{t("emulators.details")}</DialogButton>
              </Focusable>
            </Field>
            {actions.at === p.adapter && <ActionStatus actions={actions} names={names} />}
          </Fragment>
        ))}
        {/* The job or the error of no row listed here. */}
        {!available.some((p) => p.adapter === actions.at) && <ActionStatus actions={actions} names={names} />}
      </DialogControlsSection>
    </>
  );
}

// Updates are looked for once per session; this asks again, and says so when there are none.
function CheckUpdates({ onChecked }: { onChecked: (updates: Update[]) => void }) {
  const [result, setResult] = useState<"checking" | "none" | "failed" | undefined>();
  const check = async () => {
    setResult("checking");
    forgetUpdates();
    const updates = await emulatorUpdates();
    onChecked(updates);
    setResult(updatesFailed() ? "failed" : updates.length === 0 ? "none" : undefined);
  };
  const description = result === "none" ? t("updates.none") : result === "failed" ? t("updates.failed") : undefined;
  return (
    <Field label={t("updates.title")} description={description}>
      <DialogButton disabled={result === "checking"} onClick={check}>
        {t(result === "checking" ? "updates.checking" : "updates.check")}
      </DialogButton>
    </Field>
  );
}

interface PageState {
  emulators: Emulator[];
  systems: SystemChoice[];
  files: SystemFile[];
}

async function load(adapter: string): Promise<PageState | CliError> {
  const list = await cli.emulatorsList();
  if (!list.ok) return list.error;
  const systems = await cli.systemsList();
  if (!systems.ok) return systems.error;
  // Any build answers for the program: they share where system files go.
  const build = list.data.emulators.find((e) => e.adapter === adapter);
  if (!build) return { code: "not_found", params: { id: adapter }, message: `no emulator ${adapter}` };
  const files = await cli.emulatorsFilesList(build.id);
  if (!files.ok) return files.error;
  return { emulators: list.data.emulators, systems: systems.data.systems, files: files.data.files };
}

// Problems the page already shows as its own controls: the Install button and the system files.
const SHOWN = new Set(["emulator_missing", "system_files_missing"]);

// One emulator: its builds (install, update, remove; the ones not installed folded away), the platforms it runs, its system files and its settings,
// which every build of it shares.
export function EmulatorPage({ adapter }: { adapter: string }) {
  const [state, setState] = useState<PageState | CliError | undefined>();
  const [updates, setUpdates] = useState<Update[]>([]);
  // Updates too: taking one makes the list stale.
  const refresh = async () => {
    setState(await load(adapter));
    setUpdates(await emulatorUpdates());
  };
  useEffect(() => {
    refresh();
  }, [adapter]);
  const actions = useActions(`emulator:${adapter}`, refresh);
  const [more, setMore] = useState(false); // the builds that are not installed, unfolded

  if (state === undefined) return <SubPage title="Armcade">{<Loading />}</SubPage>;
  if ("code" in state) return <SubPage title="Armcade">{<Field focusable description={errorText(state)} />}</SubPage>;

  const names = namesOf(state.emulators);
  const program = programs(state.emulators).find((p) => p.adapter === adapter)!;
  const installed = program.builds.filter((b) => b.installed);
  // The builds in sight: the installed ones, or the main one to install. The rest (nightly, other compilers) are
  // for the few who look for them, and stay folded.
  const main = program.builds.find((b) => b.id === adapter) ?? program.builds[0];
  const inSight = installed.length > 0 ? installed : [main];
  const folded = program.builds.filter((b) => !inSight.includes(b));
  const { busy } = actions;

  const remove = (e: Emulator) =>
    showModal(
      <ConfirmModal
        strTitle={t("system.remove_title", { emulator: e.name })}
        strDescription={t("system.remove_text")}
        strOKButtonText={t("system.remove")}
        bDestructiveWarning
        onOK={() => actions.act(() => cli.emulatorsRemove(e.id))}
      />,
    );
  // The PS2's own menu opens with the emulator PS2 games run with, once it can boot its BIOS.
  const ps2 = state.systems.find((s) => s.system === "ps2");
  const bootsBios = installed.some((b) => b.id === ps2?.emulator) && state.files.every((f) => !f.required || f.path);

  return (
    <SubPage title={program.name}>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("emulators.builds")}</DialogControlsSectionHeader>
        {installed.length > 0 && <CheckUpdates onChecked={setUpdates} />}
        {[...inSight, ...(more ? folded : [])].map((e) => {
          const update = updates.find((u) => u.emulator === e.id);
          const status = e.current ? t("system.version", { version: e.current.version }) : t("system.not_installed");
          const problems = e.problems.filter((p) => !SHOWN.has(p.code));
          return (
            <Field
              key={e.id}
              icon={<EmulatorIcon name={program.name} icon={e.current?.icon ?? iconOf(program.builds)} />}
              label={e.name}
              description={lines([status, ...problems.map((p) => errorText(p, names))])}
            >
              <Focusable style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                {e.installed && !update && <State tone={e.problems.length ? "warn" : "ok"} />}
                {!e.installed && (
                  <DialogButton
                    disabled={busy}
                    onClick={() =>
                      actions.runJob(t("import.installing", { emulator: e.name }), (j) => cli.emulatorsInstall(j, e.id))
                    }
                  >
                    {t("system.install")}
                  </DialogButton>
                )}
                {e.installed && update && (
                  <DialogButton
                    disabled={busy}
                    onClick={() =>
                      actions.runJob(t("system.updating", { emulator: e.name }), (j) => {
                        forgetUpdates();
                        return cli.emulatorsUpdate(j, e.id);
                      })
                    }
                  >
                    <State tone="update">{t("emulators.update_to", { latest: update.latest })}</State>
                  </DialogButton>
                )}
                {e.installed && (
                  <DialogButton disabled={busy} onClick={() => remove(e)}>
                    {t("system.remove")}
                  </DialogButton>
                )}
              </Focusable>
            </Field>
          );
        })}
        {folded.length > 0 && (
          <Field
            focusable
            label={tn("emulators.more_builds", folded.length)}
            {...tappable}
            onActivate={() => setMore(!more)}
          >
            {more ? <FaChevronUp /> : <FaChevronDown />}
          </Field>
        )}
        <ActionStatus actions={actions} names={names} />
      </DialogControlsSection>
      {installed.length > 0 && state.files.length > 0 && (
        <DialogControlsSection>
          <DialogControlsSectionHeader>{t("system.files")}</DialogControlsSectionHeader>
          {state.files.map((file) => (
            <SystemFileRow key={file.key} file={file} emulator={program.builds[0].id} actions={actions} />
          ))}
        </DialogControlsSection>
      )}
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("nav.platforms")}</DialogControlsSectionHeader>
        {program.systems.map((system) => {
          const runs = state.systems.find((s) => s.system === system)?.emulator;
          return (
            <Field
              key={system}
              focusable
              icon={<PlatformIcon system={system} />}
              label={nameOf("system", system)}
              description={runs ? t("platform.runs_with", { emulator: names[runs] ?? runs }) : t("system.no_emulator")}
              {...tappable}
              onActivate={() => Navigation.Navigate(platformRoute(system))}
            />
          );
        })}
      </DialogControlsSection>
      {installed.length > 0 && <EmulatorSettings emulator={installed[0]} emulators={state.emulators} />}
      {bootsBios && <ConsoleMenu system="ps2" />}
    </SubPage>
  );
}

// One system file of an emulator: whether it has it, and the buttons that add it from a file or a folder. `icon`
// marks it where it is shown as something to fix.
export function SystemFileRow(props: { file: SystemFile; emulator: string; actions: Actions; icon?: ReactNode }) {
  const { file, emulator, actions, icon } = props;
  const accepts = file.accepts ?? ["file"];
  const name = nameOf("file", file.key);
  const add = async (folder: boolean) => {
    let path: string;
    try {
      path = await pickPath(folder ? "folder" : "file");
    } catch {
      return; // closed without a choice
    }
    await actions.runJob(t("system.adding_file", { name }), (job) =>
      cli.emulatorsFilesAdd(job, emulator, file.key, path),
    );
  };
  return (
    <Field
      icon={icon}
      label={file.required ? name : t("system.optional", { name })}
      description={lines([
        file.path ? t("system.file_present") : t("system.file_missing"),
        fileHelp(file.key, file.help),
      ])}
    >
      <Focusable style={{ display: "flex", gap: "8px" }}>
        {accepts.includes("file") && (
          <DialogButton disabled={actions.busy} onClick={() => add(false)}>
            {t(accepts.length > 1 ? "system.add_file" : file.path ? "system.replace" : "system.add")}
          </DialogButton>
        )}
        {accepts.includes("dir") && (
          <DialogButton disabled={actions.busy} onClick={() => add(true)}>
            {t(accepts.length > 1 ? "system.add_folder" : file.path ? "system.replace" : "system.add")}
          </DialogButton>
        )}
      </Focusable>
    </Field>
  );
}

// A PS2's language lives in its BIOS and is set in the console's own menu (ux.md, "PS2 language").
function ConsoleMenu({ system }: { system: string }) {
  const [opening, setOpening] = useState(false);
  const open = async () => {
    setOpening(true);
    try {
      await openBios(await cli.cliPath(), system, t("bios.shortcut", { system: nameOf("system", system) }));
    } catch (e) {
      console.error("Armcade: opening the BIOS of", system, e);
    } finally {
      setOpening(false);
    }
  };
  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("bios.title")}</DialogControlsSectionHeader>
      <Field label={t("bios.language")} description={t("bios.help")}>
        <DialogButton disabled={opening} onClick={open}>
          {t("bios.open")}
        </DialogButton>
      </Field>
    </DialogControlsSection>
  );
}
