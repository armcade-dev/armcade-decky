// The job and the last error of the actions a page offers, by what each acts on. Pure, so it is tested without React.
import type { CliError } from "./cli";
import type { Store } from "./store";

export type PageJob = { text: string; progress: number; id: string };

// What an action's job and error are known by.
export interface JobKeys {
  running: string; // shared with every action that cannot run beside it: while one does, all show its job
  own: string[]; // what it does: its error shows on these alone
}

export interface PageActions {
  jobs: Record<string, PageJob | undefined>;
  errors: Record<string, CliError | undefined>;
  finished: number; // how many jobs have ended, for a page to tell that one did while it was reading
  cancelled?: string; // the ID of the last job the user cancelled
}

export const withJob = (all: PageActions, keys: JobKeys, job: PageJob | undefined): PageActions => ({
  ...all,
  jobs: { ...all.jobs, [keys.running]: job },
  finished: all.finished + (all.jobs[keys.running] && !job ? 1 : 0),
});

// One more job ended, that was not kept here.
export const withFinished = (all: PageActions): PageActions => ({ ...all, finished: all.finished + 1 });

// Says so of a job, before it ends: whoever waits for it is told as it does.
export const withCancelled = (all: PageActions, id: string): PageActions => ({ ...all, cancelled: id });

export const withError = (all: PageActions, keys: JobKeys, error: CliError | undefined): PageActions => ({
  ...all,
  errors: { ...all.errors, ...Object.fromEntries(keys.own.map((key) => [key, error])) },
});

// What an action shows: the job running, or else its last error.
export function actionsFor(all: PageActions, keys: JobKeys): { job?: PageJob; error?: CliError } {
  const job = all.jobs[keys.running];
  return { job, error: job ? undefined : keys.own.map((key) => all.errors[key]).find((error) => error) };
}

// How a wait for a build's job ended: none was running; it ended, by itself or cancelled by the user; or its install is
// over but it still holds the build (a preparation).
export type Waited = "free" | "ended" | "cancelled" | "held";

// A long job as the one it stands for among the rest, and what it is known by.
interface Holding {
  keys: JobKeys;
  job: PageJob;
  installOver: boolean; // what is left of it installs nothing
}

// The jobs under way, for code outside a page. `other`: the store of a long job kept apart (a preparation), which
// `held` turns into the job it stands for, if any.
export function createJobWatch<T>(
  pageActions: Store<PageActions>,
  other: Store<T>,
  held: (now: T) => Holding | undefined,
) {
  const withHeld = (all: PageActions, now: T): PageActions => {
    const holding = held(now);
    return holding ? withJob(all, holding.keys, holding.job) : all;
  };

  // The job running now under these keys.
  const jobNow = (keys: JobKeys): PageJob | undefined => actionsFor(withHeld(pageActions.get(), other.get()), keys).job;

  const installIsOver = (keys: JobKeys): boolean => {
    const holding = held(other.get());
    return !!holding && holding.keys.running === keys.running && holding.installOver;
  };

  // Follows the job running under these keys, if one is, until it ends or `enough`.
  const wait = (keys: JobKeys, onProgress: (progress: number) => void, enough: () => boolean) =>
    new Promise<Waited>((resolve) => {
      let waited: string | undefined;
      const check = () => {
        const job = jobNow(keys);
        if (job && !enough()) {
          waited = job.id;
          return onProgress(job.progress);
        }
        stops.forEach((stop) => stop());
        if (job) return resolve("held");
        if (waited === undefined) return resolve("free");
        resolve(pageActions.get().cancelled === waited ? "cancelled" : "ended");
      };
      const stops = [pageActions.subscribe(check), other.subscribe(check)];
      check();
    });

  return {
    withHeld,
    jobNow,
    // Waits for an install under way, passing on its progress: for work that goes on by itself, with no button to
    // disable meanwhile. A preparation is not waited for beyond its own.
    whenInstalled: (keys: JobKeys, onProgress: (progress: number) => void) =>
      wait(keys, onProgress, () => installIsOver(keys)),
    // Waits until nothing holds the build.
    whenFree: (keys: JobKeys) =>
      wait(
        keys,
        () => {},
        () => false,
      ),
  };
}
