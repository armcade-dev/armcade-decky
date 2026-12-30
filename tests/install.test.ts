import assert from "node:assert/strict";
import { test } from "node:test";
import {
  copied,
  defaultDest,
  gameDirs,
  installDir,
  kept,
  libraryRoots,
  mayLeave,
  lacks,
  needed,
  notGames,
  remaining,
  rootOf,
  toInstall,
  untoldMissing,
  unknown,
  updatesDest,
} from "../src/install.ts";

test("a game is installed into its system's folder of the root", () => {
  assert.equal(installDir("/run/media/armada/SANDISK", "psx"), "/run/media/armada/SANDISK/ROMs/psx");
  assert.equal(installDir("/home/armada/", "switch"), "/home/armada/ROMs/switch");
});

test("an emulator's game folders are its systems' in every root", () => {
  const roots = [{ path: "/home/armada" }, { path: "/run/media/armada/SD/" }];
  assert.deepEqual(gameDirs(roots, ["gc", "wii"]), [
    "/home/armada/ROMs/gc",
    "/home/armada/ROMs/wii",
    "/run/media/armada/SD/ROMs/gc",
    "/run/media/armada/SD/ROMs/wii",
  ]);
  assert.deepEqual(gameDirs([], ["gc"]), []);
});

test("needed is the size of the games to copy", () => {
  assert.equal(needed([{ size: 10 }, { size: 5 }]), 15);
  assert.equal(needed([]), 0);
});

test("a game's root is the deepest one holding it", () => {
  const roots = [{ path: "/home/armada" }, { path: "/run/media/armada/SD" }, { path: "/run/media/armada/SD2" }];
  assert.equal(rootOf("/run/media/armada/SD2/ROMs/psx/a.chd", roots)?.path, "/run/media/armada/SD2");
  assert.equal(rootOf("/home/armada/ROMs/gc/a.rvz", roots)?.path, "/home/armada");
  assert.equal(rootOf("/mnt/other/a.rvz", roots), undefined);
});

test("unknown candidates are the ones neither in the library nor rejected before", () => {
  const found = unknown(["/r/a.chd", "/r/b.chd", "/r/c.nsp"], new Set(["/r/a.chd"]), new Set(["/r/c.nsp"]));
  assert.deepEqual(found, ["/r/b.chd"]);
});

test("only what the CLI says is not a game is rejected for good", () => {
  const items = [
    { path: "/r/a.chd", kind: "game" },
    { path: "/r/b.nsp", kind: "update" },
    { path: "/r/c.iso", reason: "unreadable" },
    { path: "/r/d.iso", reason: "missing" },
    { path: "/r/e.bin", reason: "unknown" },
  ];
  const paths = ["/r/a.chd", "/r/b.nsp", "/r/c.iso", "/r/d.iso", "/r/e.bin", "/r/f.cue"];
  assert.deepEqual(notGames(paths, items), ["/r/b.nsp", "/r/e.bin", "/r/f.cue"]);
});

test("the discs of a game recognised as one are not rejected", () => {
  const discs = ["/r/Game (Disc 1).chd", "/r/Game (Disc 2).chd"];
  assert.deepEqual(notGames([...discs, "/r/x.bin"], [{ path: "/r/Game.m3u", kind: "game", files: discs }]), [
    "/r/x.bin",
  ]);
});

test("what is installed is each wanted platform's missing emulator, or a frontend's missing cores", () => {
  const missing = (code: string, core?: string) => ({ code, params: core ? { core } : {}, message: "" });
  const systems = [
    { system: "switch", emulator: "eden", choice: "default", problems: [missing("emulator_missing")] },
    { system: "psx", emulator: "retroarch", choice: "default", problems: [missing("core_missing", "pcsx")] },
    { system: "n64", emulator: "retroarch", choice: "default", problems: [missing("core_missing", "mupen")] },
    { system: "gc", emulator: "dolphin", choice: "default", problems: [missing("system_files_missing")] },
    { system: "ps2", emulator: "armsx2", choice: "default", problems: [missing("emulator_missing")] },
  ];
  assert.deepEqual(
    [...toInstall(systems, [{ system: "switch" }, { system: "psx" }, { system: "n64" }, { system: "gc" }])],
    [
      ["eden", []],
      ["retroarch", ["pcsx", "mupen"]],
    ],
  );
});

test("a game is kept by the plugin when it is in a root's ROMs folder", () => {
  const roots = [{ path: "/home/armada" }, { path: "/run/media/armada/SD" }];
  assert.equal(kept("/run/media/armada/SD/ROMs/psx/a.chd", roots), true);
  assert.equal(kept("/home/armada/ROMs/gc/a.rvz", roots), true);
  assert.equal(kept("/home/armada/Downloads/a.rvz", roots), false);
  assert.equal(kept("/run/media/armada/WD/ROMs/psx/a.chd", roots), false); // not a root: it cannot be written
  assert.equal(kept("/home/armada/ROMsOld/a.rvz", roots), false);
});

test("games on a disk that may go away are copied by default, to the roomiest of the library's", () => {
  const all = [
    { path: "/home/armada", free: 10 },
    { path: "/run/media/armada/SD", free: 50 },
    { path: "/run/media/armada/USB", free: 90 },
  ];
  const volumes = [
    { path: "/run/media/armada/SD", usb: false },
    { path: "/run/media/armada/USB", usb: true },
    { path: null, usb: true }, // not mounted
  ];
  // A USB disk is no place to keep games, even one that can be written.
  const library = libraryRoots(all, volumes);
  assert.deepEqual(library, all.slice(0, 2));
  assert.equal(defaultDest(["/run/media/armada/USB/ROMs/n3ds/a.3ds"], library), "/run/media/armada/SD");
  assert.equal(defaultDest(["/run/media/armada/WD/3ds/a.3ds"], library), "/run/media/armada/SD");
  assert.equal(defaultDest(["/run/media/armada/WD/3ds/a.3ds"], []), null);
  // Games that stay within reach are left where they are, in a ROMs folder or not.
  assert.equal(defaultDest(["/run/media/armada/SD/dumps/a.3ds", "/home/armada/Downloads/b.iso"], library), null);
  assert.equal(mayLeave("/run/media/armada/SD/dumps/a.3ds", library), false);
  assert.equal(mayLeave("/run/media/armada/USB/ROMs/n3ds/a.3ds", library), true);
});

test("a copy of several games goes forward by their bytes, not by how many", () => {
  // 1 GB and 3 GB: half of the second one is 2.5 of 4.
  assert.equal(copied(0, 1, 1, 4), 0.25);
  assert.equal(copied(1, 3, 0.5, 4), 0.625);
  assert.equal(copied(0, 0, 0, 0), 0);
});

test("the time left follows the pace so far, and is not guessed from too little", () => {
  // A quarter in 30 s: three more quarters take 90 s.
  assert.equal(remaining(30, 0.25), 90);
  assert.equal(remaining(2, 0.25), undefined); // just started
  assert.equal(remaining(30, 0.01), undefined); // hardly moved
  assert.equal(remaining(30, 1), undefined); // done
});

test("updates go to the emulator's folder when it can be written, else next to most of the games", () => {
  const home = { path: "/home/armada" };
  const sd = { path: "/run/media/armada/SD" };
  const usb = { path: "/run/media/armada/USB" };
  const games = [
    "/run/media/armada/SD/ROMs/switch/a.nsp",
    "/run/media/armada/SD/ROMs/switch/b.nsp",
    "/home/armada/c.nsp",
  ];
  assert.deepEqual(updatesDest("switch", "/run/media/armada/USB/updates", [home, sd, usb], [home, sd], games), {
    dir: "/run/media/armada/USB/updates",
    set: false,
  });
  // A read-only disk is not among the writable roots.
  assert.deepEqual(updatesDest("switch", "/run/media/armada/RO/updates", [home, sd], [home, sd], games), {
    dir: "/run/media/armada/SD/ROMs/switch_updates",
    set: true,
  });
  assert.deepEqual(updatesDest("switch", "", [home, sd], [home, sd], []), {
    dir: "/home/armada/ROMs/switch_updates",
    set: true,
  });
  // Each platform has a folder of its own: PSP DLC is no Switch update.
  const psp = ["/run/media/armada/SD/ROMs/psp/Rock Band Unplugged (USA).iso"];
  assert.deepEqual(updatesDest("psp", "", [home, sd], [home, sd], psp), {
    dir: "/run/media/armada/SD/ROMs/psp_updates",
    set: true,
  });
});

test("a game another emulator than its platform's runs has that one installed, not its platform's", () => {
  const missing = { code: "emulator_missing", params: {}, message: "" };
  const systems = [{ system: "switch", emulator: "eden", choice: "default", problems: [missing] }];
  const emulators = [
    { id: "eden", problems: [missing] },
    { id: "banana-native", problems: [missing] },
    { id: "eden-nightly", problems: [] },
  ];
  const nup = { system: "switch", emulator: "banana-native" };
  assert.deepEqual([...toInstall(systems, [nup, nup], emulators)], [["banana-native", []]]);
  // With a game of the platform's emulator too, both; one already installed is not installed again.
  assert.deepEqual(
    [...toInstall(systems, [nup, { system: "switch", emulator: "eden" }], emulators)],
    [
      ["eden", []],
      ["banana-native", []],
    ],
  );
  assert.deepEqual([...toInstall(systems, [{ system: "switch", emulator: "eden-nightly" }], emulators)], []);
});

test("an emulator whose install was cancelled is told of when no platform tells it", () => {
  const missing = (id: string) => ({ code: "emulator_missing", params: { emulator: id, build: id }, message: "" });
  const old = { code: "emulator_missing", params: { emulator: "dolphin" }, message: "" }; // a CLI without `build`
  const list = [
    { id: "eden", problems: [missing("eden")] },
    { id: "dolphin", problems: [old] },
    { id: "eden-nightly", problems: [missing("eden-nightly")] },
    { id: "rpcs3", problems: [] }, // installed after all, before the cancel
  ];
  const told = [missing("eden"), old];
  assert.deepEqual(untoldMissing(["eden", "dolphin", "eden-nightly", "rpcs3", "gone"], told, list), [
    missing("eden-nightly"),
  ]);
  assert.deepEqual(untoldMissing([], told, list), []);
});

test("a build lacks something while it is not installed, or one of the cores asked for is not", () => {
  const list = [
    { id: "eden", installed: true },
    { id: "dolphin", installed: false },
    {
      id: "retroarch",
      installed: true,
      cores: [
        { id: "mgba", name: "mGBA", installed: "1" },
        { id: "mesen", name: "Mesen" },
      ],
    },
  ];
  assert.equal(lacks(list, "eden", []), false);
  assert.equal(lacks(list, "dolphin", []), true);
  assert.equal(lacks(list, "retroarch", ["mgba"]), false);
  assert.equal(lacks(list, "retroarch", ["mgba", "mesen"]), true);
  assert.equal(lacks(list, "unknown", []), true);
});
