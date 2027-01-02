// The jobs under way, whichever page started them, and what the actions of every page last failed with. They outlive
// the page: a job of minutes (an emulator's download, a firmware install) goes on when its page is left, and any page
// that offers the same finds it, not offering to start another.
import * as cli from "./cli";
import type { CliError, Envelope } from "./cli";
import { installJob } from "./fixes";
import { t } from "./i18n";
import { withProgress } from "./jobs";
import { forgetLibrary } from "./library";
import { createJobWatch, withCancelled, withError, withFinished, withJob } from "./pageActions";
import type { JobKeys, PageActions, PageJob } from "./pageActions";
import { buildBeingInstalled, buildInUse, installOver, type Preparation, preparing } from "./prepare";
import { fileName } from "./places";
import { armcadeShortcuts } from "./steam";
import { createStore } from "./store";
import { useStore } from "./useStore";

const pageActions = createStore<PageActions>({ jobs: {}, errors: {}, finished: 0 });

// The game being prepared, or the last one: PrepareStatus.tsx runs it. A preparation takes minutes.
export const preparation = createStore<Preparation | undefined>(undefined);

const nameInSteam = async (path: string) =>
  (await armcadeShortcuts(await cli.cliPath())).find((s) => s.path === path)?.name;

// The name of the game being prepared, for the pages that show the preparation without being the game's.
const preparedGame = createStore<{ job: string; name: string } | undefined>(undefined);
preparation.subscribe(() => {
  const now = preparation.get();
  if (!preparing(now) || preparedGame.get()?.job === now.job) return;
  const { job, path } = now;
  const named = (name: string) => preparedGame.set({ job, name });
  named(fileName(path)); // until Steam tells
  void nameInSteam(path)
    .then((name) => name && preparedGame.get()?.job === job && named(name))
    .catch((e) => console.error("Armcade: the name of", path, e));
});

// The preparation under way, with its game's name.
export function useNamedPreparation(): (Preparation & { name: string }) | undefined {
  const now = useStore(preparation);
  const game = useStore(preparedGame);
  return preparing(now) ? { ...now, name: game?.job === now.job ? game.name : fileName(now.path) } : undefined;
}

// A preparation runs from its build's files until it ends, so all along it is the build's job: no other installs,
// updates or uninstalls it meanwhile.
const jobs = createJobWatch(pageActions, preparation, (now) => {
  const build = buildInUse(now);
  if (!now || !build) return undefined;
  const step = buildBeingInstalled(now)
    ? t("prepare.download", { percent: Math.round(100 * now.progress) })
    : t("prepare.starting");
  const game = preparedGame.get();
  const text = game?.job === now.job ? `${game.name} · ${step}` : step; // whose, as its Cancel stops all of it
  const keys = installJob({ build, buildMissing: true, cores: [] });
  return { keys, job: { text, progress: now.progress, id: now.job }, installOver: installOver(now) };
});
export const { jobNow: runningJob, whenFree, whenInstalled } = jobs;

// Every job and error. Subscribes the page to them all, so it is drawn again as a job goes on.
export function usePageActions(): PageActions {
  useStore(preparedGame); // in the text of the job a preparation stands for
  return jobs.withHeld(useStore(pageActions), useStore(preparation));
}

// Whether a preparation is installing its emulator: the page has that to read when it is done, long before the
// preparation ends.
export const usePreparationInstalls = (): boolean => buildBeingInstalled(useStore(preparation)) !== undefined;

// How many jobs have ended.
export const finishedJobs = () => pageActions.get().finished;

const markCancelled = (id: string) => pageActions.set(withCancelled(pageActions.get(), id));

// A preparation ended, or its emulator's install did, neither of which runJob sees.
export function preparationFinished(job: string, cancelled: boolean) {
  if (cancelled) markCancelled(job);
  pageActions.set(withFinished(pageActions.get()));
}

// Runs a CLI call and keeps its error, if any, for the pages that show these keys.
export async function act<T>(keys: JobKeys, call: () => Promise<Envelope<T>>): Promise<Envelope<T>> {
  const setError = (to?: CliError) => pageActions.set(withError(pageActions.get(), keys, to));
  setError(undefined);
  const result = await call();
  if (!result.ok && result.error.code !== "cancelled") setError(result.error);
  // What changed (an emulator, a system file, a setting) may change any game's problems or own settings.
  if (result.ok) forgetLibrary();
  return result;
}

// The same for a job, which every page that shows these keys follows under `text`.
export function runJob<T>(
  keys: JobKeys,
  text: string,
  call: (job: string) => Promise<Envelope<T>>,
  onProgress?: (progress: number) => void,
): Promise<Envelope<T>> {
  const setJob = (to?: PageJob) => pageActions.set(withJob(pageActions.get(), keys, to));
  return act(keys, async () => {
    let id = "";
    try {
      const result = await withProgress(
        (job) => {
          id = job;
          setJob({ text, progress: 0, id });
          return call(job);
        },
        (progress) => {
          setJob({ text, progress, id });
          onProgress?.(progress);
        },
      );
      if (!result.ok && result.error.code === "cancelled") markCancelled(id);
      return result;
    } finally {
      setJob(undefined);
    }
  });
}
