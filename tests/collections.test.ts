import assert from "node:assert/strict";
import { test } from "node:test";
import { changes, platformApps } from "../src/collections.ts";
import type { LibraryGame } from "../src/filter.ts";

const game = (appid: number, system: string) =>
  ({ shortcut: { appid, name: "", path: "" }, hidden: false, game: { system } }) as LibraryGame;
const unreadable = (appid: number) =>
  ({
    shortcut: { appid, name: "", path: "" },
    hidden: false,
    error: { code: "game_missing", message: "" },
  }) as LibraryGame;

test("each platform with games gets its games", () => {
  assert.deepEqual(platformApps([game(1, "gc"), game(2, "ps2"), game(3, "gc")], {}), { gc: [1, 3], ps2: [2] });
});

test("a hidden game is in its platform's collection: Steam keeps it out of sight", () => {
  assert.deepEqual(platformApps([{ ...game(1, "gc"), hidden: true }], {}), { gc: [1] });
});

test("a platform left without games has no collection", () => {
  assert.deepEqual(platformApps([game(1, "gc")], { gc: [1], ps2: [2] }), { gc: [1] });
  assert.deepEqual(platformApps([], { gc: [1], ps2: [2] }), {});
});

test("a game that cannot be shown stays in the collection that holds it", () => {
  assert.deepEqual(platformApps([unreadable(1), unreadable(2), game(3, "ps2")], { gc: [1, 2], ps2: [3] }), {
    gc: [1, 2],
    ps2: [3],
  });
});

test("a game that cannot be shown and is in no collection goes in none", () => {
  assert.deepEqual(platformApps([unreadable(1), game(2, "gc")], {}), { gc: [2] });
});

test("an app that is no game of the platform leaves its collection", () => {
  // 2 was removed from the library, 3 is now read as a Wii game, 9 was put there by hand.
  assert.deepEqual(platformApps([game(1, "gc"), game(3, "wii")], { gc: [1, 2, 3, 9] }), { gc: [1], wii: [3] });
});

test("the changes that make a collection hold its games", () => {
  assert.deepEqual(changes([1, 2, 3], [2, 3, 4]), { add: [4], remove: [1] });
  assert.deepEqual(changes([1, 2], [2, 1]), { add: [], remove: [] });
  assert.deepEqual(changes([], [1]), { add: [1], remove: [] });
});
