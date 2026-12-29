// The job and the last error of the actions a page offers, by what each acts on. Pure, so it is tested without React.
import type { CliError } from "./cli";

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
}

export const withJob = (all: PageActions, keys: JobKeys, job: PageJob | undefined): PageActions => ({
  ...all,
  jobs: { ...all.jobs, [keys.running]: job },
  finished: all.finished + (all.jobs[keys.running] && !job ? 1 : 0),
});

export const withError = (all: PageActions, keys: JobKeys, error: CliError | undefined): PageActions => ({
  ...all,
  errors: { ...all.errors, ...Object.fromEntries(keys.own.map((key) => [key, error])) },
});

// What an action shows: the job running, or else its last error.
export function actionsFor(all: PageActions, keys: JobKeys): { job?: PageJob; error?: CliError } {
  const job = all.jobs[keys.running];
  return { job, error: job ? undefined : keys.own.map((key) => all.errors[key]).find((error) => error) };
}
