import { ReactRouter, SidebarNavigation, SidebarNavigationPage } from "@decky/ui";
import { FaCog, FaGamepad, FaHdd, FaMicrochip, FaTrophy, FaTv } from "react-icons/fa";
import { AddGamesPage, ReviewPage } from "./AddGames";
import { EmulatorPage, EmulatorsPage } from "./Emulators";
import { GamePage } from "./Game";
import { GamesPage } from "./Games";
import { t } from "./i18n";
import { EMULATORS, GAMES, PLATFORMS, RETROACHIEVEMENTS, SETTINGS, STORAGE } from "./navigation";
import { PlatformPage, PlatformsPage } from "./Platforms";
import { subPage } from "./routes";
import type { Sub } from "./routes";
import { RetroAchievementsPage } from "./RetroAchievements";
import { SettingsPage } from "./Settings";
import { StoragePage } from "./Storage";

const sections = (): SidebarNavigationPage[] => [
  { title: t("nav.platforms"), icon: <FaTv />, route: PLATFORMS, content: <PlatformsPage /> },
  { title: t("nav.emulators"), icon: <FaMicrochip />, route: EMULATORS, content: <EmulatorsPage /> },
  { title: t("nav.games"), icon: <FaGamepad />, route: GAMES, content: <GamesPage /> },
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
    case "add":
      return <AddGamesPage />;
    case "review":
      return <ReviewPage />;
    case "platform":
      return <PlatformPage key={sub.system} system={sub.system} />;
    case "emulator":
      return <EmulatorPage key={sub.adapter} adapter={sub.adapter} />;
  }
}

// Playing and browsing art stay in Steam's library: these pages manage what is behind it.
export function ArmcadePage() {
  // A page under a section takes the section's place and its route, so the sidebar keeps that section chosen;
  // the sidebar shows the page whose route is the one open.
  // Without the hook (a Steam that changed it) the sections still work; the pages under them would not open.
  const path = useLocation?.().pathname ?? "";
  const under = subPage(path);
  const pages = sections().map((section) =>
    under && section.route === under.section
      ? { ...section, route: path, hideTitle: true, content: page(under.sub) }
      : section,
  );
  return (
    <div style={{ marginTop: "40px", height: "calc(100% - 40px)" }}>
      <SidebarNavigation title="Armcade" showTitle pages={pages} />
    </div>
  );
}
