import assert from "node:assert/strict";
import { test } from "node:test";
import { programs } from "../src/emulators.ts";
import { filtered, hasOwn, joinLibrary, libraryDirs, platformCounts, withPlatform } from "../src/filter.ts";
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
      kind: "game",
      problems: [],
      own,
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
const all: Filter = { query: "" };
const names = (filter: Partial<Filter>) => filtered(library, { ...all, ...filter }).map((g) => g.shortcut.name);

test("games come by name", () => {
  assert.deepEqual(names({}), ["dump.xci", "Gradius", "mario kart", "Melee", "Zelda"]);
});

test("each filter narrows the list, and they combine", () => {
  assert.deepEqual(names({ system: "switch" }), ["dump.xci", "mario kart"]);
  assert.deepEqual(names({ problems: true }), ["Melee"]);
  assert.deepEqual(names({ query: " MARIO " }), ["mario kart"]);
  assert.deepEqual(names({ system: "switch", problems: true }), []);
});

test("a game the CLI says has an emulator or settings of its own has its own", () => {
  assert.equal(hasOwn(library[1]), true);
  assert.equal(hasOwn(library[0]), false);
});

test("a library lists each shortcut's folder once", () => {
  assert.deepEqual(libraryDirs(["/roms/gc/a.rvz", "/roms/ps2/b.chd", "/roms/gc/c.rvz", "/d.iso"]), [
    "/roms/gc",
    "/roms/ps2",
    "/",
  ]);
});

test("shortcuts are joined to the listing by path, with their platform's problems before their own", () => {
  const shortcut = (appid: number, path: string) => ({ appid, name: path, path });
  const item = (path: string, kind: "game" | "update", problems: { code: string; message: string }[] = []) => ({
    path,
    system: "ps3",
    systems: ["ps3"],
    title: path,
    kind,
    files: [path],
    size: 1,
    problems,
  });
  const key = { code: "disc_key_missing", message: "" };
  const firmware = { code: "system_files_missing", message: "" };
  const joined = joinLibrary(
    [shortcut(1, "/r/a.iso"), shortcut(2, "/r/gone.iso"), shortcut(3, "/r/x.txt"), shortcut(4, "/r/u.pkg")],
    (appid) => appid === 1,
    [item("/r/a.iso", "game", [key]), { path: "/r/x.txt", reason: "unknown" }, item("/r/u.pkg", "update")],
    [{ system: "ps3", choice: "default", problems: [firmware] }],
  );
  assert.deepEqual(joined[0].game?.problems, [firmware, key]);
  assert.equal(joined[0].hidden, true);
  assert.deepEqual(
    joined.slice(1).map((g) => [g.hidden, g.game, g.error?.code]),
    [
      [false, undefined, "game_missing"],
      [false, undefined, "game_unknown"],
      [false, undefined, "game_unknown"],
    ],
  );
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

test("a game another emulator runs has that emulator's problems, not its platform's", () => {
  const problem = (code: string) => ({ code, params: {}, message: "" });
  const systems = [
    { system: "switch", emulator: "eden", choice: "default", problems: [problem("system_files_missing")] },
  ];
  const emulators = [{ id: "banana-native", problems: [problem("emulator_missing")] }];
  const game = (path: string, emulator?: string, problems: ReturnType<typeof problem>[] = []) =>
    ({ path, system: "switch", emulator, problems }) as unknown as Game;
  const codes = (games: Game[]) => games.map((g) => g.problems.map((p) => p.code));
  assert.deepEqual(
    codes(
      withPlatform(
        [
          game("/r/a.nup", "banana-native", [problem("game_not_prepared")]),
          game("/r/b.nsp", "eden"),
          game("/r/c.nsp"), // a CLI that does not say what runs it: its platform's
        ],
        systems,
        emulators,
      ),
    ),
    [["emulator_missing", "game_not_prepared"], ["system_files_missing"], ["system_files_missing"]],
  );
});
