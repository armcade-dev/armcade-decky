import { staticClasses } from "@decky/ui";
import { definePlugin, routerHook } from "@decky/api";
import { EmulatorPage } from "./Emulators";
import { GamePage } from "./Game";
import { ArmcadeIcon } from "./icons";
import { EMULATOR_ROUTE, GAME_ROUTE, PLATFORM_ROUTE, ROUTE } from "./navigation";
import { ArmcadePage } from "./Page";
import { PlatformPage } from "./Platforms";
import { StatusPanel } from "./StatusPanel";

export default definePlugin(() => {
  routerHook.addRoute(ROUTE, ArmcadePage);
  const pages = { [GAME_ROUTE]: GamePage, [PLATFORM_ROUTE]: PlatformPage, [EMULATOR_ROUTE]: EmulatorPage };
  for (const [route, page] of Object.entries(pages)) routerHook.addRoute(route, page, { exact: true });
  return {
    name: "Armcade",
    titleView: (
      <div className={staticClasses.Title} style={{ display: "flex", alignItems: "center", gap: "8px" }}>
        <ArmcadeIcon />
        Armcade
      </div>
    ),
    content: <StatusPanel />,
    icon: <ArmcadeIcon />,
    onDismount() {
      routerHook.removeRoute(ROUTE);
      for (const route of Object.keys(pages)) routerHook.removeRoute(route);
    },
  };
});
