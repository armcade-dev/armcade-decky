import assert from "node:assert/strict";
import { test } from "node:test";
import { countFound } from "../src/review.ts";

const game = (path: string, system: string, size = 1) => ({ path, system, size });
test("found games are counted by platform, batch after batch, in the order platforms come", () => {
  let counts = countFound([], [game("/a", "ps2"), game("/b", "gc")]);
  counts = countFound(counts, [game("/c", "ps2"), game("/d", "wii")]);
  assert.deepEqual(counts, [
    ["ps2", 2],
    ["gc", 1],
    ["wii", 1],
  ]);
});
