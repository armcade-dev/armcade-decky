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
  findScopeDetailsByVar,
  Focusable,
  Navigation,
  ProgressBar,
} from "@decky/ui";
import { routerHook } from "@decky/api";
import { Component, useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { FaTrophy } from "react-icons/fa";
import * as cli from "./cli";
import { t, tn } from "./i18n";
import { bright, caps, dim, RaSection, StoryBar, useRaShow } from "./RaGame";
import { BLUE } from "./styles";
import { earnedPoints, progressPercent, raSection, shownPercent } from "./raView";
import { achievementsRoute, gameRoute } from "./routes";
import { armcadeGame } from "./steam";
import { mediaSectionName } from "./steamModules";

const APP_PAGE = "/library/app/:appid";
const KEY = "armcade-retroachievements";
// Steam's "Your Stuff" tab, by the end of its id, which the language does not change.
const YOUR_STUFF_TAB = '[role="tab"][id$="YourStuff"]';
const sectionId = (appid: number) => `armcade-ra-${appid}`;
// The app whose "Your Stuff" section is to be shown once the tab, just selected, draws it.
let revealOnMount: number | undefined;

// Scrolls to a section and gives it the focus.
function reveal(section: HTMLElement) {
  section.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
  section.scrollIntoView({ block: "start", behavior: "smooth" });
}

// A quiet line under the header, in Steam's label and value pairs: 🏆, the story (STORY 1 of 2 and a thin bar of its
// steps) when there is one, else the achievements' bar, then "20 / 89 · 90 pts" (the percent when the list, and so
// the points earned, is not known); signed out, the set's size. Full figures are one press away: A or a tap opens
// Steam's "Your Stuff" tab on the RetroAchievements section; should Steam's tabs change, the list, or the game's page
// in Armcade when the list is not known. Nothing for a file without achievements to show:
// Armcade's page of the game says why.
function RaStrip({ appid, path }: { appid: number; path: string }) {
  const show = useRaShow(path, appid);
  const [focused, setFocused] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const section = show && !("code" in show) ? raSection(show) : undefined;
  if (section?.kind !== "game") return null;
  const { game, progress, story } = section;
  const achievements = show && !("code" in show) && show.achievements?.length ? show.achievements : undefined;
  const lit = focused ? bright : { color: "#dcdedf" };
  const bar: CSSProperties = { flex: "0 1 30vw", display: "flex", minWidth: "80px" };
  const numbers = progress && (
    <span style={{ ...dim, marginLeft: "auto", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
      <span style={{ ...lit, fontWeight: 500 }}>{progress.unlocked}</span> / {game.achievements} ·{" "}
      {achievements
        ? tn("ra.points", earnedPoints(achievements))
        : t("ra.percent", { percent: shownPercent(game, progress) })}
    </span>
  );
  const open = () => {
    const doc = row.current?.ownerDocument;
    const tab = doc?.querySelector<HTMLElement>(YOUR_STUFF_TAB);
    if (!doc || !tab) return Navigation.Navigate(achievements ? achievementsRoute(appid) : gameRoute(appid));
    const section = doc.getElementById(sectionId(appid));
    if (section) return reveal(section); // the tab is already open
    revealOnMount = appid;
    tab.click();
  };
  return (
    <Focusable
      ref={row}
      onActivate={open}
      onClick={open} // a tap: onActivate is the gamepad's A only
      onGamepadFocus={() => setFocused(true)}
      onGamepadBlur={() => setFocused(false)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: "10px",
        padding: "10px 2.8vw 2px",
        fontSize: "13px",
        lineHeight: "20px",
        background: focused ? "rgba(255, 255, 255, 0.08)" : "transparent",
        position: "relative", // above the canvas Steam draws its header with, which would take the taps
        zIndex: 1,
      }}
    >
      <FaTrophy size={12} style={{ color: focused ? BLUE : dim.color, flexShrink: 0 }} />
      {progress && story ? (
        <>
          <span style={{ ...dim, ...caps, fontSize: "12px", letterSpacing: "0.08em", whiteSpace: "nowrap" }}>
            {t("ra.story")}
          </span>
          <span style={{ ...lit, fontSize: "15px", fontWeight: 500, whiteSpace: "nowrap" }}>
            {t("ra.story_count", { unlocked: story.unlocked, total: story.total })}
          </span>
          <div style={bar}>
            <StoryBar story={story} achievements={achievements} thin />
          </div>
          {numbers}
        </>
      ) : progress ? (
        <>
          <div style={bar}>
            <div style={{ flex: 1 }}>
              <ProgressBar nProgress={progressPercent(game, progress)} />
            </div>
          </div>
          {numbers}
        </>
      ) : (
        <span style={{ ...dim }}>{tn("ra.set", game.achievements, { points: game.points })}</span>
      )}
    </Focusable>
  );
}

// The game file of an app, once it is known to be one of Armcade's games; undefined for any other app.
function useArmcadePath(appid: number): string | undefined {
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
  return path;
}

function RaOverview({ appid }: { appid: number }) {
  const path = useArmcadePath(appid);
  return path ? <RaStrip appid={appid} path={path} /> : null;
}

// The section in Steam's "Your Stuff" tab, where a Steam game has its achievements.
// Shown by the strip when it asked for it.
function RaStuff({ appid }: { appid: number }) {
  const path = useArmcadePath(appid);
  const section = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (revealOnMount !== appid || !section.current) return;
    revealOnMount = undefined;
    reveal(section.current);
  }, [appid, path]);
  return path ? (
    <div id={sectionId(appid)} ref={section}>
      <RaSection appid={appid} path={path} onSteam />
    </div>
  ) : null;
}

// Whatever fails in what Armcade adds takes it away, not Steam's page.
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

// Steam's "Your Stuff" tab is drawn by a component no patch reaches (inside the class above), from sections it
// reads off their modules at each render. Its media section (screenshots), there for every app, is a memo whose
// inner component can be swapped and given the RetroAchievements section first. Returns what puts Steam's back.
const MEDIA_SECTION = "#AppDetails_SectionTitle_Screenshots";
const isMemo = (e: any) => !!e?.$$typeof && typeof e.type === "function";

function mediaSection(): any {
  // Decky 4 only, for a Steam built as ES modules: named by the function that draws the tab, in the same module.
  if (typeof findScopeDetailsByVar === "function") {
    const [scope, tab] = findScopeDetailsByVar((e: any) => mediaSectionName(e) !== undefined) ?? [];
    const media = scope?.[mediaSectionName(tab) ?? ""];
    if (isMemo(media)) return media;
  }
  // Steam's webpack modules: found by its module's source, which names its strings.
  if (!window.webpackChunksteamui) return undefined;
  let require: any;
  window.webpackChunksteamui.push([[Symbol("armcade")], {}, (r: any) => (require = r)]);
  const id = Object.keys(require.m).find((key) => String(require.m[key]).includes(MEDIA_SECTION));
  return id === undefined ? undefined : Object.values(require(id)).find(isMemo);
}

function patchYourStuff(): () => void {
  try {
    const media = mediaSection();
    if (!media) throw new Error("Steam's media section not found");
    const Media = media.type;
    media.type = (props: any) => (
      <>
        {typeof props?.overview?.appid === "number" && (
          <Contained>
            <RaStuff key={props.overview.appid} appid={props.overview.appid} />
          </Contained>
        )}
        <Media {...props} />
      </>
    );
    return () => {
      media.type = Media;
    };
  } catch (e) {
    console.warn("Armcade: no RetroAchievements in Steam's Your Stuff", e);
    return () => {};
  }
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
  const unpatchYourStuff = patchYourStuff();
  return () => {
    unpatchYourStuff();
    routerHook.removePatch(APP_PAGE, patch);
  };
}
