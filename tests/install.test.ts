import assert from "node:assert/strict";
import { test } from "node:test";
import { installDir, needed } from "../src/install.ts";

test("a game is installed into its system's folder of the root", () => {
  assert.equal(installDir("/run/media/armada/SANDISK", "psx"), "/run/media/armada/SANDISK/ROMs/psx");
  assert.equal(installDir("/home/armada/", "switch"), "/home/armada/ROMs/switch");
});

test("needed is the size of the games to copy", () => {
  assert.equal(needed([{ size: 10 }, { size: 5 }]), 15);
  assert.equal(needed([]), 0);
});
