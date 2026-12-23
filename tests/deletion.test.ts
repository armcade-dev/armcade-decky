import assert from "node:assert/strict";
import { test } from "node:test";
import type { Game, GameDetail } from "../src/cli.ts";
import { freed, sharesGenerated } from "../src/deletion.ts";

const game = (over: Partial<GameDetail>): GameDetail => ({
  path: "/sd/ROMs/switch2/Kart [0400C3F00006E000][v0].nup",
  system: "switch2",
  systems: ["switch2"],
  title: "Kart",
  kind: "game",
  identity: "switch2:0400C3F00006E000",
  files: [],
  size: 100,
  problems: [],
  extras: [],
  emulator_choice: "default",
  settings: [],
  ...over,
});

test("what was made from a game stays when another file of the same game is in the library", () => {
  const own = game({});
  const copy: Game = { ...game({}), path: "/disk/ROMs/switch2/Kart [0400C3F00006E000][v0].nup" };
  const update: Game = { ...copy, kind: "update" };
  const another: Game = { ...copy, identity: "switch2:0400000000010000" };
  assert.equal(sharesGenerated(own, [own, undefined, another, update]), false);
  assert.equal(sharesGenerated(own, [own, copy]), true);
  assert.equal(sharesGenerated(game({ identity: undefined }), [{ ...copy, identity: undefined }]), false);
});

test("deleting a game frees its files and what was made from it, unless that stays or was not counted", () => {
  const prepared = game({ generated: { size: 900, files: [{ path: "/home/packs/x", size: 900 }] } });
  assert.equal(freed(prepared, false), 1000);
  assert.equal(freed(prepared, true), 100);
  assert.equal(freed(game({ generated: { files: [{ path: "/home/packs/x" }] } }), false), 100);
  assert.equal(freed(game({}), false), 100);
});
