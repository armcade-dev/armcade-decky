import { SidebarNavigation, SidebarNavigationPage } from "@decky/ui";
import { useEffect, useState } from "react";
import { FaCog, FaGamepad, FaHome, FaList, FaMicrochip } from "react-icons/fa";
import * as cli from "./cli";
import { Home } from "./Home";
import { nameOf, t } from "./i18n";
import { ImportSection } from "./Import";
import { MyGames } from "./MyGames";
import { GAMES, HOME, MY_GAMES, SETTINGS, systemRoute } from "./navigation";
import { ReviewSection } from "./Review";
import { SettingsPage } from "./Settings";
import { SystemPage } from "./System";

export function ArmcadePage() {
  const [systems, setSystems] = useState<string[]>([]);
  useEffect(() => {
    cli.systemsList().then((r) => r.ok && setSystems(r.data.systems.map((s) => s.system)));
  }, []);

  const pages: (SidebarNavigationPage | "separator")[] = [
    { title: t("nav.home"), icon: <FaHome />, route: HOME, content: <Home /> },
    {
      title: t("nav.games"),
      icon: <FaGamepad />,
      route: GAMES,
      content: (
        <>
          <ImportSection />
          <ReviewSection />
        </>
      ),
    },
    { title: t("games.title"), icon: <FaList />, route: MY_GAMES, content: <MyGames /> },
  ];
  if (systems.length > 0) pages.push("separator");
  for (const system of systems) {
    pages.push({
      title: nameOf("system", system),
      icon: <FaMicrochip />,
      route: systemRoute(system),
      content: <SystemPage system={system} />,
    });
  }

  pages.push("separator", { title: t("settings.page"), icon: <FaCog />, route: SETTINGS, content: <SettingsPage /> });

  return (
    <div style={{ marginTop: "40px", height: "calc(100% - 40px)" }}>
      <SidebarNavigation title="Armcade" showTitle pages={pages} />
    </div>
  );
}
