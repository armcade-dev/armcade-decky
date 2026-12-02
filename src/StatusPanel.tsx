import { ButtonItem, Field, PanelSection, PanelSectionRow, Router } from "@decky/ui";
import { useEffect, useState } from "react";
import { ToneIcon } from "./icons";
import { errorText, t } from "./i18n";
import * as cli from "./cli";
import { emulatorRoute, gameRoute, open, openImport, openReview, PLATFORMS } from "./navigation";
import { armcadeGame, armcadeShortcuts, Shortcut } from "./steam";
import { emulatorUpdates, Update } from "./updates";
import { loadStatus, Status } from "./status";

// The quick access panel, in the order of the full page: a one-line status that opens Platforms (where what stops
// games is), the two things done with games, emulator updates, and the way into the full page.
export function StatusPanel() {
  const [status, setStatus] = useState<Status | undefined>();
  const [playing, setPlaying] = useState<Shortcut | undefined>();
  const [updates, setUpdates] = useState<Update[]>([]);
  const [games, setGames] = useState<number | undefined>();
  useEffect(() => {
    loadStatus().then((status) => {
      setStatus(status);
      if (status.ok) emulatorUpdates().then(setUpdates);
    });
    cli
      .cliPath()
      .then(armcadeShortcuts)
      .then((list) => setGames(list.length));
    // The game running now, when it is one of Armcade's: its settings apply from its next start.
    const running = Router.MainRunningApp;
    if (running)
      cli
        .cliPath()
        .then((exe) => armcadeGame(exe, Number(running.appid)))
        .then(setPlaying);
  }, []);

  let summary: string | undefined;
  let ready = false;
  if (status && !status.ok) summary = errorText(status.error);
  if (status?.ok) {
    const { systems, device } = status.doctor;
    const count = systems.reduce((n, s) => n + s.problems.length, device.length);
    ready = count === 0;
    summary = ready ? t("status.ready") : t("status.to_fix", { count });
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
          <Field
            focusable
            icon={status && <ToneIcon tone={ready ? "ok" : "warn"} />}
            label={summary}
            description={games === undefined ? undefined : t("platform.games", { count: games })}
            onActivate={() => open(PLATFORMS)}
          />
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
      <PanelSection title={t("nav.games")}>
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
      </PanelSection>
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
