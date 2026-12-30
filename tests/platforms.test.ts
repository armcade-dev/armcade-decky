import assert from "node:assert/strict";
import { test } from "node:test";
import { byMaker, coresToInstall, inPlatformOrder, platformName, platformShortName } from "../src/platforms.ts";

test("platforms go by maker, the makers by name; a maker's by kind, then oldest first", () => {
  // Sony's home consoles before its handheld, though the PSP came out before the PlayStation 3.
  assert.deepEqual(byMaker(["switch", "gc", "wii", "ps2", "ps3", "psp", "psx"]), [
    ["Nintendo", ["gc", "wii", "switch"]],
    ["Sony", ["psx", "ps2", "ps3", "psp"]],
  ]);
});

test("a platform the table does not know goes last, by name, under no maker", () => {
  assert.deepEqual(byMaker(["zx", "wii", "amiga", "psx"]), [
    ["Nintendo", ["wii"]],
    ["Sony", ["psx"]],
    [undefined, ["amiga", "zx"]],
  ]);
  assert.deepEqual(byMaker([]), []);
});

test("the same order in one list", () => {
  assert.deepEqual(inPlatformOrder(["psp", "zx", "switch", "gc", "psx"]), ["gc", "switch", "psx", "psp", "zx"]);
});

test("a platform is shown by its machine's name, shorter where room is short; its id when unknown", () => {
  assert.equal(platformName("n3ds"), "Nintendo 3DS");
  assert.equal(platformShortName("n3ds"), "3DS");
  assert.equal(platformShortName("wii"), "Wii");
  assert.equal(platformName("zx"), "zx");
  assert.equal(platformShortName("zx"), "zx");
});

test("the Switch 2 has its name and goes after the Switch", () => {
  assert.equal(platformName("switch2"), "Nintendo Switch 2");
  assert.equal(platformShortName("switch2"), "Switch 2");
  assert.deepEqual(inPlatformOrder(["switch2", "psx", "switch"]), ["switch", "switch2", "psx"]);
});

test("the cores not installed go each once, under the first platform they run, in the platforms' order", () => {
  const core = (id: string, systems?: string[], installed?: string) => ({ id, name: id, systems, installed });
  const mgba = core("mgba", ["gb", "gbc", "gba"]);
  const snes9x = core("snes9x", ["snes"]);
  const bsnes = core("bsnes", ["snes"]);
  const flycast = core("flycast", ["dreamcast"]);
  const cores = [mgba, core("mesen", ["nes"], "1"), snes9x, flycast, bsnes, core("scummvm", undefined, "1")];
  assert.deepEqual(coresToInstall(cores), [
    ["snes", [snes9x, bsnes]],
    ["gb", [mgba]],
    ["dreamcast", [flycast]],
  ]);
  assert.deepEqual(coresToInstall([]), []);
  // One with no platform is a core the user installed by hand: once gone, the CLI lists it no more.
  assert.deepEqual(coresToInstall([core("scummvm")]), []);
});
