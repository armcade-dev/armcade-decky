import { PanelSection, Router } from "@decky/ui";
import { useEffect, useState } from "react";
import { FaGamepad, FaPlus } from "react-icons/fa";
import * as cli from "./cli";
import { useBuildsRunning } from "./common";
import { namesOf } from "./emulators";
import { installJob } from "./fixes";
import { ToneIcon } from "./icons";
import { errorText, nameOf, t, tn } from "./i18n";
import { useImportActivity } from "./Import";
import { useLibrary } from "./library";
import { gameRoute, open, openImport, platformRoute, PLATFORMS } from "./navigation";
import { Bar, oneLine, PanelRow } from "./PanelRow";
import { PlayingCard } from "./PlayingCard";
import { buildInUse, measured } from "./prepare";
import { stepText } from "./PrepareStatus";
import { summary } from "./problems";
import { useNamedPreparation, usePageActions } from "./running";
import { loadStatus, Status } from "./status";
import { armcadeGame, armcadeShortcuts, isArmcadeApp, Shortcut } from "./steam";
import { updateRows } from "./updateRows";
import { ArmcadeMarkIcon, EmulatorUpdateRow, PluginUpdateRow } from "./UpdateRow";
import { emulatorUpdates, Update, usePluginUpdate } from "./updates";
import { usePageReads } from "./usePageReads";

// What runs as the panel opens, which mounts it each time. `armcade`: a game of its or an emulator opened with none,
// while which none is updated, as the CLI does not check before replacing its files.
interface Running {
  armcade: boolean;
  game?: Shortcut;
}

function useRunningNow(): Running | undefined {
  const [running, setRunning] = useState<Running | undefined>(() =>
    Router.MainRunningApp ? undefined : { armcade: false },
  );
  useEffect(() => {
    const app = Router.MainRunningApp;
    if (!app) return;
    const appid = Number(app.appid);
    (async () => {
      const exe = await cli.cliPath();
      setRunning({ armcade: await isArmcadeApp(exe, appid), game: await armcadeGame(exe, appid) });
    })().catch((e) => {
      console.warn("Armcade: what runs", appid, e);
      setRunning({ armcade: true }); // not known: nothing is updated
    });
  }, []);
  return running;
}

// The quick access panel: the way into Armcade and adding games, and only while there is some, above them what goes on
// now (the game running, one being prepared) and below them what is pending (what stops games, updates).
export function StatusPanel() {
  const running = useRunningNow();
  const [status, setStatus] = useState<Status | undefined>();
  const [updates, setUpdates] = useState<Update[]>([]);
  const plugin = usePluginUpdate(); // whatever the status: a new release may be what fixes it
  const library = useLibrary();
  const importing = useImportActivity();
  const preparation = useNamedPreparation();
  const { jobs } = usePageActions();
  const emulators = status?.ok ? status.emulators : [];
  const names = namesOf(emulators);
  const found = updateRows(updates, emulators);
  // Read again once an update ends: it may be what stopped a game, and its row says it is done.
  const { reading } = usePageReads(
    async (take) => {
      const read = await loadStatus();
      take(() => setStatus(read));
    },
    useBuildsRunning(found.map((row) => row.build.id)),
  );
  useEffect(() => {
    if (status?.ok) emulatorUpdates().then(setUpdates);
  }, [status?.ok]);

  if (!running) return null; // for a blink: no row moves once drawn

  const games = library && !("code" in library) ? library.games : undefined;
  const failure = status && !status.ok ? status.error : library && "code" in library ? library : undefined;
  const known = !!failure || (!!status && !!games);
  const systems = new Set(games?.flatMap((g) => (g.game ? [g.game.system] : [])));
  const problems = status?.ok && games ? summary(status.doctor, [...systems]) : undefined;
  const held = buildInUse(preparation);
  // With a game running, only the updates already under way; the others are counted.
  const underWay = (build: string) =>
    build !== held && !!jobs[installJob({ build, buildMissing: true, cores: [] }).running];
  const rows = running.armcade ? found.filter((row) => row.done || underWay(row.build.id)) : found;
  const later = found.length - rows.length;
  const stopped = !running.armcade && !failure && problems?.count ? problems : undefined;

  const first = known && games?.length === 0;
  const add = (!running.armcade || importing) && (
    <PanelRow
      icon={<FaPlus />}
      title={t(first ? "add.first" : "add.title")}
      detail={<div style={oneLine}>{importing ?? t("add.from")}</div>}
      onActivate={openImport}
    />
  );
  let about = "\u00a0"; // its line is kept while it is read
  if (later > 0) about = tn("updates.on_quit", later);
  else if (first) about = t("status.no_games");
  else if (games)
    about = [tn("games.count", games.length), ...(problems?.count === 0 ? [t("status.all_ready")] : [])].join(" · ");

  return (
    <>
      {running.game && (
        <PanelSection title={t("game.playing")}>
          <PlayingCard game={running.game} />
        </PanelSection>
      )}
      {preparation && (
        <PanelSection title={t("status.in_progress")}>
          <PanelRow
            icon={<FaGamepad />}
            title={preparation.name}
            detail={
              <>
                {stepText(preparation)}
                <Bar progress={measured(preparation) ? preparation.progress : 0} percent={false} />
              </>
            }
            onActivate={() => openGameAt(preparation.path)}
          />
        </PanelSection>
      )}
      <PanelSection>
        {first && add}
        <PanelRow icon={<ArmcadeMarkIcon />} title={t("nav.open")} detail={about} onActivate={() => open(PLATFORMS)} />
        {!first && add}
      </PanelSection>
      {known && (failure || stopped || plugin || rows.length > 0) && (
        <PanelSection title={t("status.pending")}>
          {failure && <ProblemRow title={errorText(failure)} />}
          {stopped && <StoppedRow problems={stopped} names={names} />}
          {plugin && <PluginUpdateRow update={plugin} />}
          {rows.map((row) => (
            <EmulatorUpdateRow
              key={row.build.id}
              row={row}
              waiting={row.build.id === held}
              reading={reading}
              names={names}
            />
          ))}
        </PanelSection>
      )}
    </>
  );
}

// The game's page, where it is cancelled.
async function openGameAt(path: string) {
  const shortcut = (await armcadeShortcuts(await cli.cliPath())).find((s) => s.path === path);
  open(shortcut ? gameRoute(shortcut.appid) : PLATFORMS);
}

const ProblemRow = ({ title, detail, to = PLATFORMS }: { title: string; detail?: string; to?: string }) => (
  <PanelRow icon={<ToneIcon tone="warn" />} title={title} detail={detail} onActivate={() => open(to)} />
);

// What stops games: what it is when it is one thing, else how many and where. It opens where they are fixed.
function StoppedRow({ problems, names }: { problems: ReturnType<typeof summary>; names: Record<string, string> }) {
  const { count, system, device, platforms, problem } = problems;
  const counted = tn("state.problems", count);
  const where = system ? nameOf("system", system) : device ? t("status.device") : undefined;
  let detail: string | undefined;
  if (problem) detail = errorText(problem, names);
  else if (where) detail = counted;
  else if (platforms) detail = t("status.on_platforms", { count: platforms });
  return <ProblemRow title={where ?? counted} detail={detail} to={system && platformRoute(system)} />;
}
