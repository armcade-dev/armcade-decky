import { ReactRouter, SidebarNavigation, SidebarNavigationPage } from "@decky/ui";
import { useEffect, useRef } from "react";
import { BsCpu, BsJoystick } from "react-icons/bs";
import { FaCog, FaGamepad, FaHdd, FaPlus, FaTrophy } from "react-icons/fa";
import { AchievementsPage } from "./Achievements";
import { AddGamesPage } from "./AddGames";
import { ArtworkPage } from "./ArtworkPage";
import { EmulatorPage, EmulatorsPage } from "./EmulatorsPage";
import { GamePage } from "./Game";
import { GamesPage } from "./Games";
import { t } from "./i18n";
import { refreshLibrary } from "./library";
import { ADD_ROUTE, EMULATORS, GAMES, PLATFORMS, RETROACHIEVEMENTS, SETTINGS, STORAGE } from "./navigation";
import { PlatformPage, PlatformsPage } from "./PlatformsPage";
import { returnedFrom, subPage } from "./routes";
import type { Sub } from "./routes";
import { RetroAchievementsPage } from "./RetroAchievements";
import { SettingsPage } from "./Settings";
import { SwitchExtrasPage } from "./SwitchExtras";
import { StoragePage } from "./Storage";

// back: the game whose page was just left for the Games list.
const sections = (back?: number): SidebarNavigationPage[] => [
  { title: t("add.title"), icon: <FaPlus />, route: ADD_ROUTE, content: <AddGamesPage /> },
  { title: t("nav.platforms"), icon: <BsJoystick />, route: PLATFORMS, content: <PlatformsPage /> },
  { title: t("nav.emulators"), icon: <BsCpu />, route: EMULATORS, content: <EmulatorsPage /> },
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

function page(sub: Sub) {
  switch (sub.kind) {
    case "game":
      return <GamePage key={sub.appid} appid={sub.appid} />;
    case "artwork":
      return <ArtworkPage key={sub.appid} appid={sub.appid} />;
    case "achievements":
      return <AchievementsPage key={sub.appid} appid={sub.appid} />;
    case "platform":
      return <PlatformPage key={sub.system} system={sub.system} />;
    case "extras":
      return <SwitchExtrasPage key={sub.system} system={sub.system} />;
    case "emulator":
      return <EmulatorPage key={sub.adapter} adapter={sub.adapter} />;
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
  // The path before this one: back from a game's page, the Games list returns to the game.
  const previous = useRef(path);
  const back = returnedFrom(previous.current, path);
  useEffect(() => {
    previous.current = path;
  }, [path]);
  const pages = sections(back).map((section) =>
    under && section.route === under.section ? { ...section, hideTitle: true, content: page(under.sub) } : section,
  );
  return (
    <div style={{ marginTop: "40px", height: "calc(100% - 40px)" }}>
      <SidebarNavigation title="Armcade" showTitle pages={pages} />
    </div>
  );
}
