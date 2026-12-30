import assert from "node:assert/strict";
import { test } from "node:test";
import type { Emulator } from "../src/cli.ts";
import {
  achievementsRoute,
  artworkRoute,
  coreRoute,
  emulatorRoute,
  extrasRoute,
  gameRoute,
  platformRoute,
  runnerRoute,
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
  assert.equal(coreRoute("retroarch", "mesen-s"), "/armcade/emulators/retroarch/cores/mesen-s");
  assert.deepEqual(subPage(coreRoute("retroarch", "mesen-s")), {
    section: "/armcade/emulators",
    sub: { kind: "core", adapter: "retroarch", core: "mesen-s" },
  });
});

test("a path that is none of them is left alone", () => {
  for (const path of [
    "/armcade/games/game/x",
    "/armcade/games/game/42/other",
    "/armcade/games/review",
    "/armcade/storage/x",
    "/armcade/add/x",
    "/armcade/emulators/retroarch/cores",
    "/armcade/emulators/retroarch/other/flycast",
    "/armcade/emulators/retroarch/cores/flycast/x",
    "/armcade/platforms/retroarch/cores/flycast",
  ]) {
    assert.equal(subPage(path), undefined, path);
  }
});

test("what runs games is the core's page when there is a core, else its program's, whatever its build", () => {
  const build = (id: string, adapter: string): Emulator => ({
    id,
    name: id,
    adapter,
    install: "appimage",
    systems: [],
    installed: true,
    problems: [],
  });
  const emulators = [build("eden-nightly", "eden"), build("retroarch-flatpak", "retroarch")];
  assert.equal(runnerRoute("eden-nightly", undefined, emulators), emulatorRoute("eden"));
  assert.equal(runnerRoute("retroarch-flatpak", "flycast", emulators), coreRoute("retroarch", "flycast"));
  assert.equal(runnerRoute("dolphin", undefined, emulators), undefined);
  assert.equal(runnerRoute(undefined, "flycast", emulators), undefined);
});
