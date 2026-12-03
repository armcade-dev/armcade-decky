import assert from "node:assert/strict";
import { test } from "node:test";
import { emulatorRoute, gameRoute, platformRoute, subPage } from "../src/routes.ts";

test("a section's own route is no page under it", () => {
  for (const path of ["/armcade", "/armcade/games", "/armcade/games/", "/armcade/storage", "/library"]) {
    assert.equal(subPage(path), undefined, path);
  }
});

test("the pages under a section are told from their path", () => {
  assert.deepEqual(subPage(gameRoute(42)), { section: "/armcade/games", sub: { kind: "game", appid: 42 } });
  assert.deepEqual(subPage("/armcade/games/add"), { section: "/armcade/games", sub: { kind: "add" } });
  assert.deepEqual(subPage("/armcade/games/review"), { section: "/armcade/games", sub: { kind: "review" } });
  assert.deepEqual(subPage(platformRoute("psp")), {
    section: "/armcade/platforms",
    sub: { kind: "platform", system: "psp" },
  });
  assert.deepEqual(subPage(emulatorRoute("dolphin")), {
    section: "/armcade/emulators",
    sub: { kind: "emulator", adapter: "dolphin" },
  });
});

test("a path that is none of them is left alone", () => {
  for (const path of ["/armcade/games/game/x", "/armcade/games/other", "/armcade/storage/x", "/armcade/games/add/x"]) {
    assert.equal(subPage(path), undefined, path);
  }
});
