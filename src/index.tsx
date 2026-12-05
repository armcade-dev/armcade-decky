import { staticClasses } from "@decky/ui";
import { definePlugin, routerHook } from "@decky/api";
import { patchGameMenu } from "./contextMenu";
import { ArmcadeIcon } from "./icons";
import { ROUTE } from "./navigation";
import { ArmcadePage } from "./Page";
import { StatusPanel } from "./StatusPanel";

export default definePlugin(() => {
  routerHook.addRoute(ROUTE, ArmcadePage);
  const unpatchGameMenu = patchGameMenu();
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
      unpatchGameMenu();
      routerHook.removeRoute(ROUTE);
    },
  };
});
