import { ButtonItem, Field, PanelSection, PanelSectionRow, Router } from "@decky/ui";
import { useEffect, useState } from "react";
import { errorText, t } from "./i18n";
import * as cli from "./cli";
import { emulatorRoute, gameRoute, GAMES, open, openImport, openReview, PLATFORMS } from "./navigation";
import { armcadeGame, Shortcut } from "./steam";
import { emulatorUpdates, Update } from "./updates";
import { loadStatus, Status } from "./status";

// The quick access panel: a one-line status that opens Games (what to fix is on top), and the shortcuts into the
// full page.
export function StatusPanel() {
  const [status, setStatus] = useState<Status | undefined>();
  const [playing, setPlaying] = useState<Shortcut | undefined>();
  const [updates, setUpdates] = useState<Update[]>([]);
  useEffect(() => {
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

  let summary: string | undefined;
  if (status && !status.ok) summary = errorText(status.error);
  if (status?.ok) {
    const { systems, device } = status.doctor;
    const count = systems.reduce((n, s) => n + s.problems.length, device.length);
    summary = count === 0 ? t("status.ready") : t("status.to_fix", { count });
  }

  return (
    <>
      <PanelSection title={t("status.title")} spinner={status === undefined}>
        {playing && (
          <PanelSectionRow>
            <ButtonItem layout="below" onClick={() => open(gameRoute(playing.appid))}>
              {t("game.this", { name: playing.name })}
            </ButtonItem>
          </PanelSectionRow>
        )}
        <PanelSectionRow>
          <Field focusable label={summary} onActivate={() => open(GAMES)} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem layout="below" disabled={!status?.ok} onClick={openImport}>
            {t("import.title")}
          </ButtonItem>
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem layout="below" disabled={!status?.ok} onClick={openReview}>
            {t("review.title")}
          </ButtonItem>
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem layout="below" onClick={() => open(PLATFORMS)}>
            {t("nav.open")}
          </ButtonItem>
        </PanelSectionRow>
      </PanelSection>
      {updates.length > 0 && (
        <PanelSection title={t("updates.title")}>
          {updates.map((u) => (
            <PanelSectionRow key={u.emulator}>
              <ButtonItem layout="below" onClick={() => open(emulatorRoute(u.adapter))}>
                {t("updates.one", { emulator: u.name, latest: u.latest })}
              </ButtonItem>
            </PanelSectionRow>
          ))}
        </PanelSection>
      )}
    </>
  );
}
