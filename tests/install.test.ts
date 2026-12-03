import assert from "node:assert/strict";
import { test } from "node:test";
import { bySystem, installDir, kept, needed, notAGame, rootOf, unknown } from "../src/install.ts";

test("a game is installed into its system's folder of the root", () => {
  assert.equal(installDir("/run/media/armada/SANDISK", "psx"), "/run/media/armada/SANDISK/ROMs/psx");
  assert.equal(installDir("/home/armada/", "switch"), "/home/armada/ROMs/switch");
});

test("needed is the size of the games to copy", () => {
  assert.equal(needed([{ size: 10 }, { size: 5 }]), 15);
  assert.equal(needed([]), 0);
});

test("a game's root is the deepest one holding it", () => {
  const roots = [{ path: "/home/armada" }, { path: "/run/media/armada/SD" }, { path: "/run/media/armada/SD2" }];
  assert.equal(rootOf("/run/media/armada/SD2/ROMs/psx/a.chd", roots)?.path, "/run/media/armada/SD2");
  assert.equal(rootOf("/home/armada/ROMs/gc/a.rvz", roots)?.path, "/home/armada");
  assert.equal(rootOf("/mnt/other/a.rvz", roots), undefined);
});

test("unknown candidates are the ones neither in the library nor rejected before", () => {
  const found = unknown(["/r/a.chd", "/r/b.chd", "/r/c.nsp"], new Set(["/r/a.chd"]), new Set(["/r/c.nsp"]));
  assert.deepEqual(found, ["/r/b.chd"]);
});

test("only what the CLI says is not a game is rejected for good", () => {
  assert.equal(notAGame("game_unknown"), true);
  assert.equal(notAGame("not_a_game"), true);
  assert.equal(notAGame("io_failed"), false);
  assert.equal(notAGame("game_missing"), false);
});

test("games are grouped by platform, in the order they come", () => {
  const games = [
    { system: "ps2", title: "Ico" },
    { system: "gc", title: "Pikmin" },
    { system: "ps2", title: "Okami" },
  ];
  assert.deepEqual(bySystem(games), [
    ["ps2", [games[0], games[2]]],
    ["gc", [games[1]]],
  ]);
  assert.deepEqual(bySystem([]), []);
});

test("a game is kept by the plugin when it is in a root's ROMs folder", () => {
  const roots = [{ path: "/home/armada" }, { path: "/run/media/armada/SD" }];
  assert.equal(kept("/run/media/armada/SD/ROMs/psx/a.chd", roots), true);
  assert.equal(kept("/home/armada/ROMs/gc/a.rvz", roots), true);
  assert.equal(kept("/home/armada/Downloads/a.rvz", roots), false);
  assert.equal(kept("/run/media/armada/WD/ROMs/psx/a.chd", roots), false); // not a root: it cannot be written
  assert.equal(kept("/home/armada/ROMsOld/a.rvz", roots), false);
});
