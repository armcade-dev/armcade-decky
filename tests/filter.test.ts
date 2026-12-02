import assert from "node:assert/strict";
import { test } from "node:test";
import { programs } from "../src/emulators.ts";
import { filtered, hasOwn, platformCounts } from "../src/filter.ts";
import type { Filter, LibraryGame } from "../src/filter.ts";

function game(name: string, system: string, more: Partial<LibraryGame> & { own?: boolean; identity?: string } = {}) {
  const { own, identity = "id", ...rest } = more;
  return {
    shortcut: { appid: name.length, name, path: `/roms/${system}/${name}.rom` },
    hidden: false,
    game: {
      path: "",
      system,
      title: name,
      identity,
      problems: [],
      extras: [],
      emulator_choice: "default",
      settings: [{ key: "render_scale", value: "2", from: own ? "game" : "emulator" }],
    },
    ...rest,
  } as LibraryGame;
}

const gone = { code: "game_missing", message: "" };
const library = [
  game("Zelda", "gc"),
  game("mario kart", "switch", { own: true }),
  game("Gradius", "ps2", { hidden: true }),
  game("dump.xci", "switch", { identity: "" }),
  { shortcut: { appid: 99, name: "Melee", path: "/roms/gc/Melee.rvz" }, hidden: false, error: gone },
];
const systems = ["switch", "gc", "ps2"];
const all: Filter = { show: "all", query: "", order: "name" };
const names = (filter: Partial<Filter>) =>
  filtered(library, { ...all, ...filter }, systems).map((g) => g.shortcut.name);

test("games come by name, or by platform then name", () => {
  assert.deepEqual(names({}), ["dump.xci", "Gradius", "mario kart", "Melee", "Zelda"]);
  assert.deepEqual(names({ order: "platform" }), ["dump.xci", "mario kart", "Zelda", "Gradius", "Melee"]);
});

test("each filter narrows the list, and they combine", () => {
  assert.deepEqual(names({ system: "switch" }), ["dump.xci", "mario kart"]);
  assert.deepEqual(names({ show: "problems" }), ["Melee"]);
  assert.deepEqual(names({ show: "hidden" }), ["Gradius"]);
  assert.deepEqual(names({ show: "own" }), ["mario kart"]);
  assert.deepEqual(names({ show: "unidentified" }), ["dump.xci"]);
  assert.deepEqual(names({ query: " MARIO " }), ["mario kart"]);
  assert.deepEqual(names({ system: "gc", show: "own" }), []);
});

test("a game with its own emulator has settings of its own", () => {
  const g = game("x", "gc");
  g.game!.emulator_choice = "game";
  assert.equal(hasOwn(g), true);
  assert.equal(hasOwn(library[0]), false);
});

test("platforms with games are counted, in the systems' order; a game the CLI cannot show has none", () => {
  assert.deepEqual(platformCounts(library, systems), [
    ["switch", 2],
    ["gc", 1],
    ["ps2", 1],
  ]);
});

test("builds are grouped under their program, named after its main build", () => {
  const build = (id: string, adapter: string, name: string, systems: string[]) =>
    ({ id, adapter, name, systems, installed: false, problems: [] }) as any;
  const list = [
    build("eden-nightly", "eden", "Eden nightly", ["switch"]),
    build("eden", "eden", "Eden", ["switch"]),
    build("dolphin", "dolphin", "Dolphin", ["gc", "wii"]),
  ];
  const [eden, dolphin] = programs(list);
  assert.deepEqual([eden.name, eden.builds.length, eden.systems], ["Eden", 2, ["switch"]]);
  assert.deepEqual([dolphin.name, dolphin.systems], ["Dolphin", ["gc", "wii"]]);
});
