import { DialogButton, DialogControlsSection, DialogControlsSectionHeader, Field } from "@decky/ui";
import { useState } from "react";
import * as cli from "./cli";
import type { CliError, CoreStatus, Emulator, SystemChoice, SystemFile } from "./cli";
import { ActionStatus, lines, Loading, SubPage, takesFocus, useActions, useBuildsRunning } from "./common";
import { EmulatorSettings } from "./EmulatorSettings";
import { frontendOf, namesOf, programs } from "./emulators";
import { installJob } from "./fixes";
import { errorText, t } from "./i18n";
import { useLoaded } from "./useLoaded";
import { PlatformRow } from "./PlatformRow";
import { RunnerRow } from "./RunnerRow";
import { ListedFile } from "./SystemFileRow";
import { useKeptFocus } from "./useKeptFocus";
import { usePageReads } from "./usePageReads";

interface PageState {
  frontend: Emulator; // the build the core is installed and read through
  core: CoreStatus;
  files: SystemFile[]; // none before the frontend is installed: they are added to it
  emulators: Emulator[];
  systems: SystemChoice[];
}

async function load(adapter: string, id: string): Promise<PageState | CliError> {
  const [list, systems] = await Promise.all([cli.emulatorsList(), cli.systemsList()]);
  if (!list.ok) return list.error;
  if (!systems.ok) return systems.error;
  const { emulators } = list.data;
  const program = programs(emulators).find((p) => p.adapter === adapter);
  const frontend = program && frontendOf(program);
  const core = frontend?.cores?.find((c) => c.id === id);
  if (!frontend || !core) return { code: "not_found", params: { id }, message: `no core ${id} in ${adapter}` };
  const page = { frontend, core, emulators, systems: systems.data.systems };
  if (!frontend.installed) return { ...page, files: [] };
  const files = await cli.emulatorsFilesList(frontend.id, id);
  return files.ok ? { ...page, files: files.data.files } : files.error;
}

interface Props {
  adapter: string; // its frontend's
  core: string;
  returnTo?: string; // the page just come back from
}

// One of a frontend's cores: installing it, its system files, its settings and the platforms it runs, then the way to
// the frontend, whose settings it follows.
export function CorePage({ adapter, core: id, returnTo }: Props) {
  const [state, setState] = useState<PageState | CliError | undefined>();
  const [back] = useState(returnTo);
  // What is installed or added through any build of the frontend holds the core too, whichever page started it.
  const builds = state && !("code" in state) ? state.emulators.filter((e) => e.adapter === adapter) : [];
  const running = useBuildsRunning(builds.map((b) => b.id));
  const { reading } = usePageReads(async (take) => {
    const loaded = await load(adapter, id);
    take(() => setState(loaded));
  }, running);
  const focus = useKeptFocus();
  const { onLoaded, isLoaded } = useLoaded();

  if (state === undefined) return <SubPage title="Armcade">{<Loading />}</SubPage>;
  if ("code" in state) return <SubPage title="Armcade">{<Field focusable description={errorText(state)} />}</SubPage>;

  const { frontend, core, files, emulators, systems } = state;
  const names = namesOf(emulators);
  const busy = running || reading;
  const platforms = core.systems ?? [];
  const hasSettings = !!frontend.installed && !!core.installed;
  return (
    <SubPage title={core.name} returnTo={back} settled={!hasSettings || isLoaded("settings")}>
      {/* Kept with nothing to install: it hands the focus of the button on to what follows. */}
      <div {...focus.props}>
        {!core.installed && <CoreInstall frontend={frontend} core={core} busy={busy} names={names} />}
      </div>
      {files.length > 0 && (
        <DialogControlsSection>
          <DialogControlsSectionHeader>{t("system.files")}</DialogControlsSectionHeader>
          {files.map((file) => (
            <ListedFile key={file.key} file={file} build={frontend} busy={busy} emulators={emulators} />
          ))}
        </DialogControlsSection>
      )}
      {hasSettings && (
        <>
          {/* First, as it is there at once: it takes the focus from "Install" while the settings are read. */}
          <Field focusable description={t("core.in_game")} />
          <EmulatorSettings
            emulator={frontend}
            emulators={emulators}
            core={core}
            onLoaded={() => onLoaded("settings")}
          />
        </>
      )}
      {platforms.length > 0 && (
        <DialogControlsSection>
          <DialogControlsSectionHeader>{t("nav.platforms")}</DialogControlsSectionHeader>
          {platforms.map((system) => (
            <PlatformRow key={system} system={system} systems={systems} emulators={emulators} />
          ))}
        </DialogControlsSection>
      )}
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("system.emulator")}</DialogControlsSectionHeader>
        <RunnerRow build={frontend.id} emulators={emulators} />
      </DialogControlsSection>
    </SubPage>
  );
}

interface CoreInstallProps {
  frontend: Emulator; // installed with the core when it is not
  core: CoreStatus;
  busy: boolean;
  names: Record<string, string>;
}

function CoreInstall({ frontend, core, busy, names }: CoreInstallProps) {
  const own = useActions(installJob({ build: frontend.id, buildMissing: !frontend.installed, cores: [core.id] }));
  const actions = { ...own, busy: busy || own.busy };
  const install = () =>
    actions.runJob(t("core.installing", { core: core.name }), (j) => cli.emulatorsInstall(j, frontend.id, [core.id]));
  const missing = t("core.missing", { core: core.name });
  // A frontend installed outside Armcade gets its cores there too.
  if (frontend.install !== "appimage") {
    const outside = `${frontend.name} · ${t(`emulators.installed.${frontend.install}` as const)}`;
    return <Field focusable label={missing} description={lines([outside, t("cores.outside")])} />;
  }
  return (
    <div data-row="install">
      <Field focusable={takesFocus(actions)} label={missing}>
        <DialogButton disabled={actions.busy} onClick={install}>
          {t("system.install")}
        </DialogButton>
      </Field>
      <ActionStatus actions={actions} names={names} />
    </div>
  );
}
