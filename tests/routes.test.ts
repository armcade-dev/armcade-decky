import assert from "node:assert/strict";
import { test } from "node:test";
import {
  achievementsRoute,
  artworkRoute,
  emulatorRoute,
  extrasRoute,
  gameRoute,
  GAMES,
  PLATFORMS,
  platformRoute,
  returnedFrom,
  subPage,
} from "../src/routes.ts";

test("a section's own route is no page under it", () => {
  for (const path of [
    "/armcade",
    "/armcade/add",
    "/armcade/games",
    "/armcade/games/",
    "/armcade/storage",
    "/library",
  ]) {
    assert.equal(subPage(path), undefined, path);
  }
});

test("the pages under a section are told from their path", () => {
  assert.deepEqual(subPage(gameRoute(42)), { section: "/armcade/games", sub: { kind: "game", appid: 42 } });
  assert.deepEqual(subPage(artworkRoute(42)), { section: "/armcade/games", sub: { kind: "artwork", appid: 42 } });
  assert.equal(achievementsRoute(123), "/armcade/games/game/123/achievements");
  assert.deepEqual(subPage(achievementsRoute(123)), {
    section: "/armcade/games",
    sub: { kind: "achievements", appid: 123 },
  });
  assert.deepEqual(subPage(platformRoute("psp")), {
    section: "/armcade/platforms",
    sub: { kind: "platform", system: "psp" },
  });
  assert.deepEqual(subPage(extrasRoute("switch")), {
    section: "/armcade/platforms",
    sub: { kind: "extras", system: "switch" },
  });
  assert.deepEqual(subPage(emulatorRoute("dolphin")), {
    section: "/armcade/emulators",
    sub: { kind: "emulator", adapter: "dolphin" },
  });
});

test("a path that is none of them is left alone", () => {
  for (const path of [
    "/armcade/games/game/x",
    "/armcade/games/game/42/other",
    "/armcade/games/review",
    "/armcade/storage/x",
    "/armcade/add/x",
  ]) {
    assert.equal(subPage(path), undefined, path);
  }
});

test("the Games list is back from a game's page only when it comes straight from it", () => {
  assert.equal(returnedFrom(gameRoute(42), GAMES), 42);
  assert.equal(returnedFrom(gameRoute(42), `${GAMES}/`), 42);
  assert.equal(returnedFrom(achievementsRoute(42), GAMES), 42);
  assert.equal(returnedFrom(platformRoute("gc"), GAMES), undefined); // its platform's "See games"
  assert.equal(returnedFrom(PLATFORMS, GAMES), undefined); // the sidebar
  assert.equal(returnedFrom(GAMES, GAMES), undefined);
  assert.equal(returnedFrom(gameRoute(42), PLATFORMS), undefined);
  assert.equal(returnedFrom(gameRoute(42), "/library/app/42"), undefined);
});
