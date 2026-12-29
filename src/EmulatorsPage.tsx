import { toaster } from "@decky/api";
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
import type { CSSProperties, ReactNode } from "react";
import { FaChevronDown, FaChevronUp, FaDownload } from "react-icons/fa";
import * as cli from "./cli";
import type { CliError, CoreStatus, Emulator, SystemChoice, SystemFile } from "./cli";
import { ActionStatus, lines, Loading, SubPage, tappable, useActions } from "./common";
import type { Actions } from "./common";
import { EmulatorSettings } from "./EmulatorSettings";
import { buildActions, configs, iconOf, namesOf, Program, programs } from "./emulators";
import { EmulatorIcon, PlatformIcon, State } from "./icons";
import { errorText, fileHelp, nameOf, t, tn } from "./i18n";
import { emulatorRoute, platformRoute } from "./navigation";
import { pickPath } from "./Picker";
import { gameDirs, libraryRoots } from "./install";
import { openBios, openEmulator } from "./steam";
import { emulatorUpdates, forgetUpdates, Update, updatesFailed } from "./updates";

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
              <AvailableActions
                busy={actions.busy}
                onInstall={() =>
                  actions.runJob(
                    t("import.installing", { emulator: p.builds[0].name }),
                    (j) => cli.emulatorsInstall(j, p.builds[0].id),
                    p.adapter,
                  )
                }
                onDetails={() => open(p)}
              />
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
        {[...inSight, ...(more ? folded : [])].map((e) => {
          const update = updates.find((u) => u.emulator === e.id);
          const offers = buildActions(e, !!update);
          const status = e.current ? t("system.version", { version: e.current.version }) : t("system.not_installed");
          // Who updates and removes a build installed outside Armcade, in place of those buttons.
          const outside = e.install !== "appimage" ? [t(`emulators.installed.${e.install}` as const)] : [];
          const problems = e.problems.filter((p) => !SHOWN.has(p.code));
          return (
            <Field
              key={e.id}
              icon={<EmulatorIcon name={program.name} icon={e.current?.icon ?? iconOf(program.builds)} />}
              label={e.name}
              description={lines([status, ...outside, ...problems.map((p) => errorText(p, names))])}
              childrenContainerWidth="max"
              inlineWrap="shift-children-below"
            >
              <Focusable style={{ display: "flex", gap: "8px", alignItems: "center", justifyContent: "flex-end" }}>
                {e.installed && !offers.includes("update") && <State tone={e.problems.length ? "warn" : "ok"} />}
                {offers.includes("install") && (
                  <DialogButton
                    style={fitted}
                    disabled={busy}
                    onClick={() =>
                      actions.runJob(t("import.installing", { emulator: e.name }), (j) => cli.emulatorsInstall(j, e.id))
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
                      actions.runJob(t("system.updating", { emulator: e.name }), (j) => {
                        forgetUpdates();
                        return cli.emulatorsUpdate(j, e.id);
                      })
                    }
                  >
                    <State tone="update">{t("emulators.update_to", { latest: update.latest })}</State>
                  </DialogButton>
                )}
                {offers.includes("open") && (
                  <DialogButton style={fitted} disabled={busy || !!opening} onClick={() => open(e)}>
                    {t(opening === e.id ? "system.opening" : "system.open")}
                  </DialogButton>
                )}
                {offers.includes("remove") && (
                  <DialogButton style={fitted} disabled={busy} onClick={() => remove(e)}>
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
                <SystemFileRow
                  key={file.key}
                  file={file}
                  emulator={target.id}
                  adapter={program.adapter}
                  actions={actions}
                />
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
          actions={actions}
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

// A build's buttons take the width of their text, in a row as wide as it needs (the Field's children, at their
// widest, go below the name when they do not fit): at Steam's fixed widths, "Update to <version>", Open and
// Uninstall run over each other.
const fitted: CSSProperties = { width: "auto", minWidth: 0, flexShrink: 0 };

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
  actions: Actions;
  version: number; // changes with the frontend's own settings, which its cores follow
}

// One of a frontend's cores at a time, chosen from the installed ones, then the others: an installed one shows its
// settings, its system files and its platforms; another, the way to install it and its platforms.
function CoreSection({ frontend, installed, systems, emulators, actions, version }: CoreSectionProps) {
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
  }, [frontend.id, chosen, usable, actions.busy]);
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
          <Field label={t("core.missing", { core: core.name })}>
            <DialogButton
              disabled={actions.busy}
              onClick={() =>
                actions.runJob(t("core.installing", { core: core.name }), (j) =>
                  cli.emulatorsInstall(j, frontend.id, [core.id]),
                )
              }
            >
              {t("system.install")}
            </DialogButton>
          </Field>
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
            <SystemFileRow
              key={file.key}
              file={file}
              emulator={frontend.id}
              adapter={frontend.adapter}
              actions={actions}
            />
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

// One system file of an emulator: whether it has it, and the buttons that add it from a file or a folder. `icon`
// marks it where it is shown as something to fix.
export function SystemFileRow(props: {
  file: SystemFile;
  emulator: string;
  adapter: string;
  actions: Actions;
  icon?: ReactNode;
}) {
  const { file, emulator, adapter, actions, icon } = props;
  const accepts = file.accepts ?? ["file"];
  const name = nameOf("file", file.key);
  const add = async (folder: boolean) => {
    let path: string;
    try {
      path = await pickPath(folder ? "folder" : "file");
    } catch {
      return; // closed without a choice
    }
    const result = await actions.runJob(t("system.adding_file", { name }), (job) =>
      cli.emulatorsFilesAdd(job, emulator, file.key, path),
    );
    if (result.ok) toaster.toast({ title: "Armcade", body: t("system.file_added", { name }) });
  };
  return (
    <Field
      icon={icon}
      // One of a set another file of which is there is asked for no more.
      label={file.required && (file.missing || file.path) ? name : t("system.optional", { name })}
      description={lines([
        file.path ? t("system.file_present") : t("system.file_missing"),
        ...(file.missing && file.set ? [t("system.one_of_set")] : []),
        fileHelp(adapter, file.key, file.help),
      ])}
      childrenContainerWidth="max"
      inlineWrap="shift-children-below"
    >
      <Focusable style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
        {accepts.includes("file") && (
          <DialogButton style={fitted} disabled={actions.busy} onClick={() => add(false)}>
            {t(accepts.length > 1 ? "system.add_file" : file.path ? "system.replace" : "system.add")}
          </DialogButton>
        )}
        {accepts.includes("dir") && (
          <DialogButton style={fitted} disabled={actions.busy} onClick={() => add(true)}>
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
