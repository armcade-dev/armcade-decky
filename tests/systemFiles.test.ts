import assert from "node:assert/strict";
import { test } from "node:test";
import type { SystemFile } from "../src/cli.ts";
import { hasConsoleMenu, listedFile, neededFiles, optionalFor, optionalNotAdded } from "../src/systemFiles.ts";

const file = (key: string, rest: Partial<SystemFile> = {}): SystemFile => ({
  key,
  required: true,
  help: `the ${key}`,
  missing: true,
  ...rest,
});

test("a file the emulator needs, there or not, is not optional", () => {
  for (const f of [file("bios"), file("bios", { missing: false, path: "/bios" })]) {
    assert.deepEqual(listedFile(f), { file: f, optional: false, anyOfSetWorks: false });
  }
});

test("a file it does not need is optional, and so is one of a set another file of which is there", () => {
  for (const f of [
    file("title_keys", { required: false, missing: false }),
    file("jp", { set: "bios", missing: false }),
  ]) {
    assert.deepEqual(listedFile(f), { file: f, optional: true, anyOfSetWorks: false });
  }
});

test("one of a set none of which is there says that one is enough", () => {
  const f = file("jp", { set: "bios" });
  assert.deepEqual(listedFile(f), { file: f, optional: false, anyOfSetWorks: true });
});

const filesFix = (keys: string[], one_of?: string[][]) => ({ kind: "files" as const, build: "x", keys, one_of });

test("the files a problem names are the ones to add, in its order, and no other", () => {
  const [bios, firmware] = [file("bios"), file("firmware")];
  assert.deepEqual(neededFiles(filesFix(["firmware", "bios"]), [bios, file("keys"), firmware]), [
    { file: firmware, optional: false, anyOfSetWorks: false },
    { file: bios, optional: false, anyOfSetWorks: false },
  ]);
});

test("a file a problem names is needed, whatever the emulator's own list says", () => {
  const optional = file("bios", { required: false, missing: false });
  assert.deepEqual(neededFiles(filesFix(["bios"]), [optional]), [
    { file: optional, optional: false, anyOfSetWorks: false },
  ]);
});

test("one is enough only of the files in one of the problem's sets", () => {
  const rows = neededFiles(filesFix(["jp", "us", "keys"], [["jp", "us"]]), [file("jp"), file("us"), file("keys")]);
  assert.deepEqual(
    rows.map((r) => r.anyOfSetWorks),
    [true, true, false],
  );
});

test("a file the emulator does not list has no row", () => {
  assert.deepEqual(neededFiles(filesFix(["bios"]), []), []);
});

test("a file a problem names is not there, though the list found one in another build's folder", () => {
  const [row] = neededFiles(filesFix(["bios"]), [file("bios", { missing: false, path: "/flatpak/bios" })]);
  assert.equal(row.file.path, undefined);
});

test("the optional files not added are the ones not required and not there, not the rest of a set", () => {
  const optional = { required: false, missing: false };
  const files = [
    file("bios"),
    file("jp", { set: "bios", missing: false }),
    file("dc_boot", optional),
    file("dc_flash", { ...optional, path: "/dc_flash.bin" }),
    file("naomi", optional),
  ];
  assert.equal(optionalNotAdded(files), 2);
  assert.equal(optionalNotAdded([]), 0);
});

test("a count of optional files is of the build, the core and the system it was made for, and no other", () => {
  const counted = { emulator: "retroarch", core: "genesis_plus_gx", system: "segacd", count: 3 };
  assert.equal(optionalFor(counted, "segacd", "retroarch", "genesis_plus_gx"), 3);
  assert.equal(optionalFor(counted, "megadrive", "retroarch", "genesis_plus_gx"), 0);
  assert.equal(optionalFor(counted, "segacd", "retroarch", "picodrive"), 0);
  assert.equal(optionalFor(counted, "segacd", "dolphin"), 0);
  assert.equal(optionalFor({ emulator: "dolphin", system: "wii", count: 1 }, "wii", "dolphin"), 1);
  assert.equal(optionalFor(undefined, "wii", "dolphin"), 0);
});

test("the PS2's own menu opens once its emulator can boot its BIOS; no other console's does", () => {
  const added = file("bios", { missing: false, path: "/bios.bin" });
  assert.ok(hasConsoleMenu("ps2", [added]));
  assert.ok(!hasConsoleMenu("ps2", [file("bios")]));
  assert.ok(!hasConsoleMenu("ps2", undefined)); // its emulator is not installed, or its files cannot be read
  assert.ok(!hasConsoleMenu("psx", [added]));
});

test("a file for some of a core's platforms is not called optional in the core's own list", () => {
  const f = file("segacd_bios_us", { required: false, missing: false, systems: ["segacd"] });
  assert.equal(listedFile(f).optional, false);
});
