import { staticClasses } from "@decky/ui";
import { definePlugin, routerHook } from "@decky/api";
import { FaGamepad } from "react-icons/fa";
import { GamePage } from "./Game";
import { GAME_ROUTE, ROUTE } from "./navigation";
import { ArmcadePage } from "./Page";
import { StatusPanel } from "./StatusPanel";

export default definePlugin(() => {
  routerHook.addRoute(ROUTE, ArmcadePage);
  routerHook.addRoute(GAME_ROUTE, GamePage, { exact: true });
  return {
    name: "Armcade",
    titleView: <div className={staticClasses.Title}>Armcade</div>,
    content: <StatusPanel />,
    icon: <FaGamepad />,
    onDismount() {
      routerHook.removeRoute(ROUTE);
      routerHook.removeRoute(GAME_ROUTE);
    },
  };
});
