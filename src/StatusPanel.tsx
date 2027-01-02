import { Field, PanelSection, PanelSectionRow, Router } from "@decky/ui";
import { useEffect, useState } from "react";
import { FaChevronRight, FaGamepad, FaPlus } from "react-icons/fa";
import { namesOf } from "./emulators";
import { ArmcadeIcon, Cover, ToneIcon } from "./icons";
import { errorText, nameOf, t, tn } from "./i18n";
import { tappable, useBuildsRunning } from "./common";
import * as cli from "./cli";
import { useLibrary } from "./library";
import { gameRoute, open, openImport, platformRoute, PLATFORMS } from "./navigation";
import { summary } from "./problems";
import { armcadeGame, isArmcadeApp, Shortcut } from "./steam";
import { updateRows } from "./updateRows";
import { EmulatorUpdateRow, PluginUpdateRow } from "./UpdateRow";
import { emulatorUpdates, Update, usePluginUpdate } from "./updates";
import { loadStatus, Status } from "./status";
import { usePageReads } from "./usePageReads";

// The quick access panel: a one-line status that opens what stops games (its platform, or Platforms) and, right
// under it, adding games; then the updates, each taken in its row, and the way into the full page.
export function StatusPanel() {
  const [status, setStatus] = useState<Status | undefined>();
  const [playing, setPlaying] = useState<Shortcut | undefined>();
  const [inUse, setInUse] = useState(!!Router.MainRunningApp); // until it is known to be another's
  const [updates, setUpdates] = useState<Update[]>([]);
  const plugin = usePluginUpdate(); // whatever the status: a new release may be what fixes it
  const library = useLibrary();
  const emulators = status?.ok ? status.emulators : [];
  const rows = updateRows(updates, emulators);
  // Read again once an update ends: it may be what stopped a game, and its row says it is done.
  const { reading } = usePageReads(
    async (take) => {
      const read = await loadStatus();
      take(() => setStatus(read));
    },
    useBuildsRunning(rows.map((row) => row.build.id)),
  );
  useEffect(() => {
    if (status?.ok) emulatorUpdates().then(setUpdates);
  }, [status?.ok]);
  useEffect(() => {
    // The game running now, when it is one of Armcade's: its settings apply from its next start.
    const running = Router.MainRunningApp;
    if (!running) return;
    const appid = Number(running.appid);
    cli.cliPath().then((exe) => {
      isArmcadeApp(exe, appid).then(setInUse);
      armcadeGame(exe, appid).then(setPlaying);
    });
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
            <Field
              focusable
              icon={<Cover appid={playing.appid} width={32} fallback={<FaGamepad />} />}
              label={playing.name}
              description={t("game.playing")}
              {...tappable}
              onActivate={() => open(gameRoute(playing.appid))}
            >
              <FaChevronRight />
            </Field>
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
          >
            <FaChevronRight />
          </Field>
        </PanelSectionRow>
        <PanelSectionRow>
          <Field
            focusable
            disabled={!status?.ok}
            icon={<FaPlus />}
            label={t("add.title")}
            description={t("add.from")}
            {...tappable}
            onActivate={status?.ok ? openImport : undefined}
          >
            <FaChevronRight />
          </Field>
        </PanelSectionRow>
      </PanelSection>
      {(plugin || rows.length > 0) && (
        <PanelSection title={t("updates.title")}>
          {plugin && <PluginUpdateRow update={plugin} />}
          {rows.map((row) => (
            <EmulatorUpdateRow
              key={row.build.id}
              row={row}
              inUse={inUse}
              reading={reading}
              names={namesOf(emulators)}
            />
          ))}
        </PanelSection>
      )}
      <PanelSection>
        <PanelSectionRow>
          <Field
            focusable
            icon={<ArmcadeIcon />}
            label={t("nav.open")}
            description={status?.ok && status.version}
            {...tappable}
            onActivate={() => open(PLATFORMS)}
          >
            <FaChevronRight />
          </Field>
        </PanelSectionRow>
      </PanelSection>
    </>
  );
}
