import assert from "node:assert/strict";
import { test } from "node:test";
import {
  gameRows,
  gamesIn,
  isPlace,
  matching,
  places,
  toSearch,
  toggle,
  trail,
  WINDOW,
  windowTo,
} from "../src/places.ts";

const volume = (name: string, path: string | null, usb = true) => ({
  device: `/dev/${name}`,
  name,
  fstype: "exfat",
  size: 1,
  usb,
  path,
  free: path === null ? null : 5,
  writable: false,
});
const internal = { path: "/home/armada", name: "", removable: false, total: 9, free: 3 };

test("the picker starts from internal storage and every volume, mounted or not", () => {
  assert.deepEqual(places(internal, [volume("WD", null), volume("SD", "/run/media/armada/SD", false)]), [
    { kind: "internal", name: "", path: "/home/armada", free: 3 },
    { kind: "usb", name: "WD", device: "/dev/WD" },
    { kind: "card", name: "SD", device: "/dev/SD", path: "/run/media/armada/SD", free: 5 },
  ]);
});

test("going up from a place leads back to the places", () => {
  const all = places(internal, [volume("SD", "/run/media/armada/SD")]);
  assert.equal(isPlace("/run/media/armada/SD", all), true);
  assert.equal(isPlace("/run/media/armada/SD/ROMs", all), false);
});

test("a folder is shown from its place down", () => {
  const all = places(internal, [volume("SD", "/run/media/armada/SD")]);
  assert.equal(trail("/run/media/armada/SD/ROMs/psx", all, "Internal"), "SD › ROMs › psx");
  assert.equal(trail("/home/armada", all, "Internal"), "Internal");
  assert.equal(trail("/home/armada/Games", all, "Internal"), "Internal › Games");
  assert.equal(trail("/home/armadas", all, "Internal"), "/home/armadas");
  assert.equal(trail("/usr/share", all, "Internal"), "/usr/share");
});

test("a folder of games lists its folders, then its games; a folder that is a game is a game", () => {
  const entries = [
    { name: "Dump BCES00611", path: "/r/Dump BCES00611", dir: true },
    { name: "saves", path: "/r/saves", dir: true },
  ];
  const candidates = [
    { path: "/r/Dump BCES00611", title: "Dump", systems: ["ps3"] },
    { path: "/r/Patapon (Europe).chd", title: "Patapon", systems: ["psp"] },
  ];
  assert.deepEqual(gameRows(entries, candidates), [
    { kind: "folder", name: "saves", path: "/r/saves" },
    { kind: "game", name: "Dump", path: "/r/Dump BCES00611", file: "Dump BCES00611" },
    { kind: "game", name: "Patapon", path: "/r/Patapon (Europe).chd", file: "Patapon (Europe).chd" },
  ]);
});

test("games are counted in the place they are in: a card inside the home folder is the card", () => {
  const all = places(internal, [volume("SD", "/home/armada/sd"), volume("WD", null)]);
  const games = [
    { path: "/home/armada/ROMs/gc/a.rvz", size: 2 },
    { path: "/home/armada/ROMs/gc/b.rvz", size: 3 },
    { path: "/home/armada/sd/ROMs/ps2/c.chd", size: 7 },
    { path: "/mnt/elsewhere/d.iso", size: 11 },
  ];
  assert.deepEqual(
    [...gamesIn(games, all)],
    [
      ["/home/armada", { count: 2, size: 5 }],
      ["/home/armada/sd", { count: 1, size: 7 }],
    ],
  );
});

test("the picker draws whole windows of rows, enough for the one to focus", () => {
  assert.equal(windowTo(-1), WINDOW);
  assert.equal(windowTo(0), WINDOW);
  assert.equal(windowTo(WINDOW - 1), WINDOW);
  assert.equal(windowTo(WINDOW), 2 * WINDOW);
  assert.equal(windowTo(5 * WINDOW + 3), 6 * WINDOW);
});

test("the picker's search keeps the rows with the query in their name or file, whatever the case", () => {
  const rows = [
    { kind: "folder" as const, name: "Mario hacks", path: "/r/Mario hacks" },
    { kind: "game" as const, name: "Super Mario Bros.", path: "/r/smb.zip", file: "smb.zip" },
    { kind: "game" as const, name: "Zelda", path: "/r/Zelda (USA).zip", file: "Zelda (USA).zip" },
  ];
  assert.deepEqual(matching(rows, "  "), rows);
  assert.deepEqual(matching(rows, "MARIO"), rows.slice(0, 2));
  assert.deepEqual(matching(rows, "(usa)"), [rows[2]]);
  assert.deepEqual(matching(rows, "metroid"), []);
});

test("a pick of games searches the files and folders ticked, in the folder's order, or else the whole folder", () => {
  const rows = [
    { kind: "folder" as const, name: "gb", path: "/r/gb" },
    { kind: "folder" as const, name: "nes", path: "/r/nes" },
    { kind: "game" as const, name: "Tetris", path: "/r/tetris.zip", file: "tetris.zip" },
  ];
  assert.deepEqual(toSearch("/r", rows, new Set(["/r/tetris.zip", "/r/gb"])), ["/r/gb", "/r/tetris.zip"]);
  assert.deepEqual(toSearch("/r", rows, new Set()), ["/r"]);
});

test("a tick toggles the same on a game and a folder, and a mixed pick searches both", () => {
  const rows = [
    { kind: "folder" as const, name: "gb", path: "/r/gb" },
    { kind: "game" as const, name: "Tetris", path: "/r/tetris.zip", file: "tetris.zip" },
  ];
  const before = new Set<string>();
  const ticked = toggle(toggle(before, "/r/tetris.zip"), "/r/gb");
  assert.deepEqual(before, new Set());
  assert.deepEqual(toSearch("/r", rows, ticked), ["/r/gb", "/r/tetris.zip"]);
  assert.deepEqual(toSearch("/r", rows, toggle(ticked, "/r/gb")), ["/r/tetris.zip"]);
});
