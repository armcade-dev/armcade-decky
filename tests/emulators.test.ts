import assert from "node:assert/strict";
import { test } from "node:test";
import type { Emulator } from "../src/cli.ts";
import { buildActions, configs, programs, sharesWith } from "../src/emulators.ts";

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
