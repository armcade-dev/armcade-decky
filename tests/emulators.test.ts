import assert from "node:assert/strict";
import { test } from "node:test";
import type { Emulator } from "../src/cli.ts";
import {
  buildActions,
  choicesFor,
  configs,
  coreName,
  frontendOf,
  platformBuilds,
  programs,
  readsConfigOf,
  sharesWith,
} from "../src/emulators.ts";

const build = (id: string, install: Emulator["install"], installed = true): Emulator => ({
  id,
  name: id,
  adapter: "dolphin",
  install,
  systems: ["gc", "wii"],
  installed,
  ...(installed ? { current: { version: "1", installed_at: "2026-12-14T00:00:00Z" } } : {}),
  problems: [],
});

const ids = (groups: Emulator[][]) => groups.map((g) => g.map((b) => b.id));

test("a build armcade installed offers Update when there is one, Open and Uninstall; one to install, Install", () => {
  assert.deepEqual(buildActions(build("dolphin", "appimage"), true), ["update", "open", "remove"]);
  assert.deepEqual(buildActions(build("dolphin", "appimage"), false), ["open", "remove"]);
  assert.deepEqual(buildActions(build("dolphin", "appimage", false), false), ["install"]);
});

test("a build installed outside Armcade only opens: it is updated and removed where it was installed", () => {
  assert.deepEqual(buildActions(build("dolphin-flatpak", "flatpak"), true), ["open"]);
  assert.deepEqual(buildActions(build("dolphin-system", "system"), false), ["open"]);
});

test("with armcade's build and a Flatpak installed, two configs, each set through its own build", () => {
  const [dolphin] = programs([
    build("dolphin", "appimage"),
    build("dolphin-dev", "appimage", false),
    build("dolphin-flatpak", "flatpak"),
  ]);
  const groups = configs(dolphin.builds);
  assert.deepEqual(ids(groups), [["dolphin"], ["dolphin-flatpak"]]);
  assert.deepEqual(
    groups.map((g) => g[0].id),
    ["dolphin", "dolphin-flatpak"],
  );
});

test("armcade's and the system's builds share one config, as with one installation", () => {
  const builds = [build("dolphin", "appimage"), build("dolphin-dev", "appimage"), build("dolphin-system", "system")];
  assert.deepEqual(ids(configs(builds)), [["dolphin", "dolphin-dev", "dolphin-system"]]);
  assert.deepEqual(ids(configs([build("dolphin", "appimage")])), [["dolphin"]]);
  assert.deepEqual(ids(configs([build("dolphin-flatpak", "flatpak")])), [["dolphin-flatpak"]]);
});

test("the shared config comes first; a program with nothing installed has none", () => {
  const builds = [build("dolphin-flatpak", "flatpak"), build("dolphin-system", "system")];
  assert.deepEqual(ids(configs(builds)), [["dolphin-system"], ["dolphin-flatpak"]]);
  assert.deepEqual(configs([build("dolphin", "appimage", false)]), []);
});

test("a build's settings are shared with the installed builds of its config only", () => {
  const list = [
    build("dolphin", "appimage"),
    build("dolphin-dev", "appimage"),
    build("dolphin-flatpak", "flatpak"),
    build("dolphin-nightly", "appimage", false),
    { ...build("ppsspp", "appimage"), adapter: "ppsspp" },
  ];
  assert.deepEqual(
    sharesWith(list[0], list).map((b) => b.id),
    ["dolphin-dev"],
  );
  assert.deepEqual(sharesWith(list[2], list), []);
});

test("a build the CLI says shows nothing a controller can drive is not opened", () => {
  const closed = (install: Emulator["install"]) => ({ ...build("banana-native", install), openable: false });
  assert.deepEqual(buildActions(closed("appimage"), true), ["update", "remove"]);
  assert.deepEqual(buildActions(closed("system"), false), []);
  assert.deepEqual(buildActions({ ...build("dolphin", "appimage"), openable: true }, false), ["open", "remove"]);
});

test("a game is offered the emulators the CLI says can run it, else every one of its system", () => {
  const list = [
    build("dolphin", "appimage"),
    build("dolphin-dev", "appimage"),
    { ...build("eden", "appimage"), systems: ["switch"] },
  ];
  const ids = (found: Emulator[]) => found.map((e) => e.id);
  assert.deepEqual(ids(choicesFor({ system: "gc" }, list)), ["dolphin", "dolphin-dev"]);
  assert.deepEqual(ids(choicesFor({ system: "gc", emulators: ["dolphin-dev"] }, list)), ["dolphin-dev"]);
  assert.deepEqual(ids(choicesFor({ system: "gc", emulators: [] }, list)), []);
});

test("a core is named as its frontend names it, or by its id when none lists it", () => {
  const frontend = { ...build("retroarch", "appimage"), cores: [{ id: "mednafen_saturn", name: "Beetle Saturn" }] };
  assert.equal(coreName([build("dolphin", "appimage"), frontend], "mednafen_saturn"), "Beetle Saturn");
  assert.equal(coreName([frontend], "mgba"), "mgba");
});

test("a frontend's cores go through its installed build, else its main one; other programs have none", () => {
  const cores = [{ id: "flycast", name: "Flycast" }];
  const retroarch = (id: string, installed: boolean) => ({ ...build(id, "appimage", installed), cores });
  const frontend = (builds: Emulator[]) =>
    frontendOf(programs(builds.map((b) => ({ ...b, adapter: "retroarch" })))[0])?.id;
  assert.equal(frontend([retroarch("retroarch", false), retroarch("retroarch-flatpak", true)]), "retroarch-flatpak");
  assert.equal(frontend([retroarch("retroarch-dev", false), retroarch("retroarch", false)]), "retroarch");
  assert.equal(frontendOf(programs([build("dolphin", "appimage")])[0]), undefined);
});

test("a platform's settings are asked of each installed config that runs it, the one of its runner first", () => {
  const eden = { ...build("eden", "appimage"), adapter: "eden", systems: ["switch"] };
  const nightly = { ...eden, id: "eden-nightly" };
  const banana = { ...build("banananative", "appimage"), adapter: "banananative", systems: ["switch", "switch2"] };
  const list = [banana, eden, nightly, build("dolphin", "appimage")];
  const asked = (system: string, runner?: string) => platformBuilds(system, runner, list).map((b) => b.id);
  // Eden's builds share their config: asked once, through the one that runs the platform.
  assert.deepEqual(asked("switch", "eden-nightly"), ["eden-nightly", "banananative"]);
  assert.deepEqual(asked("switch", "eden"), ["eden", "banananative"]);
  assert.deepEqual(asked("switch", undefined), ["banananative", "eden"]);
  assert.deepEqual(asked("switch2", "banananative"), ["banananative"]);
  assert.deepEqual(asked("ps2"), []);
});

test("a Flatpak's settings for a platform are apart from armcade's build's; one not installed has none", () => {
  const list = [
    build("dolphin", "appimage"),
    build("dolphin-flatpak", "flatpak"),
    build("dolphin-dev", "appimage", false),
  ];
  const asked = (runner: string) => platformBuilds("wii", runner, list).map((b) => b.id);
  assert.deepEqual(asked("dolphin-flatpak"), ["dolphin-flatpak", "dolphin"]);
  assert.deepEqual(asked("dolphin-dev"), ["dolphin", "dolphin-flatpak"]);
});

test("a config is its runner's when the runner reads it, or would once installed", () => {
  const list = [
    { ...build("banananative", "appimage"), adapter: "banananative" },
    build("dolphin", "appimage"),
    build("dolphin-dev", "appimage", false),
    build("dolphin-flatpak", "flatpak"),
  ];
  const [banana, dolphin, , flatpak] = list;
  assert.ok(readsConfigOf(dolphin, "dolphin", list));
  assert.ok(readsConfigOf(dolphin, "dolphin-dev", list));
  assert.ok(readsConfigOf(flatpak, "dolphin-flatpak", list));
  assert.ok(!readsConfigOf(dolphin, "dolphin-flatpak", list));
  assert.ok(!readsConfigOf(flatpak, "dolphin", list));
  assert.ok(!readsConfigOf(banana, "dolphin", list));
  assert.ok(!readsConfigOf(dolphin, undefined, list));
  // It comes first even when its runner is not installed.
  assert.deepEqual(
    platformBuilds("wii", "dolphin-dev", list).map((b) => b.id),
    ["dolphin", "banananative", "dolphin-flatpak"],
  );
});

test("a frontend has no settings for a platform: they are its cores'", () => {
  const retroarch = { ...build("retroarch", "appimage"), adapter: "retroarch", systems: ["snes"], cores: [] };
  assert.deepEqual(platformBuilds("snes", "retroarch", [retroarch]), []);
});
