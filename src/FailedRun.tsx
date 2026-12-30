// Steam's side of failedRun.ts: listens to Steam saying an app stopped, asks the CLI and shows the dialog. It only
// listens; whatever fails here, nothing is shown and nothing else changes.
import { ConfirmModal, showModal } from "@decky/ui";
import * as cli from "./cli";
import { namesOf } from "./emulators";
import { createTold, failedRun, type FailedRun, offerFor, ofGame } from "./failedRun";
import { errorText, t } from "./i18n";
import { gameRoute, open } from "./navigation";
import { canFix, fixesFor, installJob } from "./fixes";
import type { PrepareFix } from "./fixes";
import { isPreparing, prepare } from "./PrepareStatus";
import { runningJob } from "./running";
import { armcadeGame, type Shortcut } from "./steam";

// How long Steam and the CLI are given to answer: past it, nothing is said.
const ANSWER_TIMEOUT = 5000;

const report = (e: unknown) => console.error("Armcade: failed run", e);
const within = <T,>(answer: Promise<T>) =>
  Promise.race([answer, new Promise<undefined>((r) => setTimeout(r, ANSWER_TIMEOUT))]);

function tell(game: Shortcut, run: FailedRun, detail: cli.GameDetail | undefined, emulators: cli.Emulator[]) {
  const names = namesOf(emulators);
  const fixes = fixesFor([run.error, ...(detail?.problems ?? [])], emulators);
  const prepareFix = fixes.map(({ fix }) => fix).find((fix): fix is PrepareFix => fix.kind === "prepare");
  const offer = offerFor(run.error.code, {
    fixable: canFix(fixes),
    // Not a game the CLI did not show: nothing says its build can run it, and it would take minutes for nothing.
    preparable:
      !!detail &&
      !!prepareFix &&
      !isPreparing() &&
      !runningJob(installJob({ build: prepareFix.build, buildMissing: true, cores: [] })),
  });
  if (!offer) return;
  const toPage = () => open(gameRoute(game.appid));
  showModal(
    <ConfirmModal
      strTitle={game.name}
      strDescription={errorText(run.error, names)}
      bAlertDialog={offer === "close"}
      strOKButtonText={offer === "prepare" ? t("game.prepare") : offer === "page" ? t("failed_run.open") : undefined}
      onOK={() => {
        if (offer === "close") return;
        if (offer === "prepare" && prepareFix) void prepare(detail?.path ?? game.path, prepareFix.build); // the path its page knows it by
        toPage();
      }}
    />,
  );
}

// Starts listening; the function returned stops it. Never throws: it runs as the plugin loads.
export function startFailedRunDialog(): () => void {
  try {
    const sessions = typeof SteamClient === "undefined" ? undefined : SteamClient.GameSessions;
    if (typeof sessions?.RegisterForAppLifetimeNotifications !== "function") {
      console.warn("Armcade: this Steam does not report apps stopping: a game that fails to start is not explained");
      return () => {};
    }
    const told = createTold();
    const asking = new Set<number>(); // the apps whose stop is being looked into
    const stopped = async (appid: number) => {
      const game = await within(cli.cliPath().then((path) => armcadeGame(path, appid)));
      if (!game) return; // not one of Armcade's games (nor a BIOS's or an emulator's own shortcut)
      const run = failedRun(await within(cli.runLast()), Date.now());
      if (!run) return;
      // Only now: a game that failed is rare. Without the emulators there are no names, nor installs to offer.
      const [shown, list] = await Promise.all([
        within(cli.gamesShow(game.path)),
        within(cli.emulatorsList()).catch(() => undefined),
      ]);
      const detail = shown?.ok ? shown.data : undefined;
      if (!ofGame(run, game.path, detail?.path) || !told(run)) return;
      tell(game, run, detail, list?.ok ? list.data.emulators : []);
    };
    const registration = sessions.RegisterForAppLifetimeNotifications((n) => {
      try {
        if (n.bRunning || asking.has(n.unAppID)) return;
        asking.add(n.unAppID);
        void stopped(n.unAppID)
          .catch(report)
          .finally(() => asking.delete(n.unAppID));
      } catch (e) {
        report(e);
      }
    });
    return () => {
      try {
        registration.unregister();
      } catch (e) {
        report(e);
      }
    };
  } catch (e) {
    report(e);
    return () => {};
  }
}
