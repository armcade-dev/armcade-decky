import {
  ConfirmModal,
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  Field,
  Focusable,
  showModal,
} from "@decky/ui";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { FaChevronDown, FaChevronRight, FaChevronUp, FaDownload } from "react-icons/fa";
import * as cli from "./cli";
import type { CliError, CoreStatus, Emulator, SystemChoice, SystemFile } from "./cli";
import {
  ActionStatus,
  fitted,
  lines,
  LinkRow,
  Loading,
  SubPage,
  tappable,
  useActions,
  useBuildsRunning,
  useRunning,
} from "./common";
import { EmulatorSettings } from "./EmulatorSettings";
import { buildActions, configs, frontendOf, iconOf, mainBuild, namesOf, Program, programs } from "./emulators";
import { EmulatorIcon, State } from "./icons";
import { errorText, nameOf, t, tn } from "./i18n";
import { installJob } from "./fixes";
import { coreRoute, emulatorRoute, follow } from "./navigation";
import { gameDirs, libraryRoots } from "./install";
import { PlatformRow } from "./PlatformRow";
import { coresToInstall, platformShortName } from "./platforms";
import { openBios, openEmulator } from "./steam";
import { ListedFile } from "./SystemFileRow";
import { emulatorUpdates, forgetUpdates, Update, updatesFailed } from "./updates";
import { useLoaded } from "./useLoaded";
import { usePageReads } from "./usePageReads";
import { useReturnFocus } from "./useReturnFocus";

// Two platforms by name, more as a count: RetroArch's would fill the row. Its cores' rows name them all.
const systemNames = (systems: string[]) =>
  systems.length > 2
    ? t("status.on_platforms", { count: systems.length })
    : systems.map((s) => nameOf("system", s)).join(", ");

// Every emulator built for the device: the installed ones, and the ones to install. Importing games installs what
// they need, so this page is for adding one by hand, updating and configuring. returnTo: the page just come
// back from.
export function EmulatorsPage({ returnTo }: { returnTo?: string }) {
  const [list, setList] = useState<Emulator[] | CliError | undefined>();
  const [updates, setUpdates] = useState<Update[]>([]);
  const [back] = useState(returnTo);
  const rows = useReturnFocus(list && back);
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
  return (
    <div ref={rows}>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("emulators.installed")}</DialogControlsSectionHeader>
        {installed.length === 0 && <Field focusable description={t("emulators.none_installed")} />}
        {installed.length > 0 && <CheckUpdates onChecked={setUpdates} />}
        {installed.map((p) => {
          const builds = p.builds.filter((b) => b.installed);
          const pending = updates.filter((u) => builds.some((b) => b.id === u.emulator));
          const problems = [...new Map(builds.flatMap((b) => b.problems).map((x) => [x.code, x])).values()];
          return (
            <LinkRow
              key={p.adapter}
              to={emulatorRoute(p.adapter)}
              icon={<EmulatorIcon name={p.name} icon={iconOf(p.builds)} />}
              label={p.name}
              description={lines([
                `${systemNames(p.systems)} · ${builds.map((b) => `${b.name} ${b.current?.version ?? ""}`.trim()).join(", ")}`,
                ...pending.map((u) => t("emulators.update_available", { emulator: u.name, latest: u.latest })),
                ...problems.map((x) => errorText(x, names)),
              ])}
            >
              {problems.length > 0 ? (
                <State tone="warn">{tn("state.problems", problems.length)}</State>
              ) : pending.length > 0 ? (
                <State tone="update">{t("emulators.update")}</State>
              ) : (
                <State tone="ok">{t("state.ready")}</State>
              )}
            </LinkRow>
          );
        })}
      </DialogControlsSection>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("emulators.available")}</DialogControlsSectionHeader>
        {available.length === 0 && <Field focusable description={t("emulators.all_installed")} />}
        {available.map((p) => (
          <AvailableProgram key={p.adapter} program={p} busy={busy} names={names} />
        ))}
      </DialogControlsSection>
    </div>
  );
}

// The install of a build on its own, the same job on every page that offers it.
const buildJob = (build: Emulator) => installJob({ build: build.id, buildMissing: true, cores: [] });

interface AvailableProgramProps {
  program: Program;
  busy: boolean; // one of the page's is being installed, or the list is being read again
  names: Record<string, string>;
}

function AvailableProgram({ program, busy, names }: AvailableProgramProps) {
  const [build] = program.builds;
  const actions = useActions(buildJob(build));
  const install = () =>
    actions.runJob(t("import.installing", { emulator: build.name }), (j) => cli.emulatorsInstall(j, build.id));
  return (
    <>
      <Field
        icon={<EmulatorIcon name={program.name} />}
        label={program.name}
        description={systemNames(program.systems)}
      >
        <AvailableActions busy={busy} onInstall={install} details={emulatorRoute(program.adapter)} />
      </Field>
      <ActionStatus actions={actions} names={names} />
    </>
  );
}

// Install and Details, in the half of the row Steam gives its controls. Where both texts do not fit (a narrow screen, a
// long language), Details becomes "…", then Install its icon; the footer still names the focused one.
// details: the page it opens, Back from which gives it the focus again.
function AvailableActions(props: { busy: boolean; onInstall: () => void; details: string }) {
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
      <div data-key={props.details} style={{ flexShrink: 0 }}>
        <DialogButton
          style={fitted}
          onClick={() => follow(props.details)}
          onOKActionDescription={t("emulators.details")}
        >
          {shortened > 0 ? "…" : t("emulators.details")}
        </DialogButton>
      </div>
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
// the settings and system files of each config its installed builds read (one, unless a Flatpak keeps its own). A
// frontend (RetroArch) has its cores in place of platforms and files.
// returnTo: the page just come back from.
export function EmulatorPage({ adapter, returnTo }: { adapter: string; returnTo?: string }) {
  const [state, setState] = useState<PageState | CliError | undefined>();
  const [updates, setUpdates] = useState<Update[]>([]);
  const [back] = useState(returnTo);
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
  const { onLoaded, isLoaded } = useLoaded();
  const [opening, setOpening] = useState<string>(); // the build being opened, until Steam has started it

  if (state === undefined) return <SubPage title="Armcade">{<Loading />}</SubPage>;
  if ("code" in state) return <SubPage title="Armcade">{<Field focusable description={errorText(state)} />}</SubPage>;

  const names = namesOf(state.emulators);
  const program = programs(state.emulators).find((p) => p.adapter === adapter)!;
  const installed = program.builds.filter((b) => b.installed);
  // The builds in sight: the installed ones, or the main one to install. The rest (nightly, other compilers) are
  // for the few who look for them, and stay folded.
  const inSight = installed.length > 0 ? installed : [mainBuild(program)];
  const folded = program.builds.filter((b) => !inSight.includes(b));
  const frontend = frontendOf(program);
  // One settings and system files section per config, each set through its first build and named after it when
  // there are several.
  const groups = configs(program.builds);
  const targets = groups.map(([build]) => build);
  const { busy } = actions;
  // The settings of each: the emulator's, and what it keeps for one platform alone (a console's language), when it runs
  // several.
  const ofOnePlatform = program.systems.length > 1 && !frontend ? program.systems : [];
  const settingsOf = (target: Emulator, system = "") => `${target.id}:${system}`;
  const settled = targets.every((target) => ["", ...ofOnePlatform].every((s) => isLoaded(settingsOf(target, s))));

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
    <SubPage title={program.name} returnTo={back} settled={settled}>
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
      {/* A frontend's files and platforms, and many settings, are its cores': each has a page of its own. */}
      {frontend && <InstalledCores frontend={frontend} />}
      {targets.map((target) => (
        <Fragment key={target.id}>
          <EmulatorSettings
            emulator={target}
            emulators={state.emulators}
            onLoaded={() => onLoaded(settingsOf(target))}
          />
          {ofOnePlatform.map((s) => (
            <EmulatorSettings
              key={s}
              emulator={target}
              emulators={state.emulators}
              system={s}
              onLoaded={() => onLoaded(settingsOf(target, s))}
            />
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
      {!frontend && (
        <DialogControlsSection>
          <DialogControlsSectionHeader>{t("nav.platforms")}</DialogControlsSectionHeader>
          {program.systems.map((system) => (
            <PlatformRow key={system} system={system} systems={state.systems} emulators={state.emulators} />
          ))}
        </DialogControlsSection>
      )}
      {bootsBios && <ConsoleMenu system="ps2" />}
      {frontend && <CoresToInstall frontend={frontend} returnTo={back} />}
    </SubPage>
  );
}

function InstalledCores({ frontend }: { frontend: Emulator }) {
  const installed = (frontend.cores ?? []).filter((c) => c.installed);
  if (installed.length === 0) return null;
  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("cores.installed")}</DialogControlsSectionHeader>
      {installed.map((core) => (
        <CoreRow key={core.id} frontend={frontend} core={core} />
      ))}
    </DialogControlsSection>
  );
}

// Some seventy cores: folded, and last on the page, so that nothing is below them. Unfolded from the start on the way
// back from one of them.
function CoresToInstall({ frontend, returnTo }: { frontend: Emulator; returnTo?: string }) {
  const groups = coresToInstall(frontend.cores ?? []);
  const cores = groups.flatMap(([, list]) => list);
  const [open, setOpen] = useState(() => cores.some((c) => coreRoute(frontend.adapter, c.id) === returnTo));
  if (cores.length === 0) return null;
  return (
    <>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("cores.available")}</DialogControlsSectionHeader>
        <Field focusable label={tn("cores.count", cores.length)} {...tappable} onActivate={() => setOpen(!open)}>
          {open ? <FaChevronUp /> : <FaChevronDown />}
        </Field>
      </DialogControlsSection>
      {open &&
        groups.map(([system, list]) => (
          <DialogControlsSection key={system}>
            <DialogControlsSectionHeader>{nameOf("system", system)}</DialogControlsSectionHeader>
            {list.map((core) => (
              <CoreRow key={core.id} frontend={frontend} core={core} />
            ))}
          </DialogControlsSection>
        ))}
    </>
  );
}

// Every platform it runs, by its short name: the heading it is under names one alone.
const CoreRow = ({ frontend, core }: { frontend: Emulator; core: CoreStatus }) => (
  <LinkRow
    to={coreRoute(frontend.adapter, core.id)}
    label={core.name}
    description={core.systems?.map(platformShortName).join(", ")}
  >
    <FaChevronRight />
  </LinkRow>
);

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
