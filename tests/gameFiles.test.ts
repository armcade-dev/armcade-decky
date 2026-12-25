import assert from "node:assert/strict";
import { test } from "node:test";
import type { GameDetail } from "../src/cli.ts";
import { fileGroups, totalSize } from "../src/gameFiles.ts";

const game = (over: Partial<GameDetail>): GameDetail =>
  ({
    path: "/roms/switch/Kart.nsp",
    files: ["/roms/switch/Kart.nsp"],
    size: 7 * 1024 ** 3,
    extras: [],
    problems: [],
    settings: [],
    ...over,
  }) as GameDetail;

test("a game alone is one group: its file and its size", () => {
  assert.deepEqual(fileGroups(game({})), [
    { kind: "game", size: 7 * 1024 ** 3, files: [{ name: "Kart.nsp" }], more: 0 },
  ]);
});

test("updates and DLC, and what was prepared, each get a group with what the CLI counted", () => {
  const groups = fileGroups(
    game({
      extras: ["/roms/updates/Kart [UPD].nsp", "/roms/updates/Kart [DLC].nsp"],
      extras_size: 4096,
      generated: {
        size: 3000,
        files: [
          { path: "/home/a/packs/0100/", size: 1000 },
          { path: "/home/a/packs/0100-work", size: 2000 },
        ],
      },
    }),
  );
  assert.deepEqual(groups.slice(1), [
    { kind: "extras", size: 4096, files: [{ name: "Kart [UPD].nsp" }, { name: "Kart [DLC].nsp" }], more: 0 },
    {
      kind: "generated",
      size: 3000,
      files: [
        { name: "0100", size: 1000 },
        { name: "0100-work", size: 2000 },
      ],
      more: 0,
    },
  ]);
});

test("sizes the CLI did not give are left out, not shown as zero", () => {
  const groups = fileGroups(
    game({ extras: ["/roms/updates/Kart [UPD].nsp"], generated: { files: [{ path: "/home/a/packs/0100" }] } }),
  );
  assert.equal(groups[1].size, undefined);
  assert.deepEqual(groups[2], {
    kind: "generated",
    size: undefined,
    files: [{ name: "0100", size: undefined }],
    more: 0,
  });
});

test("what an older or odd CLI answers never throws", () => {
  const odd = game({}) as unknown as Record<string, unknown>;
  delete odd.files;
  delete odd.extras;
  odd.size = "big";
  odd.generated = { size: -1, files: "none" };
  assert.deepEqual(fileGroups(odd as unknown as GameDetail), [
    { kind: "game", size: undefined, files: [{ name: "Kart.nsp" }], more: 0 },
  ]);
});

test("a game of many files names the first ones and counts the rest", () => {
  const tracks = Array.from({ length: 20 }, (_, i) => `/roms/psx/Game (Track ${i + 1}).bin`);
  const [own] = fileGroups(game({ files: tracks }));
  assert.equal(own.files.length, 6);
  assert.equal(own.more, 14);
});

test("entries that are no paths are left out, and a group of none with them", () => {
  const odd = game({}) as unknown as Record<string, unknown>;
  odd.files = [1, null];
  odd.path = undefined;
  odd.extras = [null, "/roms/updates/Kart [UPD].nsp"];
  odd.extras_size = 0;
  odd.generated = { files: [null, { size: 3 }, { path: "/home/a/packs/0100" }] };
  assert.deepEqual(fileGroups(odd as unknown as GameDetail), [
    { kind: "extras", size: 0, files: [{ name: "Kart [UPD].nsp" }], more: 0 },
    { kind: "generated", size: undefined, files: [{ name: "0100", size: undefined }], more: 0 },
  ]);
  odd.generated = null;
  odd.extras = null;
  assert.deepEqual(fileGroups(odd as unknown as GameDetail), []);
});

test("files of the same name in two folders are both listed", () => {
  const [own] = fileGroups(game({ files: ["/roms/psx/Disc 1/Game.cue", "/roms/psx/Disc 2/Game.cue"] }));
  assert.deepEqual(own.files, [{ name: "Game.cue" }, { name: "Game.cue" }]);
});

test("a group asked for whole names every file, the others still the first ones", () => {
  const many = (name: string) => Array.from({ length: 20 }, (_, i) => `/roms/${name} ${i + 1}`);
  const [own, extras] = fileGroups(game({ files: many("Track"), extras: many("DLC") }), "extras");
  assert.equal(own.more, 14);
  assert.equal(extras.files.length, 20);
  assert.equal(extras.more, 0);
});

test("the total adds every group, and is not given when one is not counted", () => {
  const generated = { size: 3000, files: [{ path: "/home/a/packs/0100", size: 3000 }] };
  const extras = ["/roms/updates/Kart [UPD].nsp"];
  assert.equal(totalSize(fileGroups(game({ size: 100, extras, extras_size: 20, generated }))), 3120);
  assert.equal(totalSize(fileGroups(game({ size: 100, extras, generated }))), undefined);
  assert.equal(totalSize([]), undefined);
});
