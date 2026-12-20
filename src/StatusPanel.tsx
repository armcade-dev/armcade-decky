import { ButtonItem, Field, PanelSection, PanelSectionRow, Router } from "@decky/ui";
import { useEffect, useState } from "react";
import { ToneIcon } from "./icons";
import { errorText, nameOf, t, tn } from "./i18n";
import { tappable } from "./common";
import * as cli from "./cli";
import { useLibrary } from "./library";
import { emulatorRoute, gameRoute, open, openImport, platformRoute, PLATFORMS } from "./navigation";
import { summary } from "./problems";
import { armcadeGame, Shortcut } from "./steam";
import { canInstallPlugin, emulatorUpdates, installPluginUpdate, pluginUpdate, Update } from "./updates";
import type { PluginUpdate } from "./pluginUpdate";
import { loadStatus, Status } from "./status";

// The quick access panel: a one-line status that opens what stops games (its platform, or Platforms) and, right
// under it, adding games; then emulator updates and the way into the full page.
export function StatusPanel() {
  const [status, setStatus] = useState<Status | undefined>();
  const [playing, setPlaying] = useState<Shortcut | undefined>();
  const [updates, setUpdates] = useState<Update[]>([]);
  const [plugin, setPlugin] = useState<PluginUpdate | undefined>();
  const library = useLibrary();
  useEffect(() => {
    // Whatever the status: a new release may be what fixes it.
    if (canInstallPlugin()) pluginUpdate().then(setPlugin);
    loadStatus().then((status) => {
      setStatus(status);
      if (status.ok) emulatorUpdates().then(setUpdates);
    });
    // The game running now, when it is one of Armcade's: its settings apply from its next start.
    const running = Router.MainRunningApp;
    if (running)
      cli
        .cliPath()
        .then((exe) => armcadeGame(exe, Number(running.appid)))
        .then(setPlaying);
  }, []);

  const games = library && !("code" in library) ? library.games : undefined;
  let line: string | undefined;
  let ready = false;
  let fix = PLATFORMS; // where the status opens
  if (status && !status.ok) line = errorText(status.error);
  else if (library && "code" in library) line = errorText(library);
  else if (status?.ok && games) {
    const found = summary(status.doctor, [...new Set(games.flatMap((g) => (g.game ? [g.game.system] : [])))]);
    const where = found.system
      ? nameOf("system", found.system)
      : found.device
        ? t("status.on_device")
        : found.platforms && t("status.on_platforms", { count: found.platforms });
    ready = found.count === 0;
    line = ready
      ? t("status.ready")
      : where
        ? tn("status.problems_on", found.count, { where })
        : tn("state.problems", found.count);
    if (found.system) fix = platformRoute(found.system);
  }

  return (
    <>
      <PanelSection title={t("status.title")} spinner={line === undefined}>
        {playing && (
          <PanelSectionRow>
            <ButtonItem layout="below" onClick={() => open(gameRoute(playing.appid))}>
              {t("game.this", { name: playing.name })}
            </ButtonItem>
          </PanelSectionRow>
        )}
        <PanelSectionRow>
          <Field
            focusable
            icon={line !== undefined && <ToneIcon tone={ready ? "ok" : "warn"} />}
            label={line}
            description={games && tn("games.count", games.length)}
            {...tappable}
            onActivate={() => open(fix)}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem layout="below" disabled={!status?.ok} onClick={openImport}>
            {t("add.title")}
          </ButtonItem>
        </PanelSectionRow>
      </PanelSection>
      {(plugin || updates.length > 0) && (
        <PanelSection title={t("updates.title")}>
          {plugin && (
            <PanelSectionRow>
              <ButtonItem layout="below" onClick={() => installPluginUpdate(plugin).then(() => setPlugin(undefined))}>
                {t("updates.one", { emulator: "Armcade", latest: `v${plugin.version}` })}
              </ButtonItem>
            </PanelSectionRow>
          )}
          {updates.map((u) => (
            <PanelSectionRow key={u.emulator}>
              <ButtonItem layout="below" onClick={() => open(emulatorRoute(u.adapter))}>
                {t("updates.one", { emulator: u.name, latest: u.latest })}
              </ButtonItem>
            </PanelSectionRow>
          ))}
        </PanelSection>
      )}
      <PanelSection>
        <PanelSectionRow>
          <ButtonItem layout="below" onClick={() => open(PLATFORMS)}>
            {t("nav.open")}
          </ButtonItem>
        </PanelSectionRow>
        {status?.ok && (
          <PanelSectionRow>
            <Field description={`Armcade ${status.version}`} />
          </PanelSectionRow>
        )}
      </PanelSection>
    </>
  );
}
