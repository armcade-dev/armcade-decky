import { openFilePicker } from "@decky/api";
import {
  ConfirmModal,
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  Field,
  Focusable,
  Navigation,
  showModal,
  SteamSpinner,
  useParams,
} from "@decky/ui";
import { useEffect, useState } from "react";
import * as cli from "./cli";
import type { CliError, Emulator, SystemChoice, SystemFile } from "./cli";
import { ActionStatus, lines, SubPage, useActions } from "./common";
import { EmulatorSettings } from "./EmulatorSettings";
import { namesOf, Program, programs } from "./emulators";
import { errorText, fileHelp, nameOf, t } from "./i18n";
import { emulatorRoute, platformRoute } from "./navigation";
import { openBios } from "./steam";
import { emulatorUpdates, forgetUpdates, Update } from "./updates";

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
  const actions = useActions(refresh);

  if (list === undefined) return <SteamSpinner />;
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
        {installed.map((p) => {
          const builds = p.builds.filter((b) => b.installed);
          const pending = updates.filter((u) => builds.some((b) => b.id === u.emulator));
          const problems = [...new Map(builds.flatMap((b) => b.problems).map((x) => [x.code, x])).values()];
          return (
            <Field
              key={p.adapter}
              focusable
              label={p.name}
              description={lines([
                `${systemNames(p)} · ${builds.map((b) => `${b.name} ${b.current?.version ?? ""}`.trim()).join(", ")}`,
                ...pending.map((u) => t("emulators.update_available", { emulator: u.name, latest: u.latest })),
                ...problems.map((x) => errorText(x, names)),
              ])}
              onActivate={() => open(p)}
            />
          );
        })}
      </DialogControlsSection>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("emulators.available")}</DialogControlsSectionHeader>
        {available.length === 0 && <Field focusable description={t("emulators.all_installed")} />}
        {available.map((p) => (
          <Field key={p.adapter} label={p.name} description={systemNames(p)}>
            <Focusable style={{ display: "flex", gap: "8px" }}>
              <DialogButton
                disabled={actions.busy}
                onClick={() =>
                  actions.runJob(t("import.installing", { emulator: p.builds[0].name }), (j) =>
                    cli.emulatorsInstall(j, p.builds[0].id),
                  )
                }
              >
                {t("system.install")}
              </DialogButton>
              <DialogButton onClick={() => open(p)}>{t("emulators.details")}</DialogButton>
            </Focusable>
          </Field>
        ))}
        <ActionStatus actions={actions} names={names} />
      </DialogControlsSection>
    </>
  );
}

interface State {
  emulators: Emulator[];
  systems: SystemChoice[];
  files: SystemFile[];
}

async function load(adapter: string): Promise<State | CliError> {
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

// One emulator: its builds (install, update, remove), the platforms it runs, its system files and its settings,
// which every build of it shares.
export function EmulatorPage() {
  const adapter = useParams<{ adapter: string }>().adapter;
  const [state, setState] = useState<State | CliError | undefined>();
  const [updates, setUpdates] = useState<Update[]>([]);
  const refresh = async () => setState(await load(adapter));
  useEffect(() => {
    refresh();
    emulatorUpdates().then(setUpdates);
  }, [adapter]);
  const actions = useActions(refresh);

  if (state === undefined) return <SubPage title="Armcade">{<SteamSpinner />}</SubPage>;
  if ("code" in state) return <SubPage title="Armcade">{<Field focusable description={errorText(state)} />}</SubPage>;

  const names = namesOf(state.emulators);
  const program = programs(state.emulators).find((p) => p.adapter === adapter)!;
  const installed = program.builds.filter((b) => b.installed);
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
  const addFile = async (file: SystemFile, folder: boolean) => {
    let path: string;
    try {
      path = (await openFilePicker(folder ? 1 : 0, "/run/media", !folder, true)).realpath;
    } catch {
      return; // closed without a choice
    }
    await actions.act(() => cli.emulatorsFilesAdd(program.builds[0].id, file.key, path));
  };
  // The PS2's own menu opens with the emulator PS2 games run with, once it can boot its BIOS.
  const ps2 = state.systems.find((s) => s.system === "ps2");
  const bootsBios = installed.some((b) => b.id === ps2?.emulator) && state.files.every((f) => !f.required || f.path);

  return (
    <SubPage title={program.name}>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("emulators.builds")}</DialogControlsSectionHeader>
        {program.builds.map((e) => {
          const update = updates.find((u) => u.emulator === e.id);
          const status = e.current ? t("system.version", { version: e.current.version }) : t("system.not_installed");
          return (
            <Field
              key={e.id}
              label={e.name}
              description={lines([
                status,
                ...(update ? [t("emulators.update_available", { emulator: e.name, latest: update.latest })] : []),
                ...e.problems.filter((p) => !SHOWN.has(p.code)).map((p) => errorText(p, names)),
              ])}
            >
              <Focusable style={{ display: "flex", gap: "8px" }}>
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
                {e.installed && (
                  <DialogButton
                    disabled={busy}
                    onClick={() =>
                      actions.runJob(t("system.updating", { emulator: e.name }), (j) => {
                        forgetUpdates();
                        return cli.emulatorsUpdate(j, e.id);
                      })
                    }
                  >
                    {t("system.update")}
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
        <ActionStatus actions={actions} names={names} />
      </DialogControlsSection>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("nav.platforms")}</DialogControlsSectionHeader>
        {program.systems.map((system) => {
          const runs = state.systems.find((s) => s.system === system)?.emulator;
          return (
            <Field
              key={system}
              focusable
              label={nameOf("system", system)}
              description={runs ? t("platform.runs_with", { emulator: names[runs] ?? runs }) : t("system.no_emulator")}
              onActivate={() => Navigation.Navigate(platformRoute(system))}
            />
          );
        })}
      </DialogControlsSection>
      {installed.length > 0 && state.files.length > 0 && (
        <DialogControlsSection>
          <DialogControlsSectionHeader>{t("system.files")}</DialogControlsSectionHeader>
          {state.files.map((file) => {
            const accepts = file.accepts ?? ["file"];
            const name = nameOf("file", file.key);
            return (
              <Field
                key={file.key}
                label={file.required ? name : t("system.optional", { name })}
                description={lines([
                  file.path ? t("system.file_present") : t("system.file_missing"),
                  fileHelp(file.key, file.help),
                ])}
              >
                <Focusable style={{ display: "flex", gap: "8px" }}>
                  {accepts.includes("file") && (
                    <DialogButton disabled={busy} onClick={() => addFile(file, false)}>
                      {t(accepts.length > 1 ? "system.add_file" : file.path ? "system.replace" : "system.add")}
                    </DialogButton>
                  )}
                  {accepts.includes("dir") && (
                    <DialogButton disabled={busy} onClick={() => addFile(file, true)}>
                      {t(accepts.length > 1 ? "system.add_folder" : file.path ? "system.replace" : "system.add")}
                    </DialogButton>
                  )}
                </Focusable>
              </Field>
            );
          })}
        </DialogControlsSection>
      )}
      {installed.length > 0 && <EmulatorSettings emulator={installed[0]} emulators={state.emulators} />}
      {bootsBios && <ConsoleMenu system="ps2" />}
    </SubPage>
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
