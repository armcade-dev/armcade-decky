import assert from "node:assert/strict";
import { test } from "node:test";
import {
  actionsFor,
  createJobWatch,
  type JobKeys,
  type PageActions,
  withCancelled,
  withError,
  withJob,
} from "../src/pageActions.ts";
import { buildInUse, installOver, type Preparation } from "../src/prepare.ts";
import { installJob } from "../src/fixes.ts";
import { createStore } from "../src/store.ts";

const job = { text: "Installing", progress: 0, id: "job-1" };
const error = { code: "download_failed", message: "" };
const none = { jobs: {}, errors: {}, finished: 0 };
const core = (id: string): JobKeys => ({ running: "retroarch", own: [`retroarch/${id}`] });

test("a job shows on everything that cannot run beside it", () => {
  const all = withJob(none, core("mgba"), job);
  assert.deepEqual(actionsFor(all, core("mgba")), { job, error: undefined });
  assert.deepEqual(actionsFor(all, core("snes9x")), { job, error: undefined });
  assert.deepEqual(actionsFor(all, { running: "eden", own: ["eden"] }), { job: undefined, error: undefined });
});

test("an error shows only on what failed", () => {
  const all = withError(none, core("mgba"), error);
  assert.deepEqual(actionsFor(all, core("mgba")), { job: undefined, error });
  assert.deepEqual(actionsFor(all, core("snes9x")), { job: undefined, error: undefined });
});

test("an old error is not shown while a job runs, and is gone once cleared", () => {
  const failed = withError(none, core("mgba"), error);
  assert.deepEqual(actionsFor(withJob(failed, core("snes9x"), job), core("mgba")), { job, error: undefined });
  assert.deepEqual(actionsFor(withError(failed, core("mgba"), undefined), core("mgba")).error, undefined);
});

test("a job that ends leaves the errors", () => {
  const all = withJob(withJob(withError(none, core("mgba"), error), core("mgba"), job), core("mgba"), undefined);
  assert.deepEqual(actionsFor(all, core("mgba")), { job: undefined, error });
});

test("each job that ends is counted once, whatever it acted on, and progress is not an end", () => {
  const started = withJob(none, core("mgba"), job);
  const going = withJob(started, core("mgba"), { ...job, progress: 0.5 });
  assert.equal(going.finished, 0);
  const ended = withJob(going, core("mgba"), undefined);
  assert.equal(ended.finished, 1);
  assert.equal(withJob(ended, core("mgba"), undefined).finished, 1); // nothing was running
});

// The watch as running.ts makes it, with the number of listeners left on its stores.
function watch() {
  let listening = 0;
  const counted = <T>(initial: T) => {
    const store = createStore(initial);
    return {
      ...store,
      subscribe: (listener: () => void) => {
        const stop = store.subscribe(listener);
        listening++;
        return () => {
          listening--;
          stop();
        };
      },
    };
  };
  const actions = counted<PageActions>(none);
  const preparation = counted<Preparation | undefined>(undefined);
  const keys = (build: string) => installJob({ build, buildMissing: true, cores: [] });
  const jobs = createJobWatch(actions, preparation, (now) => {
    const build = buildInUse(now);
    return now && build
      ? {
          keys: keys(build),
          job: { text: "Preparing", progress: now.progress, id: now.job },
          installOver: installOver(now),
        }
      : undefined;
  });
  return { ...jobs, actions, preparation, keys, listening: () => listening };
}

const eden = { job: "job-9", path: "/roms/a.nup", build: "eden", progress: 0.2 };

test("a preparation is the job of its build's install, beside the others", () => {
  const w = watch();
  w.actions.set(withJob(none, w.keys("dolphin"), job));
  assert.equal(w.jobNow(w.keys("eden")), undefined);
  w.preparation.set({ ...eden, step: "shaders" });
  assert.equal(w.jobNow(w.keys("eden"))?.id, "job-9");
  assert.equal(w.jobNow(w.keys("dolphin"))?.id, "job-1");
  w.preparation.set({ ...eden, ended: true });
  assert.equal(w.jobNow(w.keys("eden")), undefined);
});

test("nothing to wait for: free at once, whatever was cancelled before", async () => {
  const w = watch();
  w.actions.set(withCancelled(none, "job-0"));
  const progress: number[] = [];
  assert.equal(await w.whenInstalled(w.keys("eden"), (p) => progress.push(p)), "free");
  assert.equal(await w.whenFree(w.keys("eden")), "free");
  assert.deepEqual([progress, w.listening()], [[], 0]);
});

test("an install is waited for, with its progress, and another build's is not", async () => {
  const w = watch();
  const set = (progress?: number) =>
    w.actions.set(withJob(w.actions.get(), w.keys("eden"), progress === undefined ? undefined : { ...job, progress }));
  set(0);
  const progress: number[] = [];
  let over = false;
  const waiting = w.whenInstalled(w.keys("eden"), (p) => progress.push(p)).then((r) => ((over = true), r));
  assert.equal(await w.whenInstalled(w.keys("dolphin"), () => {}), "free");
  set(0.5);
  await Promise.resolve();
  assert.equal(over, false);
  set();
  assert.equal(await waiting, "ended");
  assert.deepEqual([progress, w.listening()], [[0, 0.5], 0]);
});

test("a preparation is waited for until its install is over, not to its end", async () => {
  const w = watch();
  w.preparation.set({ ...eden, progress: 0 }); // no step yet: it may be about to install
  const progress: number[] = [];
  const waiting = w.whenInstalled(w.keys("eden"), (p) => progress.push(p));
  w.preparation.set({ ...eden, step: "download", progress: 0.4 });
  assert.equal(w.listening(), 2);
  w.preparation.set({ ...eden, step: "code", progress: 0 });
  assert.equal(await waiting, "held");
  assert.deepEqual([progress, w.listening()], [[0, 0.4], 0]);
});

test("a build a preparation holds is free only once it ends", async () => {
  const w = watch();
  w.preparation.set({ ...eden, step: "code" });
  let over = false;
  const waiting = w.whenFree(w.keys("eden")).then((r) => ((over = true), r));
  w.preparation.set({ ...eden, step: "shaders" });
  await Promise.resolve();
  assert.equal(over, false);
  w.preparation.set({ ...eden, ended: true });
  assert.equal(await waiting, "ended");
});

test("a wait says when the user cancelled what it waited for", async () => {
  const w = watch();
  w.actions.set(withJob(none, w.keys("eden"), job));
  const install = w.whenInstalled(w.keys("eden"), () => {});
  w.actions.set(withCancelled(w.actions.get(), job.id));
  w.actions.set(withJob(w.actions.get(), w.keys("eden"), undefined));
  assert.equal(await install, "cancelled");

  w.preparation.set(eden);
  const prepared = w.whenInstalled(w.keys("eden"), () => {});
  w.actions.set(withCancelled(w.actions.get(), eden.job));
  w.preparation.set({ ...eden, ended: true });
  assert.equal(await prepared, "cancelled");
  assert.equal(w.listening(), 0);
});
