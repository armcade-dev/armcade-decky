// An entry in Steam's own game menu (the options button of a game's page, or a game held in the library) that opens
// the game's page in Armcade. Decky offers no API for it: Steam's menu component is found among its modules and
// patched. A Steam update can move either; then the entry is just not there and the menu stays Steam's own.
import { afterPatch, fakeRenderComponent, findModuleByExport, findVar, MenuItem, Patch } from "@decky/ui";
import * as cli from "./cli";
import { t } from "./i18n";
import { gameRoute, open } from "./navigation";
import { isArmcadeGameNow } from "./steam";
import { isGameMenu } from "./steamModules";

function libraryContextMenu(): any {
  // Decky 4 only, for a Steam built as ES modules; before it, Steam's webpack modules.
  const menu = typeof findVar === "function" ? findVar(isGameMenu) : undefined;
  if (menu) return menu;
  const module = findModuleByExport((e: any) => e?.toString && String(e).includes("().LibraryContextMenu"));
  const render = Object.values(module ?? {}).find(
    (e: any) => typeof e === "function" && String(e).includes("navigator:"),
  );
  return render ? fakeRenderComponent(render as Function).type : undefined;
}

// Patches the menu; returns what undoes it. Steam binds a menu's render to it on its first call, and a menu opened
// from the library renders again once the game's data loads: the entry goes with the "Manage" submenu, which the menu
// builds with a method of its own on every render and puts right before "Properties…". Whether a game is Armcade's is
// decided there, from what Steam already holds, as a render cannot wait.
export function patchGameMenu(): () => void {
  let patch: Patch | undefined;
  let exe: string | undefined;
  cli
    .cliPath()
    .then((path) => (exe = path))
    .catch((e) => console.warn("Armcade: CLI path for Steam's game menu", e));
  try {
    const menu = libraryContextMenu();
    if (typeof menu?.prototype?.BuildManageSubmenu !== "function") throw new Error("Steam's game menu not found");
    patch = afterPatch(menu.prototype, "BuildManageSubmenu", ([apps]: any[], manage: any) => {
      const appid = Array.isArray(apps) && apps.length === 1 ? apps[0]?.appid : undefined;
      if (!exe || typeof appid !== "number" || !isArmcadeGameNow(exe, appid)) return manage;
      return (
        <>
          {manage}
          <MenuItem onSelected={() => open(gameRoute(appid))}>{t("game.in_armcade")}</MenuItem>
        </>
      );
    });
  } catch (e) {
    console.warn("Armcade: no entry in Steam's game menu", e);
  }
  return () => patch?.unpatch();
}
