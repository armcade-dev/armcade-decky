import assert from "node:assert/strict";
import test from "node:test";
import type { SettingSpec } from "../src/cli.ts";
import { follows, hasPlatformSection, isOwn, settingsAt } from "../src/levels.ts";

const spec = (over: Partial<SettingSpec>): SettingSpec => ({
  key: "aspect_ratio",
  kind: "enum",
  scopes: ["emulator", "core", "game"],
  help: "",
  value: "4:3",
  ...over,
});

test("a value is a level's own only when it comes from it", () => {
  assert.ok(isOwn(spec({}), "emulator"));
  assert.ok(isOwn(spec({ from: "core" }), "core"));
  assert.ok(!isOwn(spec({ from: "core" }), "game"));
  assert.ok(isOwn(spec({ from: "game", value: "", stored: "21" }), "game"));
  assert.ok(!isOwn(spec({ from: "core", value: "" }), "core"));
});

test("a level without its own value follows the one it comes from", () => {
  assert.equal(follows(spec({ from: "emulator" }), "game"), "emulator");
  assert.equal(follows(spec({ from: "core" }), "game"), "core");
});

test("a level with its own value would follow the next wider one", () => {
  assert.equal(follows(spec({ from: "game" }), "game"), "core");
  assert.equal(follows(spec({ from: "game", scopes: ["system", "game"] }), "game"), "system");
});

test("a setting's widest level follows none", () => {
  assert.equal(follows(spec({}), "emulator"), undefined);
  assert.equal(follows(spec({ from: "core", scopes: ["core", "game"] }), "core"), undefined);
});

test("each level draws the settings that can be set there, and no other", () => {
  // Dolphin's, as `config specs` gives them for the Wii and for the emulator.
  const specs = [
    spec({ key: "render_scale", scopes: ["emulator", "game"] }),
    spec({ key: "wii_controller", scopes: ["system", "game"] }),
    spec({ key: "language", scopes: ["system", "game"] }),
  ];
  const keys = (level: "emulator" | "system" | "game") => settingsAt(specs, level).map((s) => s.key);
  assert.deepEqual(keys("system"), ["wii_controller", "language"]);
  assert.deepEqual(keys("emulator"), ["render_scale"]);
  assert.deepEqual(keys("game"), ["render_scale", "wii_controller", "language"]);
});

test("a setting both an emulator and its platforms can set is drawn at each, a platform's following the emulator's", () => {
  const both = spec({ scopes: ["emulator", "system", "game"], from: "emulator" });
  assert.deepEqual(settingsAt([both], "emulator"), [both]);
  assert.deepEqual(settingsAt([both], "system"), [both]);
  assert.equal(follows(both, "system"), "emulator");
  assert.equal(follows({ ...both, from: "system" }, "system"), "emulator");
  assert.equal(follows({ ...both, from: "system" }, "game"), "system");
});

test("a platform has a section for an emulator with settings for it; unread, only for the one that runs it", () => {
  const read = (scopes: SettingSpec["scopes"]) => ({
    ok: true as const,
    data: { emulator: "dolphin", settings: [spec({ scopes })] },
  });
  const failed = { ok: false as const, error: { code: "internal" as const, params: {}, message: "" } };
  assert.ok(hasPlatformSection(read(["system", "game"]), false));
  assert.ok(!hasPlatformSection(read(["emulator", "game"]), true));
  assert.ok(hasPlatformSection(failed, true));
  assert.ok(!hasPlatformSection(failed, false));
});

test("a platform whose emulator keeps everything for itself has no settings of its own", () => {
  assert.deepEqual(settingsAt([spec({ scopes: ["emulator", "game"] }), spec({ scopes: ["emulator"] })], "system"), []);
});

test("a setting of a kind with no control here, or for a later phase, is not drawn", () => {
  const newer = spec({ kind: "slider" as SettingSpec["kind"] });
  assert.deepEqual(settingsAt([newer, spec({ key: "controller" })], "emulator"), []);
});
