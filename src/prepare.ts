// Preparing a game for its emulator (`games prepare`): a job of minutes, one at a time, that goes on in the backend
// whatever becomes of the page. Pure, with the backend handed in, so it is tested without Decky.
import type { CliError, Envelope, Prepared, PrepareState, Progress } from "./cli";
import type { Store } from "./store";

// The game being prepared, or the last one and how it ended: `error` unless it went well or was cancelled.
export interface Preparation {
  job: string;
  path: string;
  step?: string; // none until the job's first event
  progress: number; // 0–1; 0 while a step does not measure itself (`tools`, or any as it starts)
  ended?: boolean;
  error?: CliError;
}

export interface Backend {
  newJob: () => string;
  listen: (job: string, onEvent: (event: Progress) => void) => () => void;
  prepare: (job: string, path: string) => Promise<Envelope<Prepared>>;
  wait: (job: string) => Promise<Envelope<Prepared> | null>;
  state: () => Promise<PrepareState | null>;
  told: (job: string) => Promise<unknown>; // this frontend showed how the job ended: no other is told again
  cancel: (job: string) => Promise<unknown>;
  prepared: () => void; // a game was prepared: what the plugin read of the games is stale
  ended: (path: string, error?: CliError) => void | Promise<void>; // it ended, well or with error (not cancelled): the user is told
}

export const preparing = (p: Preparation | undefined): p is Preparation => p !== undefined && !p.ended;

// Whether its step has a real progress: one that sends none (0) shows a bar that only moves. By the progress, not
// the step's name: which steps measure themselves is the CLI's to say (an older one measures `shaders` alone).
export const measured = (p: Preparation): boolean => p.progress > 0;

export function createPreparations(store: Store<Preparation | undefined>, backend: Backend) {
  const end = (job: string, path: string, result: Envelope<Prepared> | null) => {
    const error = result && !result.ok && result.error.code !== "cancelled" ? result.error : undefined;
    store.set({ job, path, progress: 0, ended: true, error });
    if (result?.ok) backend.prepared();
    // The backend forgets the end once the user was told, not before: a frontend loaded again meanwhile tells it.
    void Promise.resolve(result?.ok || error ? backend.ended(path, error) : undefined)
      .catch(() => {})
      .then(() => backend.told(job))
      .catch(() => {}); // the backend gone: it has nothing left to tell either
  };

  // Shows the job's events until `result` comes. Events are numbered: one that comes late, after a newer one or
  // after the event the backend gave as the last (`seen`), is dropped.
  const follow = async (job: string, path: string, result: () => Promise<Envelope<Prepared> | null>, seen = 0) => {
    const stop = backend.listen(job, (event) => {
      if (event.seq !== undefined && event.seq <= seen) return;
      seen = event.seq ?? seen;
      store.set({ job, path, step: event.step, progress: event.progress });
    });
    let ended: Envelope<Prepared> | null;
    try {
      ended = await result();
    } catch (e) {
      ended = { ok: false, error: { code: "internal", message: String(e) } };
    } finally {
      stop();
    }
    end(job, path, ended);
  };

  return {
    // Prepares the game at path, unless one is being prepared.
    async start(path: string): Promise<void> {
      if (preparing(store.get())) return;
      const job = backend.newJob();
      store.set({ job, path, progress: 0 });
      await follow(job, path, () => backend.prepare(job, path));
    },

    // Stops the preparation: it ends as cancelled, with no error to show.
    cancel() {
      const now = store.get();
      if (preparing(now)) void backend.cancel(now.job).catch(() => {}); // the backend gone: so is the job
    },

    // What the plugin does as it loads, and a page as it opens: a preparation the backend runs, or one that ended
    // with nobody to tell, that this frontend does not know of (it was loaded again meanwhile) is taken up where it
    // is.
    async restore(): Promise<void> {
      const state = await backend.state();
      if (!state || state.job === store.get()?.job) return;
      // An end nobody was told of does not take the place of the preparation this frontend has just started.
      if (state.result && preparing(store.get())) return;
      if (state.result) return end(state.job, state.path, state.result);
      store.set({ job: state.job, path: state.path, step: state.event?.step, progress: state.event?.progress ?? 0 });
      await follow(state.job, state.path, () => backend.wait(state.job), state.event?.seq);
    },
  };
}
