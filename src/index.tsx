import { staticClasses } from "@decky/ui";
import { definePlugin, routerHook } from "@decky/api";
import { ArmcadeIcon } from "./icons";
import { ROUTE } from "./navigation";
import { ArmcadePage } from "./Page";
import { StatusPanel } from "./StatusPanel";

export default definePlugin(() => {
  routerHook.addRoute(ROUTE, ArmcadePage);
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
    },
  };
});
