import { toaster } from "@decky/api";
import { DialogButton, Field, ProgressBarWithInfo } from "@decky/ui";
import { useEffect } from "react";
import * as cli from "./cli";
import type { CliError } from "./cli";
import { errorText, t } from "./i18n";
import type { UiKey } from "./i18n/en";
import { listenJob, newJob } from "./jobs";
import { forgetLibrary } from "./library";
import { gameRoute, open } from "./navigation";
import { createPreparations, measured, type Preparation, preparing } from "./prepare";
import { fileName } from "./places";
import { preparation, preparationFinished } from "./running";
import { armcadeShortcuts } from "./steam";
import { useStore } from "./useStore";

// The games whose page is open, by path: there a preparation shows how it ended.
const shown: string[] = [];

// Tells of a preparation that ended, which may be minutes after the user left its page: a toast that opens the
// game's page. One that failed is told only when its page, which says why, is not open.
async function tell(path: string, error?: CliError) {
  if (error && shown.includes(path)) return;
  const shortcut = (await armcadeShortcuts(await cli.cliPath())).find((s) => s.path === path);
  const game = shortcut?.name || fileName(path);
  toaster.toast({
    title: "Armcade",
    body: t(error ? "prepare.failed" : "prepare.done", { game }),
    onClick: shortcut && (() => open(gameRoute(shortcut.appid))),
  });
}

const preparations = createPreparations(preparation, {
  newJob,
  listen: listenJob,
  prepare: cli.gamesPrepare,
  wait: cli.gamesPrepareWait,
  state: cli.gamesPrepareState,
  told: cli.gamesPrepareTold,
  cancel: cli.jobCancel,
  finished: preparationFinished,
  prepared: forgetLibrary,
  ended: (path, error) => void tell(path, error).catch((e) => console.error("Armcade: preparation toast", e)),
});

// build: the emulator it is prepared for, which is neither updated nor uninstalled meanwhile.
export const prepare = (path: string, build: string) => preparations.start(path, build);
// Whether a game is being prepared, of which there is one at a time.
export const isPreparing = () => preparing(preparation.get());

// As the plugin loads: a preparation that went on, or ended, while no frontend was there is taken up at once, so
// its toast needs no game page opened.
export const restorePreparation = () =>
  void preparations.restore().catch((e) => console.error("Armcade: preparation", e));

// The preparation as a game's page needs it: the game's own (running, or how the last one ended) and whether another
// game's is running, as there is one at a time. The backend is asked as the page opens.
export function usePreparation(path: string | undefined): { own?: Preparation; busy: boolean } {
  const now = useStore(preparation);
  useEffect(() => {
    restorePreparation();
  }, []);
  useEffect(() => {
    if (!path) return;
    shown.push(path);
    return () => void shown.splice(shown.indexOf(path), 1);
  }, [path]);
  const own = now && now.path === path ? now : undefined;
  return { own, busy: preparing(now) && !own };
}

const steps: Record<string, UiKey> = {
  download: "prepare.download", // its emulator is installed first, when missing
  tools: "prepare.tools",
  import: "prepare.import",
  code: "prepare.code",
  extract: "prepare.extract",
  shaders: "prepare.shaders",
};

export const stepText = (p: Preparation) =>
  t(steps[p.step ?? ""] ?? "prepare.starting", { percent: Math.round(100 * p.progress) });

// A game's preparation: its step in words with a bar and a way to stop it, or why the last one failed.
export function PrepareStatus({ own, names }: { own?: Preparation; names: Record<string, string> }) {
  if (!own) return null;
  if (own.ended) return own.error ? <Field focusable description={errorText(own.error, names)} /> : null;
  const text = stepText(own);
  return (
    <>
      <ProgressBarWithInfo
        focusable
        nProgress={100 * own.progress}
        indeterminate={!measured(own)}
        sOperationText={text}
      />
      <div style={{ opacity: 0.7, marginBottom: "8px" }}>{t("prepare.awake")}</div>
      <DialogButton onClick={() => preparations.cancel()}>{t("import.cancel")}</DialogButton>
    </>
  );
}
