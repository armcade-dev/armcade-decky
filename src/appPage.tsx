// A game's RetroAchievements on Steam's own page of its shortcut. Steam cannot be given achievements for a shortcut
// (they come from its servers), so a strip is put in the page's tree: the route's render gives the page's component,
// whose render holds the overview's InnerContainer; the strip goes right after the header, above the play bar. The
// play bar and Steam's tabs are drawn by a class whose render cannot be patched past its first call, so the strip
// stays short enough to leave the play bar in view. Decky offers no API for it, as for Steam's game menu
// (contextMenu.tsx): a Steam update can move the tree, and then the strip is just not there and the page stays
// Steam's own.
import {
  afterPatch,
  appDetailsClasses,
  createReactTreePatcher,
  findInReactTree,
  Focusable,
  Navigation,
  ProgressBar,
} from "@decky/ui";
import { routerHook } from "@decky/api";
import { Component, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { FaTrophy } from "react-icons/fa";
import * as cli from "./cli";
import { t, tn } from "./i18n";
import { BLUE, bright, dim, useRaShow } from "./RaGame";
import { earnedPoints, progressPercent, raSection, shownPercent } from "./raView";
import { achievementsRoute, gameRoute } from "./routes";
import { armcadeGame } from "./steam";

const APP_PAGE = "/library/app/:appid";
const KEY = "armcade-retroachievements";

// 🏆 20 / 89, the bar, "22% · 90 / 713 pts" and the story's steps; signed out, the set's size. A opens the full
// list, or the game's page in Armcade when the list is not known. Nothing for a file without achievements to show:
// Armcade's page of the game says why.
function RaStrip({ appid, path }: { appid: number; path: string }) {
  const show = useRaShow(path, appid);
  const section = show && !("code" in show) ? raSection(show) : undefined;
  if (section?.kind !== "game") return null;
  const { game, progress, story } = section;
  const achievements = show && !("code" in show) && show.achievements?.length ? show.achievements : undefined;
  const points = achievements
    ? t("ra.earned_points", { earned: earnedPoints(achievements), points: game.points })
    : tn("ra.points", game.points);
  return (
    <Focusable
      onActivate={() => Navigation.Navigate(achievements ? achievementsRoute(appid) : gameRoute(appid))}
      style={{ display: "flex", alignItems: "center", gap: "16px", padding: "12px 2.8vw", fontSize: "16px" }}
    >
      <FaTrophy style={{ color: BLUE, flexShrink: 0 }} />
      {progress ? (
        <>
          <span style={{ ...bright, fontWeight: "bold", whiteSpace: "nowrap" }}>
            {progress.unlocked} <span style={dim}>/ {game.achievements}</span>
          </span>
          <div style={{ flex: 1, minWidth: "80px" }}>
            <ProgressBar nProgress={progressPercent(game, progress)} />
          </div>
          <span style={{ ...dim, whiteSpace: "nowrap" }}>
            {t("ra.percent", { percent: shownPercent(game, progress) })} · {points}
          </span>
          {story && (
            <span style={{ ...dim, whiteSpace: "nowrap" }}>
              {t("ra.story")} {t("ra.story_count", { unlocked: story.unlocked, total: story.total })}
            </span>
          )}
        </>
      ) : (
        <span style={bright}>{tn("ra.set", game.achievements, { points: game.points })}</span>
      )}
    </Focusable>
  );
}

// The strip, once the app is known to be one of Armcade's games; nothing for any other app.
function RaOverview({ appid }: { appid: number }) {
  const [path, setPath] = useState<string>();
  useEffect(() => {
    let live = true;
    cli
      .cliPath()
      .then((exe) => armcadeGame(exe, appid))
      .then((game) => live && setPath(game?.path))
      .catch((e) => console.warn("Armcade: is app", appid, "an Armcade game", e));
    return () => {
      live = false;
    };
  }, [appid]);
  return path ? <RaStrip appid={appid} path={path} /> : null;
}

// Whatever fails in the strip takes the strip away, not Steam's page.
class Contained extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    console.warn("Armcade: RetroAchievements on Steam's game page", e);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

// Steam's class for the overview's container, or undefined when an update renamed it.
function innerContainer(): string | undefined {
  const name = appDetailsClasses?.InnerContainer;
  return typeof name === "string" && name ? name : undefined;
}

// Runs inside Steam's render: anything unexpected leaves the page as Steam drew it.
function withStrip(_: unknown, page: any) {
  try {
    const name = innerContainer();
    if (!name) return page;
    const container = findInReactTree(
      page,
      (x: any) =>
        Array.isArray(x?.props?.children) &&
        typeof x?.props?.className === "string" &&
        x.props.className.split(" ").includes(name),
    );
    const appid = findInReactTree(page, (x: any) => typeof x?.props?.overview?.appid === "number")?.props.overview
      .appid;
    if (container && typeof appid === "number" && !container.props.children.some((c: any) => c?.key === KEY)) {
      container.props.children.splice(
        1,
        0,
        <Contained key={KEY}>
          <RaOverview key={appid} appid={appid} />
        </Contained>,
      );
    }
  } catch (e) {
    console.warn("Armcade: no RetroAchievements on Steam's game page", e);
  }
  return page;
}

// Patches the page; returns what undoes it.
export function patchAppPage(): () => void {
  // One patcher for the plugin's life: its cache keeps the page's patched type, and so the page, from run to run.
  const toPage = (tree: any) => findInReactTree(tree, (x: any) => x?.props?.children?.props?.overview)?.props?.children;
  const patcher = createReactTreePatcher([toPage], withStrip, "Armcade");
  const patch = routerHook.addPatch(APP_PAGE, (route: any) => {
    try {
      const props = findInReactTree(route, (x: any) => x?.renderFunc);
      if (props) afterPatch(props, "renderFunc", patcher);
    } catch (e) {
      console.warn("Armcade: no RetroAchievements on Steam's game page", e);
    }
    return route;
  });
  return () => routerHook.removePatch(APP_PAGE, patch);
}
