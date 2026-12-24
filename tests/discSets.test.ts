import assert from "node:assert/strict";
import { test } from "node:test";
import type { Game } from "../src/cli.ts";
import { isSetPath, sameEntries, setMoves } from "../src/discSets.ts";
import { joinLibrary } from "../src/filter.ts";
import type { Shortcut } from "../src/steam.ts";

const disc = (n: number) => `/roms/gc/Killer7 (Europe) (Disc ${n}).rvz`;
const set: Game = {
  path: "/roms/gc/Killer7 (Europe).m3u",
  system: "gc",
  systems: ["gc"],
  title: "Killer7",
  kind: "game",
  files: [disc(1), disc(2)],
  size: 2,
  problems: [],
  discs: [1, 2].map((n) => ({ path: disc(n), disc: n, files: [disc(n)], size: 1 })),
};
const written: Game = { ...set, files: [set.path, disc(1), disc(2)] };
const alone: Game = {
  ...set,
  path: "/roms/gc/Melee.rvz",
  title: "Melee",
  files: ["/roms/gc/Melee.rvz"],
  discs: undefined,
};
const shortcut = (appid: number, path: string) => ({ appid, name: "Killer7", path });

test("a set takes the entry of its first disc that has one; the others are spare", () => {
  const [one, two] = [shortcut(1, disc(1)), shortcut(2, disc(2))];
  assert.deepEqual(setMoves([two, one, shortcut(3, alone.path)], [alone, set]), {
    moves: [{ shortcut: one, to: set.path }],
    spare: [two],
  });
  assert.deepEqual(setMoves([two], [set]), { moves: [{ shortcut: two, to: set.path }], spare: [] });
});

test("a set with its own entry moves none: what is left on its discs is spare", () => {
  const own = shortcut(1, set.path);
  for (const listed of [set, written]) {
    assert.deepEqual(setMoves([own, shortcut(2, disc(2))], [listed]), { moves: [], spare: [shortcut(2, disc(2))] });
    assert.deepEqual(setMoves([own], [listed]), { moves: [], spare: [] });
  }
});

test("only sets move entries: not a game of several files, nor what is no game", () => {
  const tracks: Game = { ...alone, path: "/roms/psx/a.cue", files: ["/roms/psx/a.cue", "/roms/psx/a.bin"] };
  const items = [alone, tracks, { path: "/roms/gc/notes.txt", reason: "unknown" }];
  const shortcuts = [shortcut(1, alone.path), shortcut(2, "/roms/gc/gone.iso"), shortcut(3, "/roms/psx/a.bin")];
  assert.deepEqual(setMoves(shortcuts, items), {
    moves: [],
    spare: [],
  });
});

test("an entry on a disc shows as its set, not as a game missing", () => {
  const [onDisc] = joinLibrary([shortcut(2, disc(2))], () => false, [set], []);
  assert.equal(onDisc.error, undefined);
  assert.equal(onDisc.game?.path, set.path);
  // Listed apart (sets off), a disc is the game it is; the set's own entry is then missing.
  const discs = [1, 2].map((n) => ({ ...alone, path: disc(n), files: [disc(n)] }));
  const [apart, gone] = joinLibrary([shortcut(2, disc(2)), shortcut(1, set.path)], () => false, discs, []);
  assert.equal(apart.game?.path, disc(2));
  assert.equal(gone.error?.code, "game_missing");
});

test("a set is told by its playlist's name", () => {
  assert.ok(isSetPath("/roms/gc/Killer7 (Europe).m3u"));
  assert.ok(isSetPath("/roms/psx/GAME.M3U"));
  assert.ok(!isSetPath(disc(1)));
});

test("the same entries read again are not asked about twice; others are", () => {
  const entry = (appid: number) => ({ appid }) as Shortcut;
  assert.equal(sameEntries([entry(1), entry(2)], [entry(2), entry(1)]), true);
  assert.equal(sameEntries([entry(1)], [entry(1), entry(2)]), false);
  assert.equal(sameEntries([entry(1)], [entry(2)]), false);
  assert.equal(sameEntries([], [entry(1)]), false);
});
