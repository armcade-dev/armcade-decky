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
import type { CliError, Doctor, Emulator, Envelope, SystemChoice } from "./cli";
import { ActionStatus, lines, LinkRow, Loading, SubPage, useActions, useRunning } from "./common";
import { configBuildIn, namesOf } from "./emulators";
import { CoreChoice } from "./Cores";
import { fixesFor, jobsOf } from "./fixes";
import { EmulatorIcon, PlatformIcon, State, ToneIcon } from "./icons";
import { errorText, nameOf, t, tn } from "./i18n";
import { platformCounts } from "./filter";
import { byMaker, inPlatformOrder } from "./platforms";
import { forgetLibrary, useLibrary } from "./library";
import { ADD_ROUTE, extrasRoute, GAMES, openGamesOf, platformRoute } from "./navigation";
import { UPDATES_DIR } from "./ExtrasReview";
import { Problems, problemsLoaded } from "./Problems";
import { countOptionalFiles, RunnerRow } from "./RunnerRow";
import { sizeText } from "./size";
import { useLoaded } from "./useLoaded";
import { usePageReads } from "./usePageReads";
import { usePending } from "./usePending";
import { useReturnFocus } from "./useReturnFocus";

// The platforms: for the ones with games, how many, what runs them and what stops them (the quick access panel's
// status opens here); then the ones without, which nothing is asked of. returnTo: the page just come back from.
export function PlatformsPage({ returnTo }: { returnTo?: string }) {
  const library = useLibrary();
  const [doctor, setDoctor] = useState<Doctor | CliError | undefined>();
  const [back] = useState(returnTo);
  const rows = useReturnFocus(library && doctor && back);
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
      <LinkRow
        key={system}
        to={platformRoute(system)}
        icon={<PlatformIcon system={system} />}
        label={nameOf("system", system)}
        description={lines([
          `${tn("games.count", count)} · ${emulatorOf(system)}`,
          ...problems.map((p) => errorText(p, names)),
        ])}
      >
        {problems.length === 0 ? (
          <State tone="ok">{t("state.ready")}</State>
        ) : (
          <State tone="warn">{tn("state.problems", problems.length)}</State>
        )}
      </LinkRow>
    );
  };
  // One section per maker; the platforms of no known maker in a last one.
  const makers = byMaker(counts.map(([system]) => system));
  return (
    <div ref={rows}>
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
            <LinkRow
              key={system}
              to={platformRoute(system)}
              icon={<PlatformIcon system={system} />}
              label={nameOf("system", system)}
              description={emulatorOf(system)}
            />
          ))}
        </DialogControlsSection>
      )}
    </div>
  );
}

// What runs a platform's games.
interface Runner {
  choice: SystemChoice;
  emulators: Emulator[];
  optionalFiles: number; // of what runs them, not added
  extrasDir?: string; // the folder its emulator reads updates and DLC from ("" unset); absent when it reads none
}

async function loadRunner(system: string): Promise<Runner | CliError> {
  const [systems, list] = await Promise.all([cli.systemsList(), cli.emulatorsList()]);
  if (!systems.ok) return systems.error;
  if (!list.ok) return list.error;
  const { emulators } = list.data;
  const choice = systems.data.systems.find((s) => s.system === system) ?? { system, choice: "default" as const };
  // Updates and DLC are the emulator's to read from a folder when it has that setting (Eden's `updates.dir`).
  const [specs, optionalFiles] = await Promise.all([
    choice.emulator ? cli.configSpecs(choice.emulator, null, null) : undefined,
    countOptionalFiles(choice.emulator, choice.core, emulators),
  ]);
  const extrasDir = specs?.ok ? specs.data.settings.find((s) => s.key === UPDATES_DIR)?.value : undefined;
  return { choice, emulators, optionalFiles, extrasDir };
}

// One platform: the emulator that runs its games, changed here, with what stops them and its fix, and the way to its
// page (its core's, for a frontend), where its settings are; then its games. returnTo: the page just come back from.
export function PlatformPage({ system, returnTo }: { system: string; returnTo?: string }) {
  const [state, setState] = useState<Runner | CliError | undefined>();
  const [back] = useState(returnTo);
  const [doctor, setDoctor] = useState<Envelope<Doctor> | undefined>(); // it takes longer: the page does not wait for it
  const problems = doctor?.ok ? doctor.data.systems.find((s) => s.system === system)?.problems : undefined;
  const emulators = state && !("code" in state) ? state.emulators : [];
  const fixes = problems && state && !("code" in state) ? fixesFor(problems, emulators) : [];
  const fixing = useRunning(fixes.flatMap(({ fix }) => jobsOf(fix, configBuildIn(emulators))));
  const { reading, refresh } = usePageReads(async (take) => {
    await Promise.all([
      loadRunner(system).then((r) => take(() => setState(r))),
      cli.doctor().then((r) => take(() => setDoctor(r))),
    ]);
  }, fixing);
  const actions = useActions("platforms", refresh);
  // Another emulator or core has other problems: the ones shown are not fixed meanwhile.
  const { pending: choosing, track } = usePending();
  const choose = (emulator: string, core?: string | null) =>
    track(actions.act(() => cli.systemsUse(system, emulator, core)));
  const library = useLibrary();
  const { onLoaded, isLoaded } = useLoaded();
  const settled = !!doctor && !!library && problemsLoaded(fixes, isLoaded);
  const title = nameOf("system", system);

  if (state === undefined) return <SubPage title={title}>{<Loading />}</SubPage>;
  if ("code" in state) return <SubPage title={title}>{<Field focusable description={errorText(state)} />}</SubPage>;

  const names = namesOf(state.emulators);
  const choices = state.emulators.filter((e) => e.systems.includes(system));
  const current = choices.find((e) => e.id === state.choice.emulator);
  const games = library && !("code" in library) ? library.games.filter((g) => g.game?.system === system) : [];
  const size = games.reduce((n, g) => n + (g.game?.size ?? 0), 0);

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
    <SubPage title={title} returnTo={back} settled={settled}>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("system.emulator")}</DialogControlsSectionHeader>
        {current && choices.length === 1 && <Field focusable icon={icon} label={current.name} description={version} />}
        {current && choices.length > 1 && (
          <DropdownItem
            icon={icon}
            label={current.name}
            menuLabel={t("system.emulator")}
            description={version}
            disabled={fixing}
            rgOptions={choices.map((e) => ({
              data: e.id,
              label: e.installed ? e.name : `${e.name} · ${t("system.not_installed")}`,
            }))}
            selectedOption={current.id}
            onChange={(o) => choose(o.data)}
          />
        )}
        {current?.cores && state.choice.core && (
          <CoreChoice
            emulator={current}
            system={system}
            selected={state.choice.core}
            busy={fixing}
            onChange={(core) => choose(current.id, core)}
          />
        )}
        <ActionStatus actions={actions} names={names} />
        {!doctor && <Loading />}
        <Problems fixes={fixes} emulators={state.emulators} busy={fixing || reading || choosing} onLoaded={onLoaded} />
        {doctor && !doctor.ok && (
          <Field focusable icon={<ToneIcon tone="warn" />} description={errorText(doctor.error, names)} />
        )}
        <RunnerRow
          build={state.choice.emulator}
          core={state.choice.core}
          emulators={state.emulators}
          optionalFiles={state.optionalFiles}
        />
      </DialogControlsSection>
      {current?.installed && state.extrasDir !== undefined && (
        <DialogControlsSection>
          <DialogControlsSectionHeader>{t("game.extras")}</DialogControlsSectionHeader>
          <LinkRow to={extrasRoute(system)} label={t("extras.add")} description={state.extrasDir || t("extras.help")}>
            <FaChevronRight />
          </LinkRow>
        </DialogControlsSection>
      )}
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("nav.games")}</DialogControlsSectionHeader>
        {library === undefined && <Loading />}
        {library && games.length === 0 && <Field focusable description={t("platform.none")} />}
        {games.length > 0 && (
          <>
            <LinkRow
              to={GAMES}
              label={tn("games.count", games.length)}
              description={sizeText(size)}
              onActivate={() => openGamesOf(system)}
            >
              <FaChevronRight />
            </LinkRow>
            <Field label={t("platform.remove")} description={t("platform.remove_help")}>
              <DialogButton onClick={removeGames}>{t("library.remove")}</DialogButton>
            </Field>
          </>
        )}
      </DialogControlsSection>
    </SubPage>
  );
}
