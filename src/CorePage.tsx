import { DialogButton, DialogControlsSection, DialogControlsSectionHeader, DropdownItem, Field } from "@decky/ui";
import { useEffect, useState } from "react";
import * as cli from "./cli";
import type { CoreStatus, Emulator, SystemChoice, SystemFile } from "./cli";
import { ActionStatus, useActions } from "./common";
import { EmulatorSettings } from "./EmulatorSettings";
import { namesOf } from "./emulators";
import { installJob } from "./fixes";
import { t } from "./i18n";
import { PlatformRow } from "./PlatformRow";
import { ListedFile } from "./SystemFileRow";

// Marks the line between the installed cores and the others in the core list; never chosen.
const DIVIDER = "--";

interface CoreSectionProps {
  frontend: Emulator; // the build that installs cores and lists their files: the frontend's installed one
  installed: boolean; // whether the frontend is: a core's files and settings are read through it
  systems: SystemChoice[];
  emulators: Emulator[];
  busy: boolean; // a job of the program's builds runs, or the page is being read again
  version: number; // changes with the frontend's own settings, which its cores follow
}

// One of a frontend's cores at a time, chosen from the installed ones, then the others: an installed one shows its
// settings, its system files and its platforms; another, the way to install it and its platforms.
export function CoreSection({ frontend, installed, systems, emulators, busy, version }: CoreSectionProps) {
  const cores = frontend.cores ?? [];
  const ready = cores.filter((c) => c.installed);
  const others = cores.filter((c) => !c.installed);
  const [chosen, setChosen] = useState<string>((ready[0] ?? cores[0])?.id ?? "");
  const [files, setFiles] = useState<SystemFile[]>([]);
  const core = cores.find((c) => c.id === chosen);
  const usable = installed && !!core?.installed;
  useEffect(() => {
    if (!usable) return setFiles([]);
    cli.emulatorsFilesList(frontend.id, chosen).then((r) => setFiles(r.ok ? r.data.files : []));
  }, [frontend.id, chosen, usable, busy]);
  if (!core) return null;
  const names = namesOf(emulators);
  const label = (c: CoreStatus) => (c.installed ? c.name : `${c.name} · ${t("system.not_installed")}`);
  return (
    <>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("core.title")}</DialogControlsSectionHeader>
        <DropdownItem
          label={t("core.title")}
          menuLabel={t("core.title")}
          description={usable ? t("core.in_game") : undefined}
          rgOptions={[
            ...ready.map((c) => ({ data: c.id, label: label(c) })),
            ...(ready.length > 0 && others.length > 0 ? [{ data: DIVIDER, label: "──────────" }] : []),
            ...others.map((c) => ({ data: c.id, label: label(c) })),
          ]}
          selectedOption={chosen}
          onChange={(o) => o.data !== DIVIDER && setChosen(o.data)}
        />
        {!core.installed && (
          <CoreInstall key={core.id} frontend={frontend} installed={installed} core={core} busy={busy} names={names} />
        )}
      </DialogControlsSection>
      {usable && (
        // A key: another core, other settings, values and errors.
        <EmulatorSettings key={core.id} emulator={frontend} emulators={emulators} core={core} version={version} />
      )}
      {usable && files.length > 0 && (
        <DialogControlsSection>
          <DialogControlsSectionHeader>{t("system.files")}</DialogControlsSectionHeader>
          {files.map((file) => (
            <ListedFile key={file.key} file={file} build={frontend} busy={busy} emulators={emulators} />
          ))}
        </DialogControlsSection>
      )}
      {(core.systems ?? []).length > 0 && (
        <DialogControlsSection>
          <DialogControlsSectionHeader>{t("nav.platforms")}</DialogControlsSectionHeader>
          {core.systems!.map((system) => (
            <PlatformRow key={system} system={system} systems={systems} names={names} />
          ))}
        </DialogControlsSection>
      )}
    </>
  );
}

interface CoreInstallProps {
  frontend: Emulator;
  installed: boolean; // else it is installed with the core
  core: CoreStatus;
  busy: boolean;
  names: Record<string, string>;
}

function CoreInstall({ frontend, installed, core, busy, names }: CoreInstallProps) {
  const actions = useActions(installJob({ build: frontend.id, buildMissing: !installed, cores: [core.id] }));
  const install = () =>
    actions.runJob(t("core.installing", { core: core.name }), (j) => cli.emulatorsInstall(j, frontend.id, [core.id]));
  return (
    <>
      <Field label={t("core.missing", { core: core.name })}>
        <DialogButton disabled={busy} onClick={install}>
          {t("system.install")}
        </DialogButton>
      </Field>
      {/* The build's row shows the job, and the error when the build was to be installed too; here, only why this
          core's failed. */}
      {installed && <ActionStatus actions={{ ...actions, job: undefined }} names={names} />}
    </>
  );
}
