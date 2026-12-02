import assert from "node:assert/strict";
import { test } from "node:test";
import { installDir, needed, notAGame, unknown } from "../src/install.ts";

test("a game is installed into its system's folder of the root", () => {
  assert.equal(installDir("/run/media/armada/SANDISK", "psx"), "/run/media/armada/SANDISK/ROMs/psx");
  assert.equal(installDir("/home/armada/", "switch"), "/home/armada/ROMs/switch");
});

test("needed is the size of the games to copy", () => {
  assert.equal(needed([{ size: 10 }, { size: 5 }]), 15);
  assert.equal(needed([]), 0);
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
