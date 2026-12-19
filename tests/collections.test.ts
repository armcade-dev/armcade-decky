import assert from "node:assert/strict";
import { test } from "node:test";
import { changes, collectionSteps, heldCollections, platformApps } from "../src/collections.ts";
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

test("a platform with games and no collection gets one", () => {
  assert.deepEqual(collectionSteps({}, { gc: [1, 2] }), [{ system: "gc", create: [1, 2] }]);
});

test("a platform's collection is changed to hold its games", () => {
  assert.deepEqual(collectionSteps({ gc: [1, 2] }, { gc: [2, 3] }), [
    { system: "gc", add: [3], remove: [1], forget: false },
  ]);
});

test("a collection whose platform has no games here is emptied of them, not deleted", () => {
  // On another device the same collection holds that device's games.
  assert.deepEqual(collectionSteps({ gc: [1, 2], ps2: [3] }, { ps2: [3] }), [
    { system: "gc", add: [], remove: [1, 2], forget: true },
    { system: "ps2", add: [], remove: [], forget: false },
  ]);
});

const steam = (collections: Record<string, number[]>, names: Record<string, string>) => ({
  apps: (id: string) => collections[id],
  named: (system: string) => names[system],
});

test("a platform's saved collection is its own while it is there", () => {
  const s = steam({ "uc-a": [1], "uc-b": [2] }, { gc: "uc-b" });
  assert.deepEqual(heldCollections({ gc: "uc-a" }, ["gc"], true, new Set([1, 2]), s), {
    ids: { gc: "uc-a" },
    held: { gc: [1] },
  });
});

test("a platform without its collection takes the one by its name: making one would delete it", () => {
  const s = steam({ "uc-b": [] }, { gc: "uc-b" });
  assert.deepEqual(heldCollections({ gc: "uc-gone" }, ["gc"], true, new Set([1]), s), {
    ids: { gc: "uc-b" },
    held: { gc: [] },
  });
  assert.deepEqual(heldCollections({}, ["gc", "ps2"], true, new Set([1]), s), {
    ids: { gc: "uc-b" },
    held: { gc: [] },
  });
});

test("only the library's apps are held: the rest of a collection is the user's and stays", () => {
  const s = steam({ "uc-b": [1, 500, 600] }, { gc: "uc-b" });
  assert.deepEqual(heldCollections({}, ["gc"], true, new Set([1, 2]), s).held, { gc: [1] });
});

test("with the setting off, no collection is looked for by its name", () => {
  const s = steam({ "uc-a": [1], "uc-b": [2] }, { gc: "uc-b", ps2: "uc-a" });
  assert.deepEqual(heldCollections({ gc: "uc-gone", ps2: "uc-a" }, ["gc", "ps2"], false, new Set([1, 2]), s), {
    ids: { ps2: "uc-a" },
    held: { ps2: [1] },
  });
});
