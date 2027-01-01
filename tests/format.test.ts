import assert from "node:assert/strict";
import { test } from "node:test";
import { errors as de } from "../src/i18n/de.ts";
import { errors as en } from "../src/i18n/en.ts";
import { errors as es } from "../src/i18n/es.ts";
import { fits, fitting, format, soleSet } from "../src/i18n/format.ts";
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

test("a game that is not prepared, or not in the build, has a text in every language, with or without its emulator", () => {
  for (const errors of [en, es, fr, de, pt, ru, zh, ja]) {
    for (const code of ["game_not_prepared", "game_unsupported"] as const) {
      const named = fitting(errors[code], { emulator: "Banana Native" });
      assert.ok(named?.includes("{emulator}"), code);
      assert.ok(fitting(errors[code], {}), code);
    }
  }
});

test("a version of a game that cannot run says, in every language, the ones that can", () => {
  for (const errors of [en, es, fr, de, pt, ru, zh, ja]) {
    const params = { emulator: "Peanuts Native", version: 0, versions: ["1.3.0", "1.4.1"] };
    const named = fitting(errors.game_version_unsupported, params);
    assert.ok(named && format(named, params).includes("1.3.0, 1.4.1"));
    assert.ok(fitting(errors.game_version_unsupported, {}));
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

test("an emulator that cannot be used has a text for each way the CLI says it", () => {
  for (const errors of [en, es, fr, de, pt, ru, zh, ja]) {
    const forSystem = fitting(errors.emulator_unsupported, { emulator: "Eden", system: "ps2" });
    assert.ok(forSystem?.includes("{emulator}") && forSystem.includes("{system}"));
    const forDevice = fitting(errors.emulator_unsupported, { emulator: "Banana Native", arch: "x86_64" });
    assert.ok(forDevice?.includes("{emulator}") && !forDevice.includes("{system}"));
    const none = fitting(errors.emulator_unsupported, { system: "switch2", arch: "x86_64" });
    assert.ok(none?.includes("{system}") && !none.includes("{emulator}"));
  }
});

test("a preparation's own failures do not borrow the texts of other commands", () => {
  for (const errors of [en, es, fr, de, pt, ru, zh, ja]) {
    // Its download names no URL, and its unidentified game is not about settings.
    const download = fitting(errors.download_failed, { path: "/r/a.nup", emulator: "Banana Native" });
    assert.ok(download && !download.includes("{"));
    assert.ok(fitting(errors.download_failed, { url: "https://x" })?.includes("{url}"));
    const settings = fitting(errors.game_unidentified, { path: "/r/a.nup" });
    const preparing = fitting(errors.game_unidentified, { path: "/r/a.nup", emulator: "Banana Native" });
    assert.ok(settings && !settings.includes("{emulator}"));
    assert.ok(preparing?.includes("{emulator}"));
  }
});

test("what stops a preparation has a text in every language, with or without what it names", () => {
  for (const errors of [en, es, fr, de, pt, ru, zh, ja]) {
    assert.ok(fitting(errors.game_running, { emulator: "Banana Native" })?.includes("{emulator}"));
    assert.ok(fitting(errors.game_running, {}));
    assert.ok(fitting(errors.prepare_failed, { path: "/r/a.nup", log: "/home/a/prepare.log" })?.includes("{log}"));
    assert.ok(fitting(errors.prepare_failed, {}));
    assert.ok(fitting(errors.prepare_busy, {}));
    const params = { path: "/r/a.nup", emulator: "Banana Native" };
    assert.ok(fitting(errors.prepare_unsupported, params)?.includes("{emulator}"));
    assert.ok(fitting(errors.prepare_unsupported, {}));
    assert.ok(fitting(errors.game_name_invalid, { ...params, title_id: "0100ABCD01234000" })?.includes("[{title_id}]"));
    assert.ok(fitting(errors.game_name_invalid, params));
    assert.ok(fitting(errors.disk_low, { path: "/home", free: 1, needed: 2, emulator: "Banana Native" }));
  }
});

test("a download that is not valid names what was downloaded, in every language", () => {
  for (const errors of [en, es, fr, de, pt, ru, zh, ja]) {
    const file = fitting(errors.invalid_file, { path: "/b/scph.bin", key: "bios" });
    assert.ok(file?.includes("{path}") && file.includes("{key}"));
    const core = fitting(errors.invalid_file, { emulator: "RetroArch", core: "snes9x" });
    assert.ok(core?.includes("{core}") && !core.includes("{emulator}"));
    const emulator = fitting(errors.invalid_file, { emulator: "Banana Native" });
    assert.ok(emulator?.includes("{emulator}"));
    const other = fitting(errors.invalid_file, { resource: "assets" });
    assert.ok(other && !other.includes("{"));
  }
});

test("missing files are told as one of a set only when one set is all that is missing", () => {
  const bios = ["bios_jp", "bios_us"];
  assert.equal(soleSet({ keys: bios, one_of: [bios] }), true);
  assert.equal(soleSet({ keys: ["keys", ...bios], one_of: [bios] }), false);
  assert.equal(soleSet({ keys: [...bios, "rom_a", "rom_b"], one_of: [bios, ["rom_a", "rom_b"]] }), false);
  assert.equal(soleSet({ keys: ["keys"] }), false);
  assert.equal(soleSet({}), false);
  assert.equal(fitting(es.system_files_missing, { emulator: "RetroArch", keys: bios }), "{emulator} necesita {keys}");
});
