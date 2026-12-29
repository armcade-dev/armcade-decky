import assert from "node:assert/strict";
import { test } from "node:test";
import { actionsFor, type JobKeys, withError, withJob } from "../src/pageActions.ts";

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
