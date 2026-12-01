import { DialogControlsSection, DialogControlsSectionHeader, Field, Navigation, SteamSpinner } from "@decky/ui";
import { useEffect, useState } from "react";
import * as cli from "./cli";
import { t } from "./i18n";
import { gameRoute } from "./navigation";
import { armcadeShortcuts, Shortcut } from "./steam";

// Every game Armcade added to Steam, to open its page. Alphabetical: grouping by system waits for `games show`
// with several paths (roadmap 6), as one CLI process per game is too slow for hundreds.
export function MyGames() {
  const [games, setGames] = useState<Shortcut[] | undefined>();
  useEffect(() => {
    cli
      .cliPath()
      .then(armcadeShortcuts)
      .then((list) => setGames(list.sort((a, b) => a.name.localeCompare(b.name))));
  }, []);

  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("games.title")}</DialogControlsSectionHeader>
      {games === undefined && <SteamSpinner />}
      {games?.length === 0 && <Field focusable description={t("games.none")} />}
      {games?.map((game) => (
        <Field
          key={game.appid}
          focusable
          label={game.name}
          onActivate={() => Navigation.Navigate(gameRoute(game.appid))}
        />
      ))}
    </DialogControlsSection>
  );
}
