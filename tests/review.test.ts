import assert from "node:assert/strict";
import { test } from "node:test";
import { countFound, platforms, sharedNeeds, toggleAll, toggleOne } from "../src/review.ts";

const game = (path: string, system: string, size = 1) => ({ path, system, size });
const games = [game("/a.iso", "ps2", 10), game("/b.rvz", "gc", 5), game("/c.iso", "ps2", 20), game("/d.rvz", "gc")];

test("platforms come in the order of their first game, each with its games", () => {
  const list = platforms(games, new Set());
  assert.deepEqual(
    list.map((p) => [p.system, p.games.map((g) => g.path)]),
    [
      ["ps2", ["/a.iso", "/c.iso"]],
      ["gc", ["/b.rvz", "/d.rvz"]],
    ],
  );
});

test("a platform counts and sizes only the games ticked, and says whether all, none or some are", () => {
  const [ps2, gc] = platforms(games, new Set(["/a.iso", "/c.iso", "/b.rvz"]));
  assert.deepEqual([ps2.check, ps2.chosen, ps2.size], ["all", 2, 30]);
  assert.deepEqual([gc.check, gc.chosen, gc.size], ["some", 1, 5]);
  assert.equal(platforms(games, new Set())[0].check, "none");
});

test("a platform is ready only when all its games are, and tells only what all of them need", () => {
  assert.deepEqual(sharedNeeds([[], []]), []);
  assert.deepEqual(sharedNeeds([["prepare"], ["prepare", "encrypted"]]), ["prepare"]);
  assert.equal(sharedNeeds([["prepare"], []]), undefined);
  assert.equal(sharedNeeds([["prepare"], ["encrypted"]]), undefined);
});

test("toggling a platform ticks all its games unless all are, then none, leaving the others alone", () => {
  const ps2 = ["/a.iso", "/c.iso"];
  assert.deepEqual([...toggleAll(new Set(["/a.iso", "/b.rvz"]), ps2)].sort(), ["/a.iso", "/b.rvz", "/c.iso"]);
  assert.deepEqual([...toggleAll(new Set(["/a.iso", "/c.iso", "/b.rvz"]), ps2)], ["/b.rvz"]);
});

test("toggling does not change the set it is given", () => {
  const selected = new Set(["/a.iso"]);
  toggleAll(selected, ["/c.iso"]);
  toggleOne(selected, "/a.iso");
  assert.deepEqual([...selected], ["/a.iso"]);
});

test("toggling a game ticks or unticks it", () => {
  assert.deepEqual([...toggleOne(new Set(["/a.iso"]), "/a.iso")], []);
  assert.deepEqual([...toggleOne(new Set(), "/a.iso")], ["/a.iso"]);
});

test("found games are counted by platform, batch after batch, in the order platforms come", () => {
  let counts = countFound([], [game("/a", "ps2"), game("/b", "gc")]);
  counts = countFound(counts, [game("/c", "ps2"), game("/d", "wii")]);
  assert.deepEqual(counts, [
    ["ps2", 2],
    ["gc", 1],
    ["wii", 1],
  ]);
});
