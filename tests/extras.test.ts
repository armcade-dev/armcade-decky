import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Extra,
  extrasIn,
  matchExtras,
  nameClash,
  readsExtras,
  release,
  systemOf,
  ticked,
  updateVersion,
} from "../src/extras.ts";

const zelda = "switch:01007EF00011E000";
const mario = "switch:0100152000022000";
const extra = (path: string, kind: Extra["kind"], base: string, own: string, version?: number): Extra => ({
  path,
  kind,
  base,
  identity: own,
  version,
  title: path,
  files: [path],
  size: 1,
});
const games = [
  { identity: zelda, title: "Zelda" },
  { identity: mario, title: "Mario" },
];

test("extras go to their game of the library; the rest are counted", () => {
  const found = [
    extra("/usb/zelda-v1.nsp", "update", zelda, "switch:01007EF00011E800", 65536),
    extra("/usb/other-v1.nsp", "update", "switch:0100AAAA00000000", "switch:0100AAAA00000800", 65536),
  ];
  const { games: matched, others } = matchExtras(found, games, []);
  assert.deepEqual(
    matched.map((g) => [g.title, g.offers.map((o) => o.extra.path)]),
    [["Zelda", ["/usb/zelda-v1.nsp"]]],
  );
  assert.equal(others, 1);
});

test("the newest update and every DLC are ticked, newest first", () => {
  const found = [
    extra("/usb/zelda-v1.nsp", "update", zelda, "switch:01007EF00011E800", 65536),
    extra("/usb/zelda-dlc.nsp", "dlc", zelda, "switch:01007EF00011F001"),
    extra("/usb/zelda-v3.nsp", "update", zelda, "switch:01007EF00011E800", 196608),
  ];
  const [entry] = matchExtras(found, games, []).games;
  assert.deepEqual(
    entry.offers.map((o) => [o.extra.path, o.picked]),
    [
      ["/usb/zelda-v3.nsp", true],
      ["/usb/zelda-v1.nsp", false],
      ["/usb/zelda-dlc.nsp", true],
    ],
  );
});

test("what the updates folder has is shown as there and left unticked", () => {
  const found = [
    extra("/usb/zelda-v3.nsp", "update", zelda, "switch:01007EF00011E800", 196608),
    extra("/usb/zelda-dlc.nsp", "dlc", zelda, "switch:01007EF00011F001"),
  ];
  const present = [
    extra("/sd/ROMs/switch_updates/renamed.nsp", "update", zelda, "switch:01007EF00011E800", 196608),
    extra("/sd/ROMs/switch_updates/zelda-dlc.nsp", "dlc", zelda, "switch:01007EF00011F001"),
  ];
  const [entry] = matchExtras(found, games, present).games;
  assert.deepEqual(
    entry.offers.map((o) => [o.present, o.picked]),
    [
      [true, false],
      [true, false],
    ],
  );
});

test("an update older than the one there is not ticked", () => {
  const found = [extra("/usb/mario-v1.nsp", "update", mario, "switch:0100152000022800", 65536)];
  const present = [extra("/sd/u/mario-v2.nsp", "update", mario, "switch:0100152000022800", 131072)];
  const [entry] = matchExtras(found, games, present).games;
  assert.deepEqual(
    entry.offers.map((o) => [o.present, o.picked]),
    [[false, false]],
  );
});

test("an extra with problems is offered but never ticked: the newest that plays is", () => {
  const sun = "n3ds:0004000000164800";
  const games3ds = [{ identity: sun, title: "Pokémon Sun" }];
  const encrypted = { code: "game_encrypted", params: { path: "/sd/sun.cia" }, message: "" };
  const found = [
    { ...extra("/sd/sun-v2.4.0.piratelegit.cia", "update", sun, "n3ds:0004000E00164800", 2112), problems: [encrypted] },
    extra("/sd/sun-v2.4.0.decrypted.cia", "update", sun, "n3ds:0004000E00164800", 2112),
    { ...extra("/sd/sun-dlc.cia", "dlc", sun, "n3ds:0004008C00164800"), problems: [encrypted] },
  ];
  const [entry] = matchExtras(found, games3ds, []).games;
  assert.deepEqual(
    entry.offers.map((o) => [o.extra.path, o.picked]),
    [
      ["/sd/sun-v2.4.0.piratelegit.cia", false],
      ["/sd/sun-v2.4.0.decrypted.cia", true],
      ["/sd/sun-dlc.cia", false],
    ],
  );
});

test("an update's release number is its version over 65536", () => {
  assert.equal(release(0), 0);
  assert.equal(release(65536), 1);
  assert.equal(release(1507328), 23);
});

test("an update is known by its release on Switch, its version on 3DS", () => {
  assert.equal(updateVersion(extra("/usb/zelda-v3.nsp", "update", zelda, "switch:01007EF00011E800", 196608)), "3");
  const sun = "n3ds:0004000000164800";
  assert.equal(updateVersion(extra("/usb/sun.cia", "update", sun, "n3ds:0004000E00164800", 2112)), "2.4.0");
  assert.equal(updateVersion(extra("/usb/sun.cia", "update", sun, "n3ds:0004000E00164800", 0)), "0.0.0");
  assert.equal(updateVersion(extra("/usb/sun.cia", "update", sun, "n3ds:0004000E00164800")), "");
});

test("the offers ticked by default are those to copy at first", () => {
  const found = [
    extra("/usb/zelda-v1.nsp", "update", zelda, "switch:01007EF00011E800", 65536),
    extra("/usb/zelda-v3.nsp", "update", zelda, "switch:01007EF00011E800", 196608),
    extra("/usb/mario-dlc.nsp", "dlc", mario, "switch:0100152000023001"),
  ];
  assert.deepEqual([...ticked(matchExtras(found, games, []).games)].sort(), [
    "/usb/mario-dlc.nsp",
    "/usb/zelda-v3.nsp",
  ]);
});

test("a listing's updates and DLC are told from its games and the files not recognised", () => {
  const items = [
    { path: "/usb/zelda.nsp", kind: "game" },
    extra("/usb/zelda-v1.nsp", "update", zelda, "switch:01007EF00011E800", 65536),
    { path: "/usb/notes.txt", reason: "unknown" },
    extra("/usb/zelda-dlc.nsp", "dlc", zelda, "switch:01007EF00011F001"),
  ];
  assert.deepEqual(
    extrasIn(items).map((e) => e.path),
    ["/usb/zelda-v1.nsp", "/usb/zelda-dlc.nsp"],
  );
});

test("only the games an emulator's builds run read the updates copied to its folder", () => {
  const emulators = [
    { id: "eden", adapter: "eden" },
    { id: "eden-nightly", adapter: "eden" },
    { id: "banana-native", adapter: "banana-native" },
    { id: "peanuts-native", adapter: "peanuts-native" },
  ];
  assert.equal(readsExtras({ emulator: "eden" }, "eden", emulators), true);
  assert.equal(readsExtras({ emulator: "eden-nightly" }, "eden", emulators), true);
  assert.equal(readsExtras({ emulator: "banana-native" }, "eden", emulators), false); // a .nup
  const peanuts = { emulator: "peanuts-native" };
  assert.equal(readsExtras(peanuts, "eden", emulators), false); // a .nup
  assert.equal(readsExtras({ ...peanuts, extras_from: ["eden"] }, "eden-nightly", emulators), true); // a package
  assert.equal(readsExtras({}, "eden", emulators), true); // a CLI that does not say what runs it
});

test("only an extra without identity can clash by name with another", () => {
  assert.equal(nameClash(extra("/usb/zelda-v1.nsp", "update", zelda, "switch:01007EF00011E800", 65536)), false);
  assert.equal(nameClash({ ...extra("/usb/ULUS10418", "dlc", "psp:ULUS10418", ""), identity: undefined }), true);
});

test("an extra's platform is its game's", () => {
  assert.equal(systemOf(extra("/usb/zelda-v1.nsp", "update", zelda, "switch:01007EF00011E800", 65536)), "switch");
  // A PSP game's DLC: a folder as on the memory stick, with no identity of its own.
  const dlc = { ...extra("/usb/ULUS10418", "dlc", "psp:ULUS10418", ""), identity: undefined };
  assert.equal(systemOf(dlc), "psp");
  assert.equal(systemOf({ ...dlc, base: undefined }), "");
});
