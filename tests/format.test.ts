import assert from "node:assert/strict";
import { test } from "node:test";
import { errors as de } from "../src/i18n/de.ts";
import { errors as en } from "../src/i18n/en.ts";
import { errors as es } from "../src/i18n/es.ts";
import { fits, fitting, format } from "../src/i18n/format.ts";
import { errors as fr } from "../src/i18n/fr.ts";
import { errors as ja } from "../src/i18n/ja.ts";
import { errors as pt } from "../src/i18n/pt.ts";
import { errors as ru } from "../src/i18n/ru.ts";
import { errors as zh } from "../src/i18n/zh.ts";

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

test("a game that is not in the build has a text in every language, with or without its emulator", () => {
  for (const errors of [en, es, fr, de, pt, ru, zh, ja]) {
    assert.ok(fitting(errors.game_unsupported, { emulator: "Banana Native" })?.includes("{emulator}"));
    assert.ok(fitting(errors.game_unsupported, {}));
  }
});

test("a format nothing reads has a text in every language, for one emulator or for the device", () => {
  for (const errors of [en, es, fr, de, pt, ru, zh, ja]) {
    const one = fitting(errors.format_unsupported, { emulator: "Eden", format: "nup", system: "switch" });
    const none = fitting(errors.format_unsupported, { format: "nup", system: "switch" });
    assert.ok(one?.includes("{emulator}") && one.includes(".{format}"));
    assert.ok(none?.includes(".{format}") && !none.includes("{emulator}"));
    // A system no emulator runs keeps its text when the error names no format.
    assert.ok(fitting(errors.emulator_unsupported, { system: "switch2", arch: "x86_64" })?.includes("{system}"));
  }
});
