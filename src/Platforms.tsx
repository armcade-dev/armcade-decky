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
import { useEffect, useState } from "react";
import * as cli from "./cli";
import type { CliError, Doctor, Emulator, SystemChoice } from "./cli";
import { ActionStatus, lines, Loading, SubPage, useActions } from "./common";
import { namesOf, programs } from "./emulators";
import { EmulatorIcon, PlatformIcon, State } from "./icons";
import { errorText, nameOf, t } from "./i18n";
import { platformCounts } from "./filter";
import { byMaker, inPlatformOrder } from "./platformOrder";
import { forgetLibrary, useLibrary } from "./library";
import { emulatorRoute, openGamesOf, platformRoute } from "./navigation";

// The platforms that have games: how many, what runs them and what stops them (the quick access panel's status
// opens here). A platform is not set up: it appears when its games are imported.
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
  const without = order.filter((s) => !counts.some(([system]) => system === s)).map((s) => nameOf("system", s));
  const row = (system: string) => {
    const count = counts.find(([s]) => s === system)![1];
    const status = doctor.systems.find((s) => s.system === system);
    const emulator = status?.emulator ? (names[status.emulator] ?? status.emulator) : t("system.no_emulator");
    const problems = status?.problems ?? [];
    return (
      <Field
        key={system}
        focusable
        icon={<PlatformIcon system={system} />}
        label={nameOf("system", system)}
        description={lines([
          `${t("platform.games", { count })} · ${emulator}`,
          ...problems.map((p) => errorText(p, names)),
        ])}
        onActivate={() => Navigation.Navigate(platformRoute(system))}
      >
        {problems.length === 0 ? (
          <State tone="ok">{t("status.ready")}</State>
        ) : (
          <State tone="warn">{t("status.to_fix", { count: problems.length })}</State>
        )}
      </Field>
    );
  };
  // One section per maker; the platforms of no known maker in a last one.
  const makers = byMaker(counts.map(([system]) => system));
  return (
    <>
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
      {counts.length === 0 && <Field focusable description={t("platform.none")} />}
      {counts.length > 0 && without.length > 0 && (
        <Field focusable description={t("platform.others", { systems: without })} />
      )}
    </>
  );
}

interface State {
  choice: SystemChoice;
  emulators: Emulator[];
}

async function load(system: string): Promise<State | CliError> {
  const systems = await cli.systemsList();
  if (!systems.ok) return systems.error;
  const list = await cli.emulatorsList();
  if (!list.ok) return list.error;
  const choice = systems.data.systems.find((s) => s.system === system) ?? { system, choice: "default" as const };
  return { choice, emulators: list.data.emulators };
}

// One platform: which emulator runs its games (installing another from here), and its games. Settings and system
// files are the emulator's, a step away.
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
  const games = library && !("code" in library) ? library.games.filter((g) => g.game?.system === system) : [];

  const removeGames = () =>
    showModal(
      <ConfirmModal
        strTitle={t("platform.remove_title", { count: games.length, system: title })}
        strDescription={t("library.remove_text")}
        strOKButtonText={t("library.remove")}
        bDestructiveWarning
        onOK={() => {
          for (const g of games) SteamClient.Apps.RemoveShortcut(g.shortcut.appid);
          forgetLibrary();
        }}
      />,
    );

  return (
    <SubPage title={title}>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("platform.emulator", { system: title })}</DialogControlsSectionHeader>
        <Field focusable description={t("platform.emulator_help")} />
        {choices.length === 0 && (
          <Field
            focusable
            description={errorText({ code: "emulator_unsupported", params: { system }, message: "" }, names)}
          />
        )}
        {choices.map((e) => {
          const version = e.current ? t("system.version", { version: e.current.version }) : t("system.not_installed");
          return (
            <Field
              key={e.id}
              icon={<EmulatorIcon name={e.name} icon={e.current?.icon} />}
              label={e.name}
              description={version}
            >
              <Focusable style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                {e.id === current?.id && <State tone={e.installed ? "ok" : "warn"}>{t("platform.default")}</State>}
                {!e.installed && (
                  <DialogButton
                    disabled={actions.busy}
                    onClick={() =>
                      actions.runJob(t("import.installing", { emulator: e.name }), (j) => cli.emulatorsInstall(j, e.id))
                    }
                  >
                    {t("system.install")}
                  </DialogButton>
                )}
                {e.id !== current?.id && (
                  <DialogButton disabled={actions.busy} onClick={() => actions.act(() => cli.systemsUse(system, e.id))}>
                    {t("platform.use")}
                  </DialogButton>
                )}
              </Focusable>
            </Field>
          );
        })}
        <ActionStatus actions={actions} names={names} />
      </DialogControlsSection>
      {program && (
        <DialogControlsSection>
          <DialogControlsSectionHeader>{t("platform.settings")}</DialogControlsSectionHeader>
          <Field label={program.name} description={t("platform.settings_help")}>
            <DialogButton onClick={() => Navigation.Navigate(emulatorRoute(program.adapter))}>
              {t("platform.open", { emulator: program.name })}
            </DialogButton>
          </Field>
        </DialogControlsSection>
      )}
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("nav.games")}</DialogControlsSectionHeader>
        {library === undefined && <Loading />}
        {library && (
          <Field label={t("platform.games", { count: games.length })}>
            <Focusable style={{ display: "flex", gap: "8px" }}>
              <DialogButton disabled={games.length === 0} onClick={() => openGamesOf(system)}>
                {t("platform.see_games")}
              </DialogButton>
              <DialogButton disabled={games.length === 0} onClick={removeGames}>
                {t("game.remove")}
              </DialogButton>
            </Focusable>
          </Field>
        )}
      </DialogControlsSection>
    </SubPage>
  );
}
