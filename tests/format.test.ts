import assert from "node:assert/strict";
import { test } from "node:test";
import { fits, fitting, format } from "../src/i18n/format.ts";

const invalidFile = "{path} is not a valid {key}. Choose another file.";

test("a text takes its values, a list joined with commas", () => {
  assert.equal(
    format(invalidFile, { path: "/roms/bios.bin", key: "PS2 BIOS" }),
    "/roms/bios.bin is not a valid PS2 BIOS. Choose another file.",
  );
  assert.equal(format("Missing: {keys}", { keys: ["BIOS", "keys"] }), "Missing: BIOS, keys");
  assert.equal(format("No values"), "No values");
});

test("a text fits an error only with every value it names", () => {
  assert.equal(fits(invalidFile, { path: "/roms/bios.bin", key: "ps2_bios" }), true);
  assert.equal(fits(invalidFile, { file: "hakux-lr-0.39.1-aarch64.tar.gz" }), false);
  assert.equal(fits(invalidFile, { path: "/roms/bios.bin", key: null }), false);
  assert.equal(fits("No values", {}), true);
  assert.equal(fits("{count} games", { count: 0 }), true);
});

test("a code with several texts takes the first that fits its values, none when none does", () => {
  const texts = ["{emulator} does not read .{format} files", "No emulator here reads .{format} files"];
  assert.equal(fitting(texts, { emulator: "Eden", format: "nup" }), texts[0]);
  assert.equal(fitting(texts, { format: "nup" }), texts[1]);
  assert.equal(fitting(texts, {}), undefined);
  assert.equal(fitting(invalidFile, { path: "/roms/bios.bin", key: "PS2 BIOS" }), invalidFile);
  assert.equal(fitting(invalidFile, {}), undefined);
});
