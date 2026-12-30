// Preparing a game for its emulator (`games prepare`): a job of minutes, one at a time, that goes on in the backend
// whatever becomes of the page. Pure, with the backend handed in, so it is tested without Decky.
import type { CliError, Envelope, Prepared, PrepareState, Progress } from "./cli";
import type { Store } from "./store";

// The game being prepared, or the last one and how it ended: `error` unless it went well or was cancelled.
export interface Preparation {
  job: string;
  path: string;
  build: string; // the emulator it is for
  step?: string; // none until the job's first event
  progress: number; // 0–1; 0 while a step does not measure itself (`tools`, or any as it starts)
  ended?: boolean;
  error?: CliError;
}

export interface Backend {
  newJob: () => string;
  listen: (job: string, onEvent: (event: Progress) => void) => () => void;
  prepare: (job: string, path: string, build: string) => Promise<Envelope<Prepared>>;
  wait: (job: string) => Promise<Envelope<Prepared> | null>;
  state: () => Promise<PrepareState | null>;
  told: (job: string) => Promise<unknown>; // this frontend showed how the job ended: no other is told again
  cancel: (job: string) => Promise<unknown>;
  finished: (job: string, cancelled: boolean) => void; // it ended, or its emulator's install did: what a page read is stale
  prepared: () => void; // a game was prepared: what the plugin read of the games is stale
  ended: (path: string, error?: CliError) => void | Promise<void>; // it ended, well or with error (not cancelled): the user is told
}

// The step of its emulator's install, when it was missing.
const INSTALL_STEP = "download";

export const preparing = (p: Preparation | undefined): p is Preparation => p !== undefined && !p.ended;

// The build whose files it runs from, from its start to its end: neither replaced nor removed meanwhile.
export const buildInUse = (p: Preparation | undefined): string | undefined => (preparing(p) ? p.build : undefined);

// The build it is installing, which it does first when it is missing.
export const buildBeingInstalled = (p: Preparation | undefined): string | undefined =>
  preparing(p) && p.step === INSTALL_STEP ? p.build : undefined;

// Whether it goes on with nothing left to install. Before its first step it may still be about to.
export const installOver = (p: Preparation | undefined): boolean =>
  preparing(p) && p.step !== undefined && p.step !== INSTALL_STEP;

// Whether its step has a real progress: one that sends none (0) shows a bar that only moves. By the progress, not
// the step's name: which steps measure themselves is the CLI's to say (an older one measures `shaders` alone).
export const measured = (p: Preparation): boolean => p.progress > 0;

export function createPreparations(store: Store<Preparation | undefined>, backend: Backend) {
  const update = (next: Preparation, cancelled = false) => {
    const now = store.get();
    // Before the store changes: a page that reads because of the change has then seen this end.
    if (preparing(now) && (next.ended || (buildBeingInstalled(now) && !buildBeingInstalled(next))))
      backend.finished(now.job, cancelled);
    store.set(next);
  };

  const end = (game: Pick<Preparation, "job" | "path" | "build">, result: Envelope<Prepared> | null) => {
    const { job, path, build } = game;
    const cancelled = result?.ok === false && result.error.code === "cancelled";
    const error = result?.ok === false && !cancelled ? result.error : undefined;
    update({ job, path, build, progress: 0, ended: true, error }, cancelled);
    if (result?.ok) backend.prepared();
    // The backend forgets the end once the user was told, not before: a frontend loaded again meanwhile tells it.
    void Promise.resolve(result?.ok || error ? backend.ended(path, error) : undefined)
      .catch(() => {})
      .then(() => backend.told(job))
      .catch(() => {}); // the backend gone: it has nothing left to tell either
  };

  // Shows the job's events until `result` comes. Events are numbered: one that comes late, after a newer one or
  // after the event the backend gave as the last (`seen`), is dropped.
  const follow = async (
    { job, path, build }: Preparation,
    result: () => Promise<Envelope<Prepared> | null>,
    seen = 0,
  ) => {
    const stop = backend.listen(job, (event) => {
      if (event.seq !== undefined && event.seq <= seen) return;
      seen = event.seq ?? seen;
      update({ job, path, build, step: event.step, progress: event.progress });
    });
    let ended: Envelope<Prepared> | null;
    try {
      ended = await result();
    } catch (e) {
      ended = { ok: false, error: { code: "internal", message: String(e) } };
    } finally {
      stop();
    }
    end({ job, path, build }, ended);
  };

  return {
    // Prepares the game at path for build, unless one is being prepared.
    async start(path: string, build: string): Promise<void> {
      if (preparing(store.get())) return;
      const job = backend.newJob();
      const started: Preparation = { job, path, build, progress: 0 };
      update(started);
      await follow(started, () => backend.prepare(job, path, build));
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
      if (state.result) return end(state, state.result);
      const { job, path, build, event } = state;
      const found: Preparation = {
        job,
        path,
        build,
        step: event?.step,
        progress: event?.progress ?? 0,
      };
      update(found);
      await follow(found, () => backend.wait(job), event?.seq);
    },
  };
}
