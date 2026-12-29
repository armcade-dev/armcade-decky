import assert from "node:assert/strict";
import { test } from "node:test";
import { matchingPresets, presetFolder, presetGroups, presetName } from "../src/presets.ts";

const options = [
  { value: "handheld/lcd.slangp", recommended: true },
  { value: "crt/fast.slangp", recommended: true },
  { value: "bezel/Big/Presets/one.slangp" },
  { value: "bezel/two.slangp" },
  { value: "crt/v1.2.slangp" },
  { value: "plain.slangp" },
  { value: "scale/sharp.slangp" },
];
const values = (presets: { value: string }[]) => presets.map((p) => p.value);

test("a preset is named after its file, without its extension, and is in the folders of its path", () => {
  assert.equal(presetName("crt/v1.2.slangp"), "v1.2");
  assert.equal(presetFolder("bezel/Big/Presets/one.slangp"), "bezel/Big/Presets");
  assert.equal(presetName("plain.slangp"), "plain");
  assert.equal(presetFolder("plain.slangp"), "");
});

test("the recommended presets come apart, in the CLI's order, and the rest by first folder, the loose ones last", () => {
  const { recommended, groups } = presetGroups(options);
  assert.deepEqual(values(recommended), ["handheld/lcd.slangp", "crt/fast.slangp"]);
  assert.deepEqual(
    groups.map((g) => [g.name, values(g.presets)]),
    [
      ["bezel", ["bezel/Big/Presets/one.slangp", "bezel/two.slangp"]],
      ["crt", ["crt/v1.2.slangp"]],
      ["scale", ["scale/sharp.slangp"]],
      ["", ["plain.slangp"]],
    ],
  );
});

test("no presets installed, no groups", () => {
  assert.deepEqual(presetGroups([]), { recommended: [], groups: [] });
});

test("a search finds presets by name or folder, whatever the case; an empty one leaves them all", () => {
  assert.deepEqual(values(matchingPresets(options, " big ")), ["bezel/Big/Presets/one.slangp"]);
  assert.deepEqual(values(matchingPresets(options, "SHARP")), ["scale/sharp.slangp"]);
  assert.equal(matchingPresets(options, " ").length, options.length);
});
