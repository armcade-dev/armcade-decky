import { Router } from "@decky/ui";
import { useEffect, useState } from "react";
import * as cli from "./cli";
import { armcadeGame, isArmcadeApp, type Shortcut } from "./steam";

// What runs now. `armcade`: a game of its or an emulator opened with none, while which no emulator is updated, as the
// CLI does not check before replacing its files.
export interface Running {
  armcade: boolean;
  game?: Shortcut;
}

const NOTHING: Running = { armcade: false };

const runningApps = (): number[] => (Router.RunningApps ?? []).map((app) => Number(app.appid));

async function whatRuns(appids: number[]): Promise<Running> {
  const exe = await cli.cliPath();
  for (const appid of appids) {
    if (await isArmcadeApp(exe, appid)) return { armcade: true, game: await armcadeGame(exe, appid) };
  }
  return NOTHING;
}

// Followed as games start and stop. Undefined until it is known.
export function useRunningApp(): Running | undefined {
  const [running, setRunning] = useState<Running | undefined>(() => (runningApps().length ? undefined : NOTHING));
  useEffect(() => {
    let last = 0; // only the newest read counts
    const read = async (appids: number[]) => {
      const mine = ++last;
      const now = await whatRuns(appids).catch((e): Running => {
        console.warn("Armcade: what runs", appids, e);
        return { armcade: true }; // not known: nothing is updated
      });
      if (mine === last) setRunning(now);
    };
    void read(runningApps());
    // Steam's list may not have changed yet when it tells.
    const registration = SteamClient.GameSessions.RegisterForAppLifetimeNotifications((n) => {
      const others = runningApps().filter((appid) => appid !== n.unAppID);
      void read(n.bRunning ? [n.unAppID, ...others] : others);
    });
    return () => {
      last++;
      registration.unregister();
    };
  }, []);
  return running;
}
