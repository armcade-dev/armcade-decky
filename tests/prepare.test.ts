import assert from "node:assert/strict";
import { test } from "node:test";
import type { Envelope, Prepared, PrepareState, Progress } from "../src/cli.ts";
import {
  type Backend,
  createPreparations,
  buildBeingInstalled,
  buildInUse,
  installOver,
  measured,
  type Preparation,
  preparing,
} from "../src/prepare.ts";
import { createStore } from "../src/store.ts";

const PATH = "/roms/switch/Bananza.nup";
const BUILD = "banana-native";
const prepared: Envelope<Prepared> = { ok: true, data: { path: PATH, emulator: "banana-native", pack: "/packs/a" } };
const failure = (code: string, params = {}): Envelope<Prepared> => ({
  ok: false,
  error: { code, params, message: code },
});

// A backend whose job ends when the test says so, and sends the events the test sends.
function fake(state: PrepareState | null = null) {
  const calls: string[] = [];
  const told: string[] = [];
  const acknowledged: string[] = [];
  const listeners = new Map<string, (event: Progress) => void>();
  let finish: (result: Envelope<Prepared> | null) => void = () => {};
  const running = () => new Promise<Envelope<Prepared> | null>((resolve) => (finish = resolve));
  let jobs = 0;
  const finished: string[] = [];
  const backend: Backend = {
    newJob: () => `job-${++jobs}`,
    listen: (job, onEvent) => {
      listeners.set(job, onEvent);
      return () => listeners.delete(job);
    },
    prepare: (job, path, build) => {
      assert.equal(build, BUILD);
      calls.push(`prepare ${job} ${path}`);
      return running() as Promise<Envelope<Prepared>>;
    },
    wait: (job) => {
      calls.push(`wait ${job}`);
      return running();
    },
    state: async () => state,
    told: async (job) => acknowledged.push(job),
    cancel: async (job) => calls.push(`cancel ${job}`),
    prepared: () => calls.push("prepared"),
    finished: (job, cancelled) => void finished.push(cancelled ? `${job} cancelled` : job),
    ended: (path, error) => told.push(error ? `${path} ${error.code}` : path),
  };
  const store = createStore<Preparation | undefined>(undefined);
  const event = (job: string, step: string, progress: number, seq?: number) =>
    listeners.get(job)?.({ type: "progress", step, item: PATH, progress, seq });
  return {
    ...createPreparations(store, backend),
    store,
    calls,
    told,
    acknowledged,
    finished,
    setState: (next: PrepareState | null) => (state = next),
    event,
    finish: (r: typeof prepared | null) => finish(r),
  };
}

test("a preparation shows its steps as they come, measured once a step sends a real progress", async () => {
  const p = fake();
  const done = p.start(PATH, BUILD);
  assert.deepEqual(p.store.get(), { job: "job-1", path: PATH, build: BUILD, progress: 0 });
  assert.equal(preparing(p.store.get()), true);
  assert.equal(measured(p.store.get()!), false); // nothing to measure before its first step

  p.event("job-1", "tools", 0, 1);
  assert.equal(p.store.get()?.step, "tools");
  assert.equal(measured(p.store.get()!), false);
  p.event("job-1", "code", 0, 2);
  assert.equal(measured(p.store.get()!), false);
  p.event("job-1", "code", 0.5, 3);
  assert.equal(measured(p.store.get()!), true);
  p.event("job-1", "shaders", 0, 4); // a step that starts has nothing to show yet
  assert.equal(measured(p.store.get()!), false);
  p.event("job-1", "shaders", 0.42, 5);
  assert.deepEqual(p.store.get(), { job: "job-1", path: PATH, build: BUILD, step: "shaders", progress: 0.42 });
  assert.equal(measured(p.store.get()!), true);

  p.finish(prepared);
  await done;
});

test("an event that comes late, after a newer one, is dropped", async () => {
  const p = fake();
  const done = p.start(PATH, BUILD);
  p.event("job-1", "shaders", 0.5, 4);
  p.event("job-1", "code", 0, 2);
  assert.equal(p.store.get()?.step, "shaders");
  p.event("other-job", "tools", 0, 9);
  assert.equal(p.store.get()?.step, "shaders");
  p.finish(prepared);
  await done;
});

test("a game prepared is read again, and its events are listened to no more", async () => {
  const p = fake();
  const done = p.start(PATH, BUILD);
  p.event("job-1", "shaders", 0.9, 1);
  p.finish(prepared);
  await done;
  assert.deepEqual(p.store.get(), {
    job: "job-1",
    path: PATH,
    build: BUILD,
    progress: 0,
    ended: true,
    error: undefined,
  });
  assert.equal(preparing(p.store.get()), false);
  assert.deepEqual(p.calls, [`prepare job-1 ${PATH}`, "prepared"]);
  assert.deepEqual(p.told, [PATH]);
  p.event("job-1", "shaders", 1, 2);
  assert.equal(p.store.get()?.ended, true);
});

test("a preparation that fails keeps its error, with the log's path, and nothing is read again", async () => {
  const p = fake();
  const done = p.start(PATH, BUILD);
  p.finish(failure("prepare_failed", { path: PATH, emulator: "banana-native", log: "/logs/prepare.log" }));
  await done;
  assert.equal(p.store.get()?.ended, true);
  assert.equal(p.store.get()?.error?.code, "prepare_failed");
  assert.equal(p.store.get()?.error?.params?.log, "/logs/prepare.log");
  assert.deepEqual(p.calls, [`prepare job-1 ${PATH}`]);
  assert.deepEqual(p.told, [`${PATH} prepare_failed`]);
});

test("a preparation is cancelled by its job, and ends with no error to show", async () => {
  const p = fake();
  const done = p.start(PATH, BUILD);
  p.cancel();
  assert.deepEqual(p.calls, [`prepare job-1 ${PATH}`, "cancel job-1"]);
  p.finish(failure("cancelled"));
  await done;
  assert.deepEqual(p.store.get(), {
    job: "job-1",
    path: PATH,
    build: BUILD,
    progress: 0,
    ended: true,
    error: undefined,
  });
  p.cancel(); // over: nothing to stop
  assert.equal(p.calls.length, 2);
  assert.deepEqual(p.told, []); // the user stopped it: nothing to tell
});

test("one game is prepared at a time; another can be once it ends", async () => {
  const p = fake();
  const first = p.start(PATH, BUILD);
  await p.start("/roms/switch/Other.nup", BUILD);
  assert.equal(p.store.get()?.path, PATH);
  assert.deepEqual(p.calls, [`prepare job-1 ${PATH}`]);
  p.finish(failure("game_running", { emulator: "banana-native" }));
  await first;
  const second = p.start("/roms/switch/Other.nup", BUILD);
  assert.deepEqual(p.store.get(), { job: "job-2", path: "/roms/switch/Other.nup", build: BUILD, progress: 0 }); // the error is gone
  p.finish(prepared);
  await second;
});

test("a page that opens takes up the preparation the backend runs, from its last event", async () => {
  const last: Progress = { type: "progress", step: "shaders", item: PATH, progress: 0.3, seq: 7 };
  const p = fake({ job: "job-old", path: PATH, build: BUILD, event: last, result: null });
  const done = p.restore();
  await Promise.resolve(); // the backend's answer
  assert.deepEqual(p.store.get(), { job: "job-old", path: PATH, build: BUILD, step: "shaders", progress: 0.3 });
  assert.deepEqual(p.calls, ["wait job-old"]);

  p.event("job-old", "shaders", 0.2, 6); // sent before the last one the backend gave
  assert.equal(p.store.get()?.progress, 0.3);
  p.event("job-old", "shaders", 0.6, 8);
  assert.equal(p.store.get()?.progress, 0.6);

  await p.restore(); // another page opens: the same preparation, taken up once
  assert.deepEqual(p.calls, ["wait job-old"]);
  p.cancel();
  assert.deepEqual(p.calls, ["wait job-old", "cancel job-old"]);

  p.finish(prepared);
  await done;
  assert.equal(p.store.get()?.ended, true);
  assert.deepEqual(p.calls, ["wait job-old", "cancel job-old", "prepared"]);
});

test("a page that opens learns how a preparation ended while nobody listened", async () => {
  const failed = fake({
    job: "job-old",
    path: PATH,
    build: BUILD,
    event: null,
    result: failure("disk_low", { path: "/home" }),
  });
  await failed.restore();
  assert.equal(failed.store.get()?.error?.code, "disk_low");
  assert.deepEqual(failed.calls, []);
  assert.deepEqual(failed.told, [`${PATH} disk_low`]);

  const ok = fake({ job: "job-old", path: PATH, build: BUILD, event: null, result: prepared });
  await ok.restore();
  assert.deepEqual(ok.store.get(), {
    job: "job-old",
    path: PATH,
    build: BUILD,
    progress: 0,
    ended: true,
    error: undefined,
  });
  assert.deepEqual(ok.calls, ["prepared"]);
  assert.deepEqual(ok.told, [PATH]);
});

test("a page that opens with nothing to take up changes nothing", async () => {
  const none = fake();
  await none.restore();
  assert.equal(none.store.get(), undefined);

  // The backend still tells of the job this frontend started and saw end: not news.
  const p = fake({ job: "job-1", path: PATH, build: BUILD, event: null, result: failure("prepare_failed") });
  const done = p.start(PATH, BUILD);
  p.finish(prepared);
  await done;
  await p.restore();
  assert.equal(p.store.get()?.error, undefined);
});

test("a preparation the backend no longer knows of ends with no error", async () => {
  const p = fake({ job: "job-old", path: PATH, build: BUILD, event: null, result: null });
  const done = p.restore();
  await Promise.resolve();
  p.finish(null);
  await done;
  assert.deepEqual(p.store.get(), {
    job: "job-old",
    path: PATH,
    build: BUILD,
    progress: 0,
    ended: true,
    error: undefined,
  });
  assert.deepEqual(p.calls, ["wait job-old"]);
  assert.deepEqual(p.told, []);
});

test("the backend is told a preparation's end was shown, so no later frontend shows it again", async () => {
  const p = fake();
  const done = p.start(PATH, BUILD);
  assert.deepEqual(p.acknowledged, []);
  p.finish(prepared);
  await done;
  await new Promise((r) => setImmediate(r)); // after the user was told
  assert.deepEqual(p.acknowledged, ["job-1"]);

  const taken = fake({ job: "job-old", path: PATH, build: BUILD, event: null, result: failure("disk_low") });
  await taken.restore();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(taken.acknowledged, ["job-old"]);
});

test("a preparation that ends while two pages ask about it is told once, by the one that follows it", async () => {
  const p = fake({ job: "job-old", path: PATH, build: BUILD, event: null, result: null });
  const first = p.restore(); // the plugin as it loads: it is running
  await Promise.resolve();
  const ended = failure("disk_low", { path: "/home" });
  p.setState({ job: "job-old", path: PATH, build: BUILD, event: null, result: ended }); // it ends; the backend keeps its result
  await p.restore(); // a page opens: the same job, already followed
  assert.equal(preparing(p.store.get()), true);
  assert.deepEqual(p.told, []);
  p.finish(ended); // what the first was waiting for
  await first;
  assert.equal(p.store.get()?.error?.code, "disk_low");
  assert.deepEqual(p.told, [`${PATH} disk_low`]);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(p.acknowledged, ["job-old"]);
});

test("an end nobody was told of does not replace the preparation just started", async () => {
  const p = fake({ job: "job-old", path: "/roms/other.nup", build: BUILD, event: null, result: failure("disk_low") });
  const done = p.start(PATH, BUILD); // job-1, its call in flight
  await p.restore(); // a page opens meanwhile
  assert.equal(p.store.get()?.job, "job-1");
  assert.equal(preparing(p.store.get()), true);
  assert.deepEqual(p.told, []);
  p.finish(prepared);
  await done;
});

test("the backend is told the end was shown only after the user was told", async () => {
  const p = fake(null);
  const done = p.start(PATH, BUILD);
  p.finish(prepared);
  await done;
  assert.deepEqual(p.told, [PATH]);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(p.acknowledged, ["job-1"]);
});

test("a preparation uses its build until it ends, though it installs it only at first", async () => {
  const p = fake();
  const done = p.start(PATH, BUILD);
  const now = () => [buildInUse(p.store.get()), buildBeingInstalled(p.store.get())];
  assert.deepEqual(now(), [BUILD, undefined]);
  p.event("job-1", "download", 0.5, 1);
  assert.deepEqual(now(), [BUILD, BUILD]);
  assert.deepEqual(p.finished, []);
  for (const [i, step] of ["tools", "code", "extract", "shaders"].entries()) {
    p.event("job-1", step, 0, i + 2);
    assert.deepEqual(now(), [BUILD, undefined], step);
    assert.deepEqual(p.finished, ["job-1"], step); // the install: a page that shows it missing reads again
  }
  p.finish(prepared);
  await done;
  assert.deepEqual(now(), [undefined, undefined]);
  assert.deepEqual(p.finished, ["job-1", "job-1"]);
});

test("a preparation that ends while it installs is one end, and says when it was cancelled", async () => {
  const p = fake();
  for (const [code, end] of [
    ["download_failed", "job-1"],
    ["cancelled", "job-2 cancelled"],
  ]) {
    const done = p.start(PATH, BUILD);
    p.event(end.split(" ")[0], "download", 0.5, 1);
    p.finish(failure(code));
    await done;
    assert.equal(p.finished.at(-1), end);
  }
  assert.equal(p.finished.length, 2);
});

test("a preparation taken up uses its build at once, before any event", async () => {
  const p = fake({ job: "job-old", path: PATH, build: BUILD, event: null, result: null });
  const done = p.restore();
  await Promise.resolve(); // the backend's answer
  assert.equal(buildInUse(p.store.get()), BUILD);
  p.finish(prepared);
  await done;
  assert.equal(buildInUse(p.store.get()), undefined);
});

test("a preparation's install is over once it is on another step, while it runs", () => {
  const now: Preparation = { job: "job-1", path: PATH, build: BUILD, progress: 0 };
  assert.equal(installOver(now), false); // no step yet
  assert.equal(installOver({ ...now, step: "download" }), false);
  assert.equal(installOver({ ...now, step: "tools" }), true);
  assert.equal(installOver({ ...now, step: "tools", ended: true }), false);
  assert.equal(installOver(undefined), false);
});
