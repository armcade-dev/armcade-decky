import { SidebarNavigation, SidebarNavigationPage } from "@decky/ui";
import { FaCog, FaGamepad, FaMicrochip, FaTrophy, FaTv } from "react-icons/fa";
import { EmulatorsPage } from "./Emulators";
import { GamesPage } from "./Games";
import { t } from "./i18n";
import { EMULATORS, GAMES, PLATFORMS, RETROACHIEVEMENTS, SETTINGS } from "./navigation";
import { PlatformsPage } from "./Platforms";
import { RetroAchievementsPage } from "./RetroAchievements";
import { SettingsPage } from "./Settings";

// Playing and browsing art stay in Steam's library: these pages manage what is behind it.
export function ArmcadePage() {
  const pages: SidebarNavigationPage[] = [
    { title: t("nav.platforms"), icon: <FaTv />, route: PLATFORMS, content: <PlatformsPage /> },
    { title: t("nav.emulators"), icon: <FaMicrochip />, route: EMULATORS, content: <EmulatorsPage /> },
    { title: t("nav.games"), icon: <FaGamepad />, route: GAMES, content: <GamesPage /> },
    { title: "RetroAchievements", icon: <FaTrophy />, route: RETROACHIEVEMENTS, content: <RetroAchievementsPage /> },
    { title: t("settings.page"), icon: <FaCog />, route: SETTINGS, content: <SettingsPage /> },
  ];
  return (
    <div style={{ marginTop: "40px", height: "calc(100% - 40px)" }}>
      <SidebarNavigation title="Armcade" showTitle pages={pages} />
    </div>
  );
}
