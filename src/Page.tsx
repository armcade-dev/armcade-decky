import { ReactRouter, SidebarNavigation, SidebarNavigationPage } from "@decky/ui";
import { useEffect } from "react";
import { BsCpu, BsJoystick } from "react-icons/bs";
import { FaCog, FaGamepad, FaHdd, FaPlus, FaTrophy } from "react-icons/fa";
import { AchievementsPage } from "./Achievements";
import { AddGamesPage } from "./AddGames";
import { ArtworkPage } from "./ArtworkPage";
import { CorePage } from "./CorePage";
import { EmulatorPage, EmulatorsPage } from "./EmulatorsPage";
import { GamePage } from "./Game";
import { GamesPage } from "./Games";
import { t } from "./i18n";
import { refreshLibrary } from "./library";
import type { FollowedLink } from "./followedLinks";
import {
  ADD_ROUTE,
  arrive,
  EMULATORS,
  GAMES,
  PLATFORMS,
  RETROACHIEVEMENTS,
  returnedFrom,
  SETTINGS,
  STORAGE,
} from "./navigation";
import { PlatformPage, PlatformsPage } from "./PlatformsPage";
import { subPage } from "./routes";
import type { Sub } from "./routes";
import { RetroAchievementsPage } from "./RetroAchievements";
import { SettingsPage } from "./Settings";
import { SwitchExtrasPage } from "./SwitchExtras";
import { StoragePage } from "./Storage";

// back: the link just come back from, when it was on the page shown.
const sections = (back?: FollowedLink): SidebarNavigationPage[] => [
  { title: t("add.title"), icon: <FaPlus />, route: ADD_ROUTE, content: <AddGamesPage /> },
  { title: t("nav.platforms"), icon: <BsJoystick />, route: PLATFORMS, content: <PlatformsPage returnTo={back?.to} /> },
  { title: t("nav.emulators"), icon: <BsCpu />, route: EMULATORS, content: <EmulatorsPage returnTo={back?.to} /> },
  { title: t("nav.games"), icon: <FaGamepad />, route: GAMES, content: <GamesPage returnTo={back} /> },
  { title: t("nav.storage"), icon: <FaHdd />, route: STORAGE, content: <StoragePage /> },
  { title: "RetroAchievements", icon: <FaTrophy />, route: RETROACHIEVEMENTS, content: <RetroAchievementsPage /> },
  { title: t("settings.page"), icon: <FaCog />, route: SETTINGS, content: <SettingsPage /> },
];
// React Router's useLocation, found in Steam's own copy by its shape, as @decky/ui finds useParams: its exports have
// no names to go by.
const useLocation = Object.values(ReactRouter as Record<string, unknown>).find((value) =>
  /return \w+\(\w+\)\.location\}?$/.test(`${value}`.trim()),
) as (() => { pathname: string }) | undefined;

// returnTo: the page just come back from, when a row of this one opened it.
function page(sub: Sub, returnTo?: string) {
  switch (sub.kind) {
    case "game":
      return <GamePage key={sub.appid} appid={sub.appid} returnTo={returnTo} />;
    case "artwork":
      return <ArtworkPage key={sub.appid} appid={sub.appid} />;
    case "achievements":
      return <AchievementsPage key={sub.appid} appid={sub.appid} />;
    case "platform":
      return <PlatformPage key={sub.system} system={sub.system} returnTo={returnTo} />;
    case "extras":
      return <SwitchExtrasPage key={sub.system} system={sub.system} />;
    case "emulator":
      return <EmulatorPage key={sub.adapter} adapter={sub.adapter} returnTo={returnTo} />;
    case "core":
      return <CorePage key={`${sub.adapter}/${sub.core}`} adapter={sub.adapter} core={sub.core} returnTo={returnTo} />;
  }
}

// Playing and browsing art stay in Steam's library: these pages manage what is behind it.
export function ArmcadePage() {
  useEffect(refreshLibrary, []);
  // A page under a section is drawn in the section's place. The section keeps its own route, which the page's
  // starts with: for the sidebar it is still the same page, so it neither moves to another nor animates.
  // Without the hook (a Steam that changed it) the sections still work; the pages under them would not open.
  const path = useLocation?.().pathname ?? "";
  const under = subPage(path);
  // Back from a page a row opened, that row takes the focus. Known only as the path changes: the page keeps it.
  const back = returnedFrom(path);
  useEffect(() => arrive(path), [path]);
  useEffect(() => () => arrive(""), []);
  const pages = sections(back).map((section) =>
    under && section.route === under.section
      ? { ...section, hideTitle: true, content: page(under.sub, back?.to) }
      : section,
  );
  return (
    <div style={{ marginTop: "40px", height: "calc(100% - 40px)" }}>
      <SidebarNavigation title="Armcade" showTitle pages={pages} />
    </div>
  );
}
