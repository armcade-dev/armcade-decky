import assert from "node:assert/strict";
import { test } from "node:test";
import {
  biosSystem,
  currentPath,
  gameId,
  gamePath,
  isCliShortcut,
  launchOptions,
  onAppsChanged,
  openedEmulator,
  openOptions,
  relaunched,
  present,
  repointed,
  whenKnown,
  withAdded,
} from "../src/steam.ts";

const armada = "/usr/libexec/armada/armada-game-launch %command% ";

test("a path survives quoting, with ArmadaOS' prefix or without", () => {
  for (const path of [
    "/run/media/armada/SANDISK/ROMs/switch/Mario Kart 8 Deluxe.nsp",
    "/roms/gc/Tony Hawk's Pro Skater 4.rvz",
    '/roms/ps2/"Quoted" $HOME `x` \\ (Europe).iso',
  ]) {
    assert.equal(gamePath(launchOptions(path)), path);
    assert.equal(gamePath(armada + launchOptions(path)), path);
  }
});

test("options that do not run one game have no path", () => {
  for (const options of [
    "",
    "%command%",
    "run --bios ps2",
    "emulators open dolphin",
    "run 'a' 'b'",
    "run 'unterminated",
    "rerun 'a'",
  ]) {
    assert.equal(gamePath(options), undefined, options);
  }
});

test("paths quoted by hand are read too", () => {
  assert.equal(gamePath('run "/roms/a b.iso"'), "/roms/a b.iso");
  assert.equal(gamePath("run /roms/a\\ b.iso"), "/roms/a b.iso");
});

test("a BIOS shortcut names its system", () => {
  assert.equal(biosSystem(armada + "run --bios ps2"), "ps2");
  assert.equal(biosSystem("run --bios ps2"), "ps2");
  assert.equal(biosSystem(launchOptions("/roms/ps2/a.iso")), undefined);
});

test("a shortcut opening an emulator names it", () => {
  assert.equal(openedEmulator(armada + "emulators open eden-nightly"), "eden-nightly");
  assert.equal(openedEmulator("emulators open dolphin"), "dolphin");
  assert.equal(openedEmulator("run --bios ps2"), undefined);
  assert.equal(openedEmulator(launchOptions("/roms/wii/emulators open dolphin")), undefined);
  assert.equal(openedEmulator(openOptions("dolphin", ["/home/armada/ROMs/gc"])), "dolphin");
});

test("a shortcut left by an earlier run takes the options, keeping what came before them", () => {
  const old = openOptions("dolphin", ["/a"]);
  const now = openOptions("dolphin", ["/a", "/b"]);
  assert.equal(relaunched(armada + old, now), armada + now);
  assert.equal(relaunched(old, now), now);
  assert.equal(relaunched(armada + now, now), undefined);
  assert.equal(relaunched("run --bios ps2", "run --bios ps2"), undefined);
});

test("an emulator opens on the library's folders, each quoted", () => {
  assert.equal(openOptions("dolphin", []), "emulators open dolphin");
  assert.equal(
    openOptions("dolphin", ["/home/armada/ROMs/gc", "/run/media/My SD/ROMs/wii"]),
    "emulators open dolphin --games-dir '/home/armada/ROMs/gc' --games-dir '/run/media/My SD/ROMs/wii'",
  );
});

test("a shortcut's game ID", () => {
  assert.equal(gameId(1), "4328521728");
});

test("a moved game keeps what its launch options had before the run", () => {
  assert.equal(
    repointed(armada + launchOptions("/a/old.iso"), "/b/it's new.iso"),
    armada + launchOptions("/b/it's new.iso"),
  );
  assert.equal(repointed(launchOptions("/a/old.iso"), "/b/new.iso"), launchOptions("/b/new.iso"));
  assert.equal(repointed("run --bios ps2", "/b/new.iso"), undefined);
});

test("a shortcut runs the CLI by its exe, quoted or not; one just removed has no details to say so", () => {
  const cli = "/home/u/.local/share/armcade/bin/armcade";
  assert.equal(isCliShortcut({ strShortcutExe: cli }, cli), true);
  assert.equal(isCliShortcut({ strShortcutExe: `"${cli}"` }, cli), true);
  assert.equal(isCliShortcut({ strShortcutExe: "/usr/bin/retroarch" }, cli), false);
  assert.equal(isCliShortcut({}, cli), false);
});

test("a shortcut just removed is not given, even while Steam still lists it", () => {
  const shortcuts = [
    { appid: 1, name: "Blur", path: "/roms/ps3/Blur" },
    { appid: 2, name: "LittleBigPlanet", path: "/roms/ps3/LBP" },
  ];
  assert.deepEqual(
    present(shortcuts, new Set([1])).map((s) => s.appid),
    [2],
  );
  assert.equal(present(shortcuts, new Set()).length, 2);
});

test("a moved game is at its new path at once, and Steam's own answer takes over when it agrees", () => {
  const moved = new Map([[7, "/b/new.iso"]]);
  assert.equal(currentPath(7, armada + launchOptions("/a/old.iso"), moved), "/b/new.iso");
  assert.equal(currentPath(8, launchOptions("/a/other.iso"), moved), "/a/other.iso");
  assert.equal(currentPath(7, launchOptions("/b/new.iso"), moved), "/b/new.iso");
  assert.equal(moved.has(7), false);
  assert.equal(currentPath(7, "run --bios ps2", new Map([[7, "/b/new.iso"]])), undefined);
});

test("a game just added is in the library before Steam lists it, and once when it does", () => {
  const listed = [{ appid: 1, name: "Mario Kart 7", path: "/roms/n3ds/mk7.3ds" }];
  const pending = new Map([
    [1, { name: "Mario Kart 7", path: "/roms/n3ds/mk7.3ds" }],
    [2, { name: "Super Mario 3D Land", path: "/roms/n3ds/sm3dl.3ds" }],
  ]);
  const land = { appid: 2, name: "Super Mario 3D Land", path: "/roms/n3ds/sm3dl.3ds" };
  assert.deepEqual(withAdded(listed, pending), [...listed, land]);
  // Steam caught up: what it says of the shortcut (a new name, another path) is what counts.
  const renamed = { ...land, name: "3D Land" };
  assert.deepEqual(withAdded([...listed, renamed], pending), [...listed, renamed]);
  assert.equal(pending.size, 0);
});

test("app changes are heard through one registration, called on SteamClient.Apps as Steam requires", async () => {
  const heard: (() => void)[] = [];
  const apps = {
    RegisterForAppOverviewChanges(this: unknown, callback: () => void) {
      if (this !== apps) throw new Error("Unknown method");
      heard.push(callback); // and gives nothing to unregister with
    },
  };
  const known = new Set<number>();
  const appStore = { GetAppOverviewByAppID: (appid: number) => (known.has(appid) ? {} : null) };
  Object.assign(globalThis, { SteamClient: { Apps: apps }, window: { appStore } });
  const change = async () => {
    for (const callback of heard) callback();
    await new Promise((resolve) => setTimeout(resolve));
  };

  let changes = 0;
  const stop = onAppsChanged(() => changes++);
  let times = 0;
  whenKnown([1], () => times++);
  assert.equal(heard.length, 1);
  await change();
  assert.deepEqual([changes, times], [1, 0]);
  known.add(1);
  await change();
  await change();
  assert.deepEqual([changes, times], [3, 1]);
  stop();
  await change();
  assert.equal(changes, 3);
});
