import { PanelSection } from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import { FaGamepad, FaPlus } from "react-icons/fa";
import * as cli from "./cli";
import { useBuildsRunning } from "./common";
import { namesOf } from "./emulators";
import { ToneIcon } from "./icons";
import { errorText, nameOf, t, tn } from "./i18n";
import { useImportActivity } from "./Import";
import { useLibrary } from "./library";
import { gameRoute, open, openImport, platformRoute, PLATFORMS } from "./navigation";
import { Bar, PanelRow } from "./PanelRow";
import { panelView } from "./panelView";
import { PlayingCard } from "./PlayingCard";
import { buildInUse } from "./prepare";
import { stepText } from "./PrepareStatus";
import { summary } from "./problems";
import { useNamedPreparation, usePageActions } from "./running";
import { useRunningApp } from "./runningApp";
import { loadStatus, Status } from "./status";
import { shortcutAt } from "./steam";
import { oneLine } from "./styles";
import { updateRows } from "./updateRows";
import { ArmcadeMarkIcon, EmulatorUpdateRow, PluginUpdateRow, updateJob } from "./UpdateRow";
import { emulatorUpdates, Update, usePluginUpdate } from "./updates";
import { useKeptFocus } from "./useKeptFocus";
import { usePageReads } from "./usePageReads";

// The quick access panel: the way into Armcade and adding games, and only while there is some, above them what goes on
// now (the game running, one being prepared) and below them what is pending (what stops games, updates).
export function StatusPanel() {
  const running = useRunningApp();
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

  const kept = useRef(new Set<string>()).current;
  const focus = useKeptFocus();

  if (!running) return null; // for a blink

  const games = library && !("code" in library) ? library.games : undefined;
  const systems = new Set(games?.flatMap((g) => (g.game ? [g.game.system] : [])));
  const problems = status?.ok && games ? summary(status.doctor, [...systems]) : undefined;
  const preparedWith = buildInUse(preparation);
  const underWay = new Set(
    found.map((row) => row.build.id).filter((build) => build !== preparedWith && jobs[updateJob(build).running]),
  );
  underWay.forEach((build) => kept.add(build));
  const playing = running.armcade;
  const { loaded, failure, first, offersAdd, stopped, rows, later } = panelView({
    playing,
    importing: !!importing,
    status,
    library,
    problems,
    updates: found,
    underWay,
    kept,
  });

  const add = offersAdd && (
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
                <Bar progress={preparation.progress} percent={false} />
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
      {loaded && (failure || stopped || plugin || rows.length > 0) && (
        <PanelSection title={t("status.pending")}>
          <div {...focus.props}>
            {failure && <ProblemRow title={errorText(failure)} />}
            {stopped && <StoppedRow problems={stopped} names={names} />}
            {plugin && <PluginUpdateRow update={plugin} />}
            {rows.map((row) => (
              <EmulatorUpdateRow
                key={row.build.id}
                row={row}
                prepared={row.build.id === preparedWith}
                playing={playing}
                reading={reading}
                names={names}
              />
            ))}
          </div>
        </PanelSection>
      )}
    </>
  );
}

// The game's page, where it is cancelled.
async function openGameAt(path: string) {
  const shortcut = await cli
    .cliPath()
    .then((exe) => shortcutAt(exe, path))
    .catch((e) => console.warn("Armcade: the page of", path, e));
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
