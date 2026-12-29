import assert from "node:assert/strict";
import test from "node:test";
import type { SettingSpec } from "../src/cli.ts";
import { follows, isOwn } from "../src/levels.ts";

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
