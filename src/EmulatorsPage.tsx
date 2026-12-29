import {
  ConfirmModal,
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  DropdownItem,
  Field,
  Focusable,
  Navigation,
  showModal,
} from "@decky/ui";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { FaChevronDown, FaChevronUp, FaDownload } from "react-icons/fa";
import * as cli from "./cli";
import type { CliError, CoreStatus, Emulator, SystemChoice, SystemFile } from "./cli";
import {
  ActionStatus,
  fitted,
  lines,
  Loading,
  SubPage,
  tappable,
  useActions,
  useBuildsRunning,
  useRunning,
} from "./common";
import { EmulatorSettings } from "./EmulatorSettings";
import { buildActions, configBuildIn, configs, iconOf, namesOf, Program, programs } from "./emulators";
import { EmulatorIcon, PlatformIcon, State } from "./icons";
import { errorText, nameOf, t, tn } from "./i18n";
import { fileJob, installJob } from "./fixes";
import { emulatorRoute, platformRoute } from "./navigation";
import { gameDirs, libraryRoots } from "./install";
import { openBios, openEmulator } from "./steam";
import { SystemFileRow } from "./SystemFileRow";
import { listedFile } from "./systemFiles";
import { emulatorUpdates, forgetUpdates, Update, updatesFailed } from "./updates";
import { usePageReads } from "./usePageReads";

// Two platforms by name, more as a count: RetroArch's would fill the row. Its page lists them all.
const systemNames = ({ systems }: Program) =>
  systems.length > 2
    ? t("status.on_platforms", { count: systems.length })
    : systems.map((s) => nameOf("system", s)).join(", ");

// Every emulator built for the device: the installed ones, and the ones to install. Importing games installs what
// they need, so this page is for adding one by hand, updating and configuring.
export function EmulatorsPage() {
  const [list, setList] = useState<Emulator[] | CliError | undefined>();
  const [updates, setUpdates] = useState<Update[]>([]);
  const available = list && !("code" in list) ? programs(list).filter((p) => !p.builds.some((b) => b.installed)) : [];
  const installing = useRunning(available.map((p) => buildJob(p.builds[0])));
  const { reading } = usePageReads(async (take) => {
    const result = await cli.emulatorsList();
    take(() => setList(result.ok ? result.data.emulators : result.error));
  }, installing);
  const busy = installing || reading;
  useEffect(() => {
    emulatorUpdates().then(setUpdates);
  }, []);

  if (list === undefined) return <Loading />;
  if ("code" in list) return <Field focusable description={errorText(list)} />;

  const names = namesOf(list);
  const installed = programs(list).filter((p) => p.builds.some((b) => b.installed));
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
          <AvailableProgram key={p.adapter} program={p} busy={busy} names={names} onDetails={() => open(p)} />
        ))}
      </DialogControlsSection>
    </>
  );
}

// The install of a build on its own, the same job on every page that offers it.
const buildJob = (build: Emulator) => installJob({ build: build.id, buildMissing: true, cores: [] });

interface AvailableProgramProps {
  program: Program;
  busy: boolean; // one of the page's is being installed, or the list is being read again
  names: Record<string, string>;
  onDetails: () => void;
}

function AvailableProgram({ program, busy, names, onDetails }: AvailableProgramProps) {
  const [build] = program.builds;
  const actions = useActions(buildJob(build));
  const install = () =>
    actions.runJob(t("import.installing", { emulator: build.name }), (j) => cli.emulatorsInstall(j, build.id));
  return (
    <>
      <Field icon={<EmulatorIcon name={program.name} />} label={program.name} description={systemNames(program)}>
        <AvailableActions busy={busy} onInstall={install} onDetails={onDetails} />
      </Field>
      <ActionStatus actions={actions} names={names} />
    </>
  );
}

// Install and Details, in the half of the row Steam gives its controls. Where both texts do not fit (a narrow screen, a
// long language), Details becomes "…", then Install its icon; the footer still names the focused one.
function AvailableActions(props: { busy: boolean; onInstall: () => void; onDetails: () => void }) {
  const row = useRef<HTMLDivElement>(null);
  // How many of the two are shortened; an object, so that starting over at none measures again.
  const [{ shortened }, setFit] = useState({ shortened: 0 });
  useLayoutEffect(() => {
    const e = row.current;
    if (e && shortened < 2 && e.scrollWidth > e.clientWidth) setFit({ shortened: shortened + 1 });
  });
  // The page's own window: the plugin runs in another.
  useEffect(() => {
    const view = row.current?.ownerDocument.defaultView;
    const again = () => setFit({ shortened: 0 });
    view?.addEventListener("resize", again);
    return () => view?.removeEventListener("resize", again);
  }, []);
  return (
    <Focusable ref={row} style={{ display: "flex", gap: "8px" }}>
      <DialogButton
        style={fitted}
        disabled={props.busy}
        onClick={props.onInstall}
        onOKActionDescription={t("system.install")}
      >
        {shortened > 1 ? <FaDownload /> : t("system.install")}
      </DialogButton>
      <DialogButton style={fitted} onClick={props.onDetails} onOKActionDescription={t("emulators.details")}>
        {shortened > 0 ? "…" : t("emulators.details")}
      </DialogButton>
    </Focusable>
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
  files: Record<string, SystemFile[]>; // by the build each config is set through (configs)
}

async function load(adapter: string): Promise<PageState | CliError> {
  const list = await cli.emulatorsList();
  if (!list.ok) return list.error;
  const systems = await cli.systemsList();
  if (!systems.ok) return systems.error;
  const builds = list.data.emulators.filter((e) => e.adapter === adapter);
  if (builds.length === 0) return { code: "not_found", params: { id: adapter }, message: `no emulator ${adapter}` };
  // Each config has its own system files, asked through one of its builds.
  const files: Record<string, SystemFile[]> = {};
  for (const [build] of configs(builds)) {
    const result = await cli.emulatorsFilesList(build.id);
    if (!result.ok) return result.error;
    files[build.id] = result.data.files;
  }
  return { emulators: list.data.emulators, systems: systems.data.systems, files };
}

// Problems the page already shows as its own controls: the Install button and the system files.
const SHOWN = new Set(["emulator_missing", "system_files_missing"]);

// One emulator: its builds (install, update, remove; the ones not installed folded away), the platforms it runs, and
// the settings and system files of each config its installed builds read (one, unless a Flatpak keeps its own).
export function EmulatorPage({ adapter }: { adapter: string }) {
  const [state, setState] = useState<PageState | CliError | undefined>();
  const [updates, setUpdates] = useState<Update[]>([]);
  // An install or an update of a build, its cores' and its files' may have been started from any page; a game being
  // prepared with a build holds it too.
  const builds = state && !("code" in state) ? state.emulators.filter((e) => e.adapter === adapter) : [];
  const running = useBuildsRunning(builds.map((b) => b.id));
  const { reading, refresh } = usePageReads(async (take) => {
    const loaded = await load(adapter);
    // Updates too: taking one makes the list stale. They are asked online, so the page is not kept busy for them:
    // it offers none until they come.
    take(() => {
      setState(loaded);
      setUpdates([]);
    });
    void emulatorUpdates().then((found) => take(() => setUpdates(found)));
  }, running);
  const own = useActions(`emulator:${adapter}`, refresh);
  const actions = { ...own, busy: own.busy || running || reading };
  const [more, setMore] = useState(false); // the builds that are not installed, unfolded
  const [changes, setChanges] = useState(0); // of the emulator's own settings, which its cores follow
  const [opening, setOpening] = useState<string>(); // the build being opened, until Steam has started it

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
  // A frontend (RetroArch): the build its cores are installed and read through, the installed one if any.
  const frontend = program.builds.some((b) => b.cores) ? (installed[0] ?? main) : undefined;
  // One settings and system files section per config, each set through its first build and named after it when
  // there are several.
  const groups = configs(program.builds);
  const targets = groups.map(([build]) => build);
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
  // The emulator's own interface, for what Armcade offers no setting for, its game list showing the library's games
  // (none when the storage cannot be read: it opens all the same).
  const open = async (e: Emulator) => {
    setOpening(e.id);
    try {
      const library = await Promise.all([cli.roots(), cli.volumes()]).then(
        ([roots, volumes]) => libraryRoots(roots, volumes),
        () => [],
      );
      await openEmulator(await cli.cliPath(), e.id, e.name, gameDirs(library, e.systems));
    } catch (err) {
      console.error("Armcade: opening", e.id, err);
    } finally {
      setOpening(undefined);
    }
  };
  // The PS2's own menu opens with the emulator PS2 games run with, once it can boot its BIOS.
  const ps2 = state.systems.find((s) => s.system === "ps2");
  const ps2Config = groups.find((g) => g.some((b) => b.id === ps2?.emulator));
  const bootsBios = !!ps2Config && (state.files[ps2Config[0].id] ?? []).every((f) => !f.missing);

  return (
    <SubPage title={program.name}>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("emulators.builds")}</DialogControlsSectionHeader>
        {installed.length > 0 && <CheckUpdates onChecked={setUpdates} />}
        {[...inSight, ...folded].map((e) => (
          <BuildRow
            key={e.id}
            build={e}
            folded={!more && folded.includes(e)}
            program={program}
            update={updates.find((u) => u.emulator === e.id)}
            busy={busy}
            opening={opening}
            names={names}
            onOpen={() => open(e)}
            onRemove={() => remove(e)}
          />
        ))}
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
      {/* A frontend's files and platforms, and many settings, are its cores': they go with the core chosen below. */}
      {targets.map((target) => (
        <Fragment key={target.id}>
          <EmulatorSettings emulator={target} emulators={state.emulators} onChange={() => setChanges((n) => n + 1)} />
          {/* What it keeps for one platform alone (a console's language), when it runs several. */}
          {program.systems.length > 1 &&
            !frontend &&
            program.systems.map((s) => (
              <EmulatorSettings key={s} emulator={target} emulators={state.emulators} system={s} />
            ))}
          {!frontend && (state.files[target.id] ?? []).length > 0 && (
            <DialogControlsSection>
              <DialogControlsSectionHeader>
                {targets.length > 1 ? t("system.files_of", { emulator: target.name }) : t("system.files")}
              </DialogControlsSectionHeader>
              {state.files[target.id].map((file) => (
                <ListedFile key={file.key} file={file} build={target} busy={busy} emulators={state.emulators} />
              ))}
            </DialogControlsSection>
          )}
        </Fragment>
      ))}
      {frontend ? (
        <CoreSection
          frontend={frontend}
          installed={installed.length > 0}
          systems={state.systems}
          emulators={state.emulators}
          busy={busy}
          version={changes}
        />
      ) : (
        <DialogControlsSection>
          <DialogControlsSectionHeader>{t("nav.platforms")}</DialogControlsSectionHeader>
          {program.systems.map((system) => (
            <PlatformRow key={system} system={system} systems={state.systems} names={names} />
          ))}
        </DialogControlsSection>
      )}
      {bootsBios && <ConsoleMenu system="ps2" />}
    </SubPage>
  );
}

interface BuildRowProps {
  build: Emulator;
  folded: boolean; // not shown, unless a job of it (started from a platform's page) runs or failed
  program: Program;
  update?: Update;
  busy: boolean;
  opening?: string; // the build being opened
  names: Record<string, string>;
  onOpen: () => void;
  onRemove: () => void;
}

// A build: its state, what can be done with it, and under it the install or update of it that runs or failed.
function BuildRow({ build, folded, program, update, busy, opening, names, onOpen, onRemove }: BuildRowProps) {
  const actions = useActions(buildJob(build));
  if (folded && !actions.job && !actions.error) return null;
  const offers = buildActions(build, !!update);
  const status = build.current ? t("system.version", { version: build.current.version }) : t("system.not_installed");
  // Who updates and removes a build installed outside Armcade, in place of those buttons.
  const outside = build.install !== "appimage" ? [t(`emulators.installed.${build.install}` as const)] : [];
  const problems = build.problems.filter((p) => !SHOWN.has(p.code));
  return (
    <>
      <Field
        icon={<EmulatorIcon name={program.name} icon={build.current?.icon ?? iconOf(program.builds)} />}
        label={build.name}
        description={lines([status, ...outside, ...problems.map((p) => errorText(p, names))])}
        childrenContainerWidth="max"
        inlineWrap="shift-children-below"
      >
        <Focusable style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "flex-end" }}>
          {build.installed && !offers.includes("update") && <State tone={build.problems.length ? "warn" : "ok"} />}
          {offers.includes("install") && (
            <DialogButton
              style={fitted}
              disabled={busy}
              onClick={() =>
                actions.runJob(t("import.installing", { emulator: build.name }), (j) =>
                  cli.emulatorsInstall(j, build.id),
                )
              }
            >
              {t("system.install")}
            </DialogButton>
          )}
          {update && offers.includes("update") && (
            <DialogButton
              style={fitted}
              disabled={busy}
              onClick={() =>
                actions.runJob(t("system.updating", { emulator: build.name }), (j) => {
                  forgetUpdates();
                  return cli.emulatorsUpdate(j, build.id);
                })
              }
            >
              <State tone="update">{t("emulators.update_to", { latest: update.latest })}</State>
            </DialogButton>
          )}
          {offers.includes("open") && (
            <DialogButton style={fitted} disabled={busy || !!opening} onClick={onOpen}>
              {t(opening === build.id ? "system.opening" : "system.open")}
            </DialogButton>
          )}
          {offers.includes("remove") && (
            <DialogButton style={fitted} disabled={busy} onClick={onRemove}>
              {t("system.remove")}
            </DialogButton>
          )}
        </Focusable>
      </Field>
      <ActionStatus actions={actions} names={names} />
    </>
  );
}

// A platform an emulator, or one of a frontend's cores, runs: what runs its games now, and the way to its page.
function PlatformRow(props: { system: string; systems: SystemChoice[]; names: Record<string, string> }) {
  const { system, systems, names } = props;
  const runs = systems.find((s) => s.system === system)?.emulator;
  return (
    <Field
      focusable
      icon={<PlatformIcon system={system} />}
      label={nameOf("system", system)}
      description={runs ? t("platform.runs_with", { emulator: names[runs] ?? runs }) : t("system.no_emulator")}
      {...tappable}
      onActivate={() => Navigation.Navigate(platformRoute(system))}
    />
  );
}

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
function CoreSection({ frontend, installed, systems, emulators, busy, version }: CoreSectionProps) {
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

interface ListedFileProps {
  file: SystemFile;
  build: Emulator; // the one it is added through
  busy: boolean;
  emulators: Emulator[];
}

// A system file of the emulator's list. Adding it is the same job on every page that asks for it.
function ListedFile({ file, build, busy, emulators }: ListedFileProps) {
  const actions = useActions(fileJob(build.id, file.key, configBuildIn(emulators)));
  return (
    <>
      <SystemFileRow
        row={listedFile(file)}
        emulator={build.id}
        adapter={build.adapter}
        actions={{ ...actions, busy: busy || actions.busy }}
      />
      <ActionStatus actions={actions} names={namesOf(emulators)} />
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
