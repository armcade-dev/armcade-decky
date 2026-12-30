import assert from "node:assert/strict";
import { test } from "node:test";
import { createTold, failedRun, offerFor, ofGame, WINDOW } from "../src/failedRun.ts";

const NOW = Date.parse("2026-12-23T22:34:35Z");
const error = { code: "game_not_prepared", params: { emulator: "banana-native" }, message: "not prepared" };
const failed = (over: object = {}) => ({
  ok: true,
  data: {
    path: "/roms/a.nup",
    emulator: "banana-native",
    at: "2026-12-23T22:34:33Z",
    status: "failed",
    error,
    ...over,
  },
});

test("a run that failed just now is told of, with its error", () => {
  assert.deepEqual(failedRun(failed(), NOW), { path: "/roms/a.nup", at: "2026-12-23T22:34:33Z", error });
});

test("a run that started, no run, or an answer that is not one, is nothing to tell", () => {
  const nothing: unknown[] = [
    failed({ status: "started", error: undefined }),
    { ok: false, error: { code: "not_found", message: "no run" } },
    undefined,
    null,
    "x",
    {},
    { ok: true },
    { ok: true, data: null },
    failed({ path: undefined }),
    failed({ at: undefined }),
    failed({ at: "yesterday" }),
    failed({ error: undefined }),
    failed({ error: { message: "no code" } }),
  ];
  for (const answer of nothing) assert.equal(failedRun(answer, NOW), undefined, JSON.stringify(answer));
});

test("only a failure of this stop counts: an older record is another launch's", () => {
  const at = Date.parse("2026-12-23T22:34:33Z");
  assert.ok(failedRun(failed(), at + WINDOW));
  assert.equal(failedRun(failed(), at + WINDOW + 1), undefined);
  assert.ok(failedRun(failed(), at - 1000)); // the clocks a moment apart
  assert.equal(failedRun(failed(), at - 60_000), undefined);
});

test("an error without a message still has one to fall back on", () => {
  assert.equal(failedRun(failed({ error: { code: "odd" } }), NOW)?.error.message, "");
});

test("a run is the game's by the shortcut's path or the one the CLI resolved", () => {
  const run = failedRun(failed({ path: "/var/home/u/roms/a.nup" }), NOW);
  assert.ok(run);
  assert.equal(ofGame(run, "/var/home/u/roms/a.nup"), true);
  assert.equal(ofGame(run, "/home/u/roms/a.nup", "/var/home/u/roms/a.nup"), true);
  assert.equal(ofGame(run, "/home/u/roms/a.nup"), false);
  assert.equal(ofGame(run, "/home/u/roms/b.nup", "/var/home/u/roms/b.nup"), false);
  const bios = failedRun(failed({ path: "bios:ps2" }), NOW);
  assert.ok(bios);
  assert.equal(ofGame(bios, "/roms/a.nup", "/roms/a.nup"), false); // another run since: not this game's
});

test("each failure is offered what solves it", () => {
  const fixable = { fixable: true, preparable: false };
  assert.equal(offerFor("system_files_missing", fixable), "page");
  assert.equal(offerFor("download_failed", fixable), "page"); // its emulator is still to be installed
  assert.equal(offerFor("something_new", fixable), "page"); // the game has another problem, with a fix
});

test("a failure with nothing to press on the game's page is only told", () => {
  const nothing = { fixable: false, preparable: false };
  for (const code of ["disk_low", "game_unsupported", "prepare_busy", "something_new"])
    assert.equal(offerFor(code, nothing), "close", code);
});

test("a game not prepared is prepared from the dialog, or on its page when it cannot be right now", () => {
  assert.equal(offerFor("game_not_prepared", { fixable: true, preparable: true }), "prepare");
  assert.equal(offerFor("game_not_prepared", { fixable: true, preparable: false }), "page");
  assert.equal(offerFor("game_not_prepared", { fixable: false, preparable: false }), "close");
  // It failed of something else: that is what the dialog tells, and its page has the rest.
  assert.equal(offerFor("system_files_missing", { fixable: true, preparable: true }), "page");
});

test("a launch the user stopped is not told", () => {
  assert.equal(offerFor("cancelled", { fixable: true, preparable: true }), undefined);
});

test("a failure is told once, and the next one of the same game again", () => {
  const told = createTold();
  const first = failedRun(failed(), NOW);
  const again = failedRun(failed({ at: "2026-12-23T22:34:35Z" }), NOW);
  assert.ok(first && again);
  assert.equal(told(first), true);
  assert.equal(told(first), false);
  assert.equal(told(again), true);
});
