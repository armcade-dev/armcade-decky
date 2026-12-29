import {
  ConfirmModal,
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  DropdownItem,
  Field,
  Navigation,
  showModal,
} from "@decky/ui";
import { useEffect, useState } from "react";
import { FaChevronRight, FaPlus } from "react-icons/fa";
import * as cli from "./cli";
import type { CliError, Doctor, Emulator, SystemChoice, SystemFile } from "./cli";
import { ActionStatus, lines, Loading, SubPage, tappable, useActions } from "./common";
import { namesOf, programs } from "./emulators";
import { CoreChoice } from "./Cores";
import { EmulatorIcon, PlatformIcon, State, ToneIcon } from "./icons";
import { errorText, nameOf, t, tn } from "./i18n";
import { platformCounts } from "./filter";
import { byMaker, inPlatformOrder } from "./platforms";
import { forgetLibrary, useLibrary } from "./library";
import { ADD_ROUTE, emulatorRoute, extrasRoute, openGamesOf, platformRoute } from "./navigation";
import { UPDATES_DIR } from "./ExtrasReview";
import { sizeText } from "./size";
import { SystemFileRow } from "./SystemFileRow";
import { listedFile } from "./systemFiles";
import { emulatorUpdates, forgetUpdates, Update } from "./updates";

// The platforms: for the ones with games, how many, what runs them and what stops them (the quick access panel's
// status opens here); then the ones without, which nothing is asked of.
export function PlatformsPage() {
  const library = useLibrary();
  const [doctor, setDoctor] = useState<Doctor | CliError | undefined>();
  useEffect(() => {
    cli.doctor().then((r) => setDoctor(r.ok ? r.data : r.error));
  }, []);

  if (library === undefined || doctor === undefined) return <Loading />;
  const failed = "code" in library ? library : "code" in doctor ? doctor : undefined;
  if (failed || "code" in library || "code" in doctor) return <Field focusable description={errorText(failed!)} />;

  const names = namesOf(library.emulators);
  const order = inPlatformOrder(doctor.systems.map((s) => s.system));
  const counts = platformCounts(library.games, order);
  const without = order.filter((s) => !counts.some(([system]) => system === s));
  const emulatorOf = (system: string) => {
    const emulator = doctor.systems.find((s) => s.system === system)?.emulator;
    return emulator ? (names[emulator] ?? emulator) : t("system.no_emulator");
  };
  const row = (system: string) => {
    const count = counts.find(([s]) => s === system)![1];
    const problems = doctor.systems.find((s) => s.system === system)?.problems ?? [];
    return (
      <Field
        key={system}
        focusable
        icon={<PlatformIcon system={system} />}
        label={nameOf("system", system)}
        description={lines([
          `${tn("games.count", count)} · ${emulatorOf(system)}`,
          ...problems.map((p) => errorText(p, names)),
        ])}
        {...tappable}
        onActivate={() => Navigation.Navigate(platformRoute(system))}
      >
        {problems.length === 0 ? (
          <State tone="ok">{t("state.ready")}</State>
        ) : (
          <State tone="warn">{tn("state.problems", problems.length)}</State>
        )}
      </Field>
    );
  };
  // One section per maker; the platforms of no known maker in a last one.
  const makers = byMaker(counts.map(([system]) => system));
  return (
    <>
      {/* The page Armcade opens on: with no games yet, the way to the first ones comes first. */}
      {counts.length === 0 && (
        <Field label={t("platform.none")}>
          <DialogButton onClick={() => Navigation.Navigate(ADD_ROUTE)}>
            <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <FaPlus />
              {t("add.title")}
            </span>
          </DialogButton>
        </Field>
      )}
      {makers.map(([maker, systems]) => (
        <DialogControlsSection key={maker ?? ""}>
          <DialogControlsSectionHeader>{maker ?? t("platform.other_makers")}</DialogControlsSectionHeader>
          {systems.map(row)}
        </DialogControlsSection>
      ))}
      {doctor.device.length > 0 && (
        <Field
          focusable
          label={t("status.device")}
          description={lines(doctor.device.map((p) => errorText(p, names)))}
        />
      )}
      {/* A platform without games is not ready nor broken: no state, only what would run its games. */}
      {without.length > 0 && (
        <DialogControlsSection>
          <DialogControlsSectionHeader>{t("platform.no_games")}</DialogControlsSectionHeader>
          {without.map((system) => (
            <Field
              key={system}
              focusable
              icon={<PlatformIcon system={system} />}
              label={nameOf("system", system)}
              description={emulatorOf(system)}
              {...tappable}
              onActivate={() => Navigation.Navigate(platformRoute(system))}
            />
          ))}
        </DialogControlsSection>
      )}
    </>
  );
}

interface State {
  choice: SystemChoice;
  emulators: Emulator[];
  files: SystemFile[]; // of the emulator that runs the platform's games, or of its core
  updates: Update[];
  extrasDir?: string; // the folder its emulator reads updates and DLC from ("" unset); absent when it reads none
}

async function load(system: string): Promise<State | CliError> {
  const systems = await cli.systemsList();
  if (!systems.ok) return systems.error;
  const list = await cli.emulatorsList();
  if (!list.ok) return list.error;
  const choice = systems.data.systems.find((s) => s.system === system) ?? { system, choice: "default" as const };
  // A frontend's files are its cores': those of the core that runs the platform.
  const files = choice.emulator ? await cli.emulatorsFilesList(choice.emulator, choice.core) : undefined;
  if (files && !files.ok) return files.error;
  // Updates and DLC are the emulator's to read from a folder when it has that setting (Eden's `updates.dir`).
  const specs = choice.emulator ? await cli.configSpecs(choice.emulator, null, null) : undefined;
  const extrasDir = specs?.ok ? specs.data.settings.find((s) => s.key === UPDATES_DIR)?.value : undefined;
  return {
    choice,
    emulators: list.data.emulators,
    files: files?.data.files ?? [],
    updates: await emulatorUpdates(),
    extrasDir,
  };
}

// One platform: the emulator that runs its games, changed here, with what it needs (an install, an update, system
// files) and the way to its page, where its settings are; then its games.
export function PlatformPage({ system }: { system: string }) {
  const [state, setState] = useState<State | CliError | undefined>();
  const refresh = async () => setState(await load(system));
  useEffect(() => {
    refresh();
  }, [system]);
  const actions = useActions("platforms", refresh);
  const library = useLibrary();
  const title = nameOf("system", system);

  if (state === undefined) return <SubPage title={title}>{<Loading />}</SubPage>;
  if ("code" in state) return <SubPage title={title}>{<Field focusable description={errorText(state)} />}</SubPage>;

  const names = namesOf(state.emulators);
  const choices = state.emulators.filter((e) => e.systems.includes(system));
  const current = choices.find((e) => e.id === state.choice.emulator);
  const program = programs(state.emulators).find((p) => p.adapter === current?.adapter);
  const update = state.updates.find((u) => u.emulator === current?.id);
  const games = library && !("code" in library) ? library.games.filter((g) => g.game?.system === system) : [];
  const size = games.reduce((n, g) => n + (g.game?.size ?? 0), 0);
  const openEmulator = () => program && Navigation.Navigate(emulatorRoute(program.adapter));

  const removeGames = () =>
    showModal(
      <ConfirmModal
        strTitle={tn("platform.remove_title", games.length, { system: title })}
        strDescription={t("library.remove_text")}
        strOKButtonText={t("library.remove")}
        bDestructiveWarning
        onOK={() => {
          for (const g of games) SteamClient.Apps.RemoveShortcut(g.shortcut.appid);
          forgetLibrary();
        }}
      />,
    );

  const version = current?.current
    ? t("system.version", { version: current.current.version })
    : t("system.not_installed");
  const icon = current && <EmulatorIcon name={current.name} icon={current.current?.icon} />;

  return (
    <SubPage title={title}>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("system.emulator")}</DialogControlsSectionHeader>
        {!current && (
          <Field
            focusable
            description={errorText({ code: "emulator_unsupported", params: { system }, message: "" }, names)}
          />
        )}
        {current && choices.length === 1 && <Field focusable icon={icon} label={current.name} description={version} />}
        {current && choices.length > 1 && (
          <DropdownItem
            icon={icon}
            label={current.name}
            menuLabel={t("system.emulator")}
            description={version}
            disabled={actions.busy}
            rgOptions={choices.map((e) => ({
              data: e.id,
              label: e.installed ? e.name : `${e.name} · ${t("system.not_installed")}`,
            }))}
            selectedOption={current.id}
            onChange={(o) => actions.act(() => cli.systemsUse(system, o.data))}
          />
        )}
        {current && !current.installed && (
          <Field icon={<ToneIcon tone="warn" />} label={errorText(missing(current), names)}>
            <DialogButton
              disabled={actions.busy}
              onClick={() =>
                actions.runJob(t("import.installing", { emulator: current.name }), (j) =>
                  cli.emulatorsInstall(j, current.id, state.choice.core ? [state.choice.core] : undefined),
                )
              }
            >
              {t("system.install")}
            </DialogButton>
          </Field>
        )}
        {current?.cores && state.choice.core && (
          <CoreChoice
            emulator={current}
            system={system}
            core={state.choice.core}
            selected={state.choice.core}
            busy={actions.busy}
            onChange={(core) => actions.act(() => cli.systemsUse(system, current.id, core))}
            // Not installed, the emulator's install brings its core.
            install={
              current.installed
                ? (core) =>
                    actions.runJob(t("core.installing", { core: core.name }), (j) =>
                      cli.emulatorsInstall(j, current.id, [core.id]),
                    )
                : undefined
            }
            names={names}
          />
        )}
        {current?.installed && update && (
          <Field icon={<ToneIcon tone="update" />} label={t("emulators.update")}>
            <DialogButton
              disabled={actions.busy}
              onClick={() =>
                actions.runJob(t("system.updating", { emulator: current.name }), (j) => {
                  forgetUpdates();
                  return cli.emulatorsUpdate(j, current.id);
                })
              }
            >
              {t("emulators.update_to", { latest: update.latest })}
            </DialogButton>
          </Field>
        )}
        {/* A system file it lacks is added here, where it is asked for. */}
        {current?.installed &&
          state.files
            .filter((f) => f.missing)
            .map((f) => (
              <SystemFileRow
                key={f.key}
                row={listedFile(f)}
                emulator={current.id}
                adapter={current.adapter}
                actions={actions}
                icon={<ToneIcon tone="warn" />}
              />
            ))}
        {/* Under the buttons that start it: after the rows below, it is out of sight. */}
        <ActionStatus actions={actions} names={names} />
        {/* What else stops it is fixed on the emulator's page. */}
        {current?.problems
          .filter((p) => p.code !== "emulator_missing" && p.code !== "system_files_missing")
          .map((p) => (
            <Field
              key={p.code}
              focusable
              icon={<ToneIcon tone="warn" />}
              label={errorText(p, names)}
              {...tappable}
              onActivate={openEmulator}
            >
              <FaChevronRight />
            </Field>
          ))}
        {program && (
          <Field
            focusable
            label={t("platform.settings", { emulator: program.name })}
            description={t("platform.settings_help")}
            {...tappable}
            onActivate={openEmulator}
          >
            <FaChevronRight />
          </Field>
        )}
      </DialogControlsSection>
      {current?.installed && state.extrasDir !== undefined && (
        <DialogControlsSection>
          <DialogControlsSectionHeader>{t("game.extras")}</DialogControlsSectionHeader>
          <Field
            focusable
            label={t("extras.add")}
            description={state.extrasDir || t("extras.help")}
            {...tappable}
            onActivate={() => Navigation.Navigate(extrasRoute(system))}
          >
            <FaChevronRight />
          </Field>
        </DialogControlsSection>
      )}
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("nav.games")}</DialogControlsSectionHeader>
        {library === undefined && <Loading />}
        {library && games.length === 0 && <Field focusable description={t("platform.none")} />}
        {games.length > 0 && (
          <>
            <Field
              focusable
              label={tn("games.count", games.length)}
              description={sizeText(size)}
              {...tappable}
              onActivate={() => openGamesOf(system)}
            >
              <FaChevronRight />
            </Field>
            <Field label={t("platform.remove")} description={t("platform.remove_help")}>
              <DialogButton onClick={removeGames}>{t("library.remove")}</DialogButton>
            </Field>
          </>
        )}
      </DialogControlsSection>
    </SubPage>
  );
}

const missing = (e: Emulator): CliError => ({ code: "emulator_missing", params: { emulator: e.id }, message: "" });
