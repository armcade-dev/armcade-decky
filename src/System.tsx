import { openFilePicker } from "@decky/api";
import {
  ConfirmModal,
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  DropdownItem,
  Field,
  Focusable,
  ProgressBarWithInfo,
  showModal,
  SteamSpinner,
} from "@decky/ui";
import { useEffect, useState } from "react";
import * as cli from "./cli";
import type { CliError, Emulator, SystemChoice, SystemFile } from "./cli";
import { errorText, fileHelp, nameOf, t } from "./i18n";
import { EmulatorSettings } from "./EmulatorSettings";
import { withProgress } from "./jobs";
import { openBios } from "./steam";
import { forgetUpdates } from "./updates";

interface State {
  choice: SystemChoice;
  emulators: Emulator[]; // every emulator, for names in errors
  files: SystemFile[];
}

async function load(system: string): Promise<State | CliError> {
  const systems = await cli.systemsList();
  if (!systems.ok) return systems.error;
  const list = await cli.emulatorsList();
  if (!list.ok) return list.error;
  const choice = systems.data.systems.find((s) => s.system === system) ?? { system, choice: "default" as const };
  let files: SystemFile[] = [];
  if (choice.emulator) {
    const result = await cli.emulatorsFilesList(choice.emulator);
    if (!result.ok) return result.error;
    files = result.data.files;
  }
  return { choice, emulators: list.data.emulators, files };
}

// Problems the page already shows as its own controls: the Install button and the system files.
const SHOWN = new Set(["emulator_missing", "system_files_missing"]);

export function SystemPage({ system }: { system: string }) {
  const [state, setState] = useState<State | CliError | undefined>();
  const [job, setJob] = useState<{ text: string; progress: number } | undefined>();
  const [error, setError] = useState<CliError | undefined>();

  const refresh = async () => setState(await load(system));
  useEffect(() => {
    refresh();
  }, [system]);

  if (state === undefined) return <SteamSpinner />;
  if ("code" in state) return <Field focusable description={errorText(state)} />;

  const names = Object.fromEntries(state.emulators.map((e) => [e.id, e.name]));
  const choices = state.emulators.filter((e) => e.systems.includes(system));
  const emulator = state.emulators.find((e) => e.id === state.choice.emulator);

  // Runs a CLI call, shows its error if any, then reloads the page.
  const act = async (call: () => Promise<cli.Envelope<unknown>>) => {
    setError(undefined);
    const result = await call();
    if (!result.ok) setError(result.error);
    await refresh();
  };
  const runJob = (text: string, call: (job: string) => Promise<cli.Envelope<unknown>>) =>
    act(async () => {
      setJob({ text, progress: 0 });
      try {
        return await withProgress(call, (progress) => setJob({ text, progress }));
      } finally {
        setJob(undefined);
      }
    });

  const remove = (e: Emulator) =>
    showModal(
      <ConfirmModal
        strTitle={t("system.remove_title", { emulator: e.name })}
        strDescription={t("system.remove_text")}
        strOKButtonText={t("system.remove")}
        bDestructiveWarning
        onOK={() => act(() => cli.emulatorsRemove(e.id))}
      />,
    );

  const addFile = async (e: Emulator, file: SystemFile, folder: boolean) => {
    let path: string;
    try {
      path = (await openFilePicker(folder ? 1 : 0, "/run/media", !folder, true)).realpath;
    } catch {
      return; // closed without a choice
    }
    await act(() => cli.emulatorsFilesAdd(e.id, file.key, path));
  };

  const busy = job !== undefined;
  const options = [
    { data: null, label: t("system.default") },
    ...choices.map((e) => ({ data: e.id, label: e.installed ? e.name : `${e.name} · ${t("system.not_installed")}` })),
  ];

  return (
    <>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("system.emulator")}</DialogControlsSectionHeader>
        {choices.length === 0 ? (
          <Field
            focusable
            description={errorText({ code: "emulator_unsupported", params: { system }, message: "" }, names)}
          />
        ) : (
          <DropdownItem
            label={t("system.emulator")}
            rgOptions={options}
            selectedOption={state.choice.choice === "default" ? null : state.choice.emulator}
            disabled={busy}
            onChange={(o) => act(() => cli.systemsUse(system, o.data))}
          />
        )}
        {emulator && (
          <Field
            label={emulator.name}
            description={
              emulator.current ? t("system.version", { version: emulator.current.version }) : t("system.not_installed")
            }
          >
            <Focusable style={{ display: "flex", gap: "8px" }}>
              {!emulator.installed && (
                <DialogButton
                  disabled={busy}
                  onClick={() =>
                    runJob(t("import.installing", { emulator: emulator.name }), (j) =>
                      cli.emulatorsInstall(j, emulator.id),
                    )
                  }
                >
                  {t("system.install")}
                </DialogButton>
              )}
              {emulator.installed && (
                <DialogButton
                  disabled={busy}
                  onClick={() =>
                    runJob(t("system.updating", { emulator: emulator.name }), (j) => {
                      forgetUpdates();
                      return cli.emulatorsUpdate(j, emulator.id);
                    })
                  }
                >
                  {t("system.update")}
                </DialogButton>
              )}
              {emulator.installed && (
                <DialogButton disabled={busy} onClick={() => remove(emulator)}>
                  {t("system.remove")}
                </DialogButton>
              )}
            </Focusable>
          </Field>
        )}
        {job && (
          <ProgressBarWithInfo
            focusable
            nProgress={100 * job.progress}
            indeterminate={job.progress === 0}
            sOperationText={job.text}
          />
        )}
        {error && <Field focusable description={errorText(error, names)} />}
        {emulator?.problems
          .filter((p) => !SHOWN.has(p.code))
          .map((p) => <Field key={p.code} focusable description={errorText(p, names)} />)}
      </DialogControlsSection>
      {emulator && state.files.length > 0 && (
        <DialogControlsSection>
          <DialogControlsSectionHeader>{t("system.files")}</DialogControlsSectionHeader>
          {state.files.map((file) => {
            const accepts = file.accepts ?? ["file"];
            return (
              <Field
                key={file.key}
                label={
                  file.required ? nameOf("file", file.key) : t("system.optional", { name: nameOf("file", file.key) })
                }
                description={
                  <>
                    <div>{file.path ? t("system.file_present") : t("system.file_missing")}</div>
                    <div>{fileHelp(file.key, file.help)}</div>
                  </>
                }
              >
                <Focusable style={{ display: "flex", gap: "8px" }}>
                  {accepts.includes("file") && (
                    <DialogButton disabled={busy} onClick={() => addFile(emulator, file, false)}>
                      {t(accepts.length > 1 ? "system.add_file" : file.path ? "system.replace" : "system.add")}
                    </DialogButton>
                  )}
                  {accepts.includes("dir") && (
                    <DialogButton disabled={busy} onClick={() => addFile(emulator, file, true)}>
                      {t(accepts.length > 1 ? "system.add_folder" : file.path ? "system.replace" : "system.add")}
                    </DialogButton>
                  )}
                </Focusable>
              </Field>
            );
          })}
        </DialogControlsSection>
      )}
      {emulator?.installed && <EmulatorSettings emulator={emulator} system={system} emulators={state.emulators} />}
      {system === "ps2" && emulator?.installed && state.files.every((f) => !f.required || f.path) && (
        <ConsoleMenu system={system} />
      )}
    </>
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
