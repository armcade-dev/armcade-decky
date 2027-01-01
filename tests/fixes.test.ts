import assert from "node:assert/strict";
import { test } from "node:test";
import type { CliError, Emulator } from "../src/cli.ts";
import { configBuildIn } from "../src/emulators.ts";
import { canFix, fileJob, fixesFor, installJob, isJobOf, jobsOf, waitsForBuild } from "../src/fixes.ts";
import type { FilesFix, Fix, InstallFix } from "../src/fixes.ts";

const build = (id: string, install: Emulator["install"] = "appimage"): Emulator => ({
  id,
  name: id,
  adapter: id,
  install,
  systems: [],
  installed: false,
  problems: [],
});
const emulators = [
  build("retroarch"),
  build("eden"),
  build("banana-native"),
  build("retroarch-nightly"),
  build("retroarch-system", "system"),
  build("retroarch-flatpak", "flatpak"),
  build("dolphin-system", "system"),
];

const problem = (code: string, params?: CliError["params"]): CliError => ({ code, params, message: code });
const emulatorMissing = (emulator: string) => problem("emulator_missing", { emulator });
const coreMissing = (emulator: string, core: string) => problem("core_missing", { emulator, core });
const notPrepared = problem("game_not_prepared", { path: "/roms/a.nup", pack: "/packs/a", emulator: "banana-native" });
const unsupported = problem("game_unsupported", { path: "/roms/a.nup", title_id: "01", emulator: "banana-native" });
const edenKeys = problem("system_files_missing", { emulator: "eden", keys: ["keys", "firmware"] });

const text = { kind: "text" };
const own = (id: string) => id; // every build with a config of its own
const prepare = { kind: "prepare", path: "/roms/a.nup", build: "banana-native" };

test("nothing wrong, nothing to fix", () => {
  assert.deepEqual(fixesFor([], emulators), []);
});

test("a missing emulator is installed", () => {
  const p = emulatorMissing("eden");
  assert.deepEqual(fixesFor([p], emulators), [
    { problems: [p], fix: { kind: "install", build: "eden", buildMissing: true, cores: [] } },
  ]);
});

test("a core missing from an installed emulator is installed in it", () => {
  const p = coreMissing("retroarch", "mgba");
  assert.deepEqual(fixesFor([p], emulators), [
    { problems: [p], fix: { kind: "install", build: "retroarch", buildMissing: false, cores: ["mgba"] } },
  ]);
});

test("an emulator and its cores are one install, whichever comes first", () => {
  const [emulator, mgba, snes] = [
    emulatorMissing("retroarch"),
    coreMissing("retroarch", "mgba"),
    coreMissing("retroarch", "snes9x"),
  ];
  const fix = { kind: "install", build: "retroarch", buildMissing: true, cores: ["mgba", "snes9x"] };
  assert.deepEqual(fixesFor([emulator, mgba, snes], emulators), [{ problems: [emulator, mgba, snes], fix }]);
  assert.deepEqual(fixesFor([mgba, snes, emulator], emulators), [{ problems: [mgba, snes, emulator], fix }]);
});

test("an emulator and the core of another one are two installs", () => {
  const [eden, mgba] = [emulatorMissing("eden"), coreMissing("retroarch", "mgba")];
  assert.deepEqual(fixesFor([eden, mgba], emulators), [
    { problems: [eden], fix: { kind: "install", build: "eden", buildMissing: true, cores: [] } },
    { problems: [mgba], fix: { kind: "install", build: "retroarch", buildMissing: false, cores: ["mgba"] } },
  ]);
});

test("a build Armcade does not install, or one missing from the list, is shown as text only", () => {
  for (const p of [
    emulatorMissing("dolphin-system"),
    emulatorMissing("retroarch-flatpak"),
    emulatorMissing("not-listed"),
  ]) {
    assert.deepEqual(fixesFor([p], emulators), [{ problems: [p], fix: text }], JSON.stringify(p));
  }
});

// For a core, the CLI's `emulator` is the adapter, whichever build is meant: `build` says which.
test("a core is installed in the build the problem names, never in another build of the same adapter", () => {
  const inBuild = (id: string) => problem("core_missing", { emulator: "retroarch", build: id, core: "mgba" });
  const system = inBuild("retroarch-system");
  assert.deepEqual(fixesFor([system], emulators), [{ problems: [system], fix: text }]);
  const own = inBuild("retroarch");
  assert.deepEqual(fixesFor([own], emulators), [
    { problems: [own], fix: { kind: "install", build: "retroarch", buildMissing: false, cores: ["mgba"] } },
  ]);
});

test("a build and its core are one install though the CLI names their emulators differently", () => {
  const emulator = problem("emulator_missing", { emulator: "retroarch-nightly", build: "retroarch-nightly" });
  const core = problem("core_missing", { emulator: "retroarch", build: "retroarch-nightly", core: "mgba" });
  assert.deepEqual(fixesFor([emulator, core], emulators), [
    {
      problems: [emulator, core],
      fix: { kind: "install", build: "retroarch-nightly", buildMissing: true, cores: ["mgba"] },
    },
  ]);
});

test("system files are added to the build the problem names", () => {
  const p = problem("system_files_missing", { emulator: "retroarch", build: "retroarch-flatpak", keys: ["bios"] });
  assert.deepEqual(fixesFor([p], emulators), [
    { problems: [p], fix: { kind: "files", build: "retroarch-flatpak", keys: ["bios"] } },
  ]);
});

test("Prepare covers a missing emulator by its build", () => {
  const missing = problem("emulator_missing", { emulator: "x", build: "banana-native" });
  assert.deepEqual(fixesFor([missing, notPrepared], emulators), [{ problems: [missing, notPrepared], fix: prepare }]);
});

test("Prepare does not cover a missing emulator Armcade does not install", () => {
  const missing = emulatorMissing("dolphin-system");
  const game = problem("game_not_prepared", { path: "/roms/a.nup", emulator: "dolphin-system" });
  assert.deepEqual(fixesFor([missing, game], emulators), [
    { problems: [game], fix: { kind: "prepare", path: "/roms/a.nup", build: "dolphin-system" } },
    { problems: [missing], fix: text },
  ]);
});

test("with a CLI that does not name the build, `emulator` is taken as the build", () => {
  const core = coreMissing("retroarch", "mgba");
  assert.deepEqual(
    fixesFor([core, edenKeys], emulators).map((f) => f.fix),
    [
      { kind: "install", build: "retroarch", buildMissing: false, cores: ["mgba"] },
      { kind: "files", build: "eden", keys: ["keys", "firmware"] },
    ],
  );
});

test("missing system files are added to the emulator, or the core, that asks for them", () => {
  const one_of = [["saturn_bios_jp", "saturn_bios_us_eu"]];
  const params = { emulator: "retroarch", core: "mednafen_saturn", keys: one_of[0], one_of };
  const saturn = problem("system_files_missing", params);
  assert.deepEqual(fixesFor([edenKeys, saturn], emulators), [
    { problems: [edenKeys], fix: { kind: "files", build: "eden", keys: ["keys", "firmware"] } },
    {
      problems: [saturn],
      fix: { kind: "files", build: "retroarch", core: "mednafen_saturn", keys: one_of[0], one_of },
    },
  ]);
});

test("a malformed one_of is left out: every key is still offered", () => {
  for (const one_of of ["keys", ["keys"], [["keys", 1]]]) {
    const p = problem("system_files_missing", { emulator: "eden", keys: ["keys"], one_of });
    assert.deepEqual(fixesFor([p], emulators), [
      { problems: [p], fix: { kind: "files", build: "eden", keys: ["keys"] } },
    ]);
  }
});

test("a game to prepare is prepared, which installs its emulator too", () => {
  const missing = emulatorMissing("banana-native");
  assert.deepEqual(fixesFor([notPrepared], emulators), [{ problems: [notPrepared], fix: prepare }]);
  assert.deepEqual(fixesFor([missing, notPrepared], emulators), [{ problems: [missing, notPrepared], fix: prepare }]);
});

test("without the path Prepare needs, its missing emulator is installed on its own", () => {
  const noPath = problem("game_not_prepared", { emulator: "banana-native" });
  const missing = emulatorMissing("banana-native");
  assert.deepEqual(fixesFor([noPath, missing], emulators), [
    { problems: [missing], fix: { kind: "install", build: "banana-native", buildMissing: true, cores: [] } },
    { problems: [noPath], fix: text },
  ]);
});

test("preparing installs only the game's own emulator", () => {
  const eden = emulatorMissing("eden");
  assert.deepEqual(
    fixesFor([notPrepared, eden], emulators).map((f) => f.fix.kind),
    ["install", "prepare"],
  );
});

test("a game its emulator's build cannot run is not prepared: a missing emulator is an install again", () => {
  const missing = emulatorMissing("banana-native");
  assert.deepEqual(fixesFor([notPrepared, unsupported, missing], emulators), [
    { problems: [missing], fix: { kind: "install", build: "banana-native", buildMissing: true, cores: [] } },
    { problems: [notPrepared], fix: text },
    { problems: [unsupported], fix: text },
  ]);
});

test("a version of the game its emulator cannot run is not prepared", () => {
  const version = problem("game_version_unsupported", { path: "/roms/a.nup", version: 0, versions: ["2.1.0"] });
  assert.deepEqual(fixesFor([version], emulators), [{ problems: [version], fix: text }]);
  assert.deepEqual(
    fixesFor([version, notPrepared], emulators).map((f) => f.fix.kind),
    ["text", "text"],
  );
});

test("another game being prepared is shown as text, and Prepare is still offered", () => {
  const busy = problem("prepare_busy", { emulator: "banana-native" });
  assert.deepEqual(fixesFor([busy, notPrepared], emulators), [
    { problems: [notPrepared], fix: prepare },
    { problems: [busy], fix: text },
  ]);
});

test("a code with no fix, or an unknown one, is shown as text only", () => {
  for (const code of [
    "disc_key_missing",
    "game_encrypted",
    "format_unsupported",
    "emulator_unsupported",
    "vulkan_missing",
    "disk_low",
    "something_new",
    "constructor", // a property every object has, not a code
  ]) {
    const p = problem(code, { emulator: "eden" });
    assert.deepEqual(fixesFor([p], emulators), [{ problems: [p], fix: text }], code);
  }
});

test("a problem without the params its fix needs is shown as text only", () => {
  for (const p of [
    problem("emulator_missing"),
    problem("core_missing", { emulator: "retroarch" }),
    problem("system_files_missing", { emulator: "eden" }),
    problem("system_files_missing", { emulator: "eden", keys: [] }),
    problem("system_files_missing", { emulator: "eden", keys: "keys" }),
    problem("system_files_missing", { emulator: "eden", keys: ["keys", 1] }),
    problem("game_not_prepared"),
    problem("game_not_prepared", { emulator: "banana-native" }),
  ]) {
    assert.deepEqual(fixesFor([p], emulators), [{ problems: [p], fix: text }], JSON.stringify(p));
  }
});

test("fixes come in the order to do them: installs, files, Prepare, then text", () => {
  const disk = problem("disk_low", { path: "/", free: 1, needed: 2 });
  const given = [disk, notPrepared, edenKeys, emulatorMissing("eden")];
  const kinds = fixesFor(given, emulators).map((f) => f.fix.kind);
  assert.deepEqual(kinds, ["install", "files", "prepare", "text"]);
});

test("fixes of the same kind keep the order their problems came in", () => {
  const retroarchFiles = problem("system_files_missing", { emulator: "retroarch", core: "mgba", keys: ["gba_bios"] });
  for (const given of [
    [edenKeys, retroarchFiles],
    [retroarchFiles, edenKeys],
  ]) {
    assert.deepEqual(
      fixesFor(given, emulators).map((f) => f.problems),
      given.map((p) => [p]),
    );
  }
});

test("the input is not modified", () => {
  const given = [notPrepared, edenKeys, coreMissing("retroarch", "mgba"), emulatorMissing("retroarch")];
  const before = structuredClone(given);
  fixesFor(given, emulators);
  assert.deepEqual(given, before);
});

const install = (id: string, buildMissing: boolean, cores: string[] = []): InstallFix => ({
  kind: "install",
  build: id,
  buildMissing,
  cores,
});

test("every install of a build is one job at a time: the CLI drops one's download when another starts", () => {
  const running = (id: string, buildMissing: boolean, cores?: string[]) =>
    installJob(install(id, buildMissing, cores)).running;
  assert.equal(running("retroarch", false, ["mgba"]), running("retroarch", false, ["snes9x"]));
  assert.equal(running("retroarch", true, ["mgba"]), running("retroarch", false, ["mgba"]));
  assert.equal(running("retroarch", true), running("retroarch", false, ["mgba"]));
  assert.notEqual(running("retroarch", true), running("retroarch-nightly", true));
});

test("an install's error is told of what it was for: a core's is not another's", () => {
  const share = (a: InstallFix, b: InstallFix) => installJob(a).own.some((key) => installJob(b).own.includes(key));
  const both = install("retroarch", true, ["mgba"]);
  assert.ok(share(both, install("retroarch", true)));
  assert.ok(share(both, install("retroarch", false, ["mgba"])));
  assert.ok(!share(both, install("retroarch", false, ["snes9x"])));
  assert.ok(!share(install("retroarch", false, ["mgba"]), install("retroarch", true)));
});

test("adding a file is the same job whichever core asks for it", () => {
  const files = (core: string): Fix => ({ kind: "files", build: "retroarch", core, keys: ["bios", "font"] });
  assert.deepEqual(jobsOf(files("mednafen_saturn"), own), [
    fileJob("retroarch", "bios", own),
    fileJob("retroarch", "font", own),
  ]);
  assert.deepEqual(jobsOf(files("yabasanshiro"), own), jobsOf(files("mednafen_saturn"), own));
  assert.notEqual(fileJob("eden", "firmware", own).running, fileJob("rpcs3", "firmware", own).running);
});

test("a file is one job for the builds that share a config, and another for a Flatpak's", () => {
  const eden = (id: string, how: Emulator["install"] = "appimage", installed = true) => ({
    ...build(id, how),
    adapter: "eden",
    installed,
  });
  const configBuild = configBuildIn([eden("eden"), eden("eden-nightly"), eden("eden-flatpak", "flatpak")]);
  const key = (id: string) => fileJob(id, "firmware", configBuild).running;
  assert.equal(key("eden-nightly"), key("eden"));
  assert.notEqual(key("eden-flatpak"), key("eden"));
  const fix: Fix = { kind: "files", build: "eden-nightly", keys: ["firmware"] };
  assert.deepEqual(jobsOf(fix, configBuild), [fileJob("eden", "firmware", configBuild)]);
  // Not installed, it reads no config yet; unknown to the list, neither.
  assert.equal(configBuildIn([eden("eden", "appimage", false)])("eden"), "eden");
  assert.equal(configBuild("rpcs3"), "rpcs3");
});

test("a text has no job, and preparing a game is also an install of its build", () => {
  assert.deepEqual(jobsOf({ kind: "text" }, own), []);
  assert.deepEqual(jobsOf({ kind: "prepare", path: "/roms/a.nup", build: "banana-native" }, own), [
    installJob(install("banana-native", true)),
  ]);
});

test("a build's jobs are its install and its files', not another build's", () => {
  assert.ok(isJobOf(installJob(install("eden", false)).running, "eden"));
  assert.ok(isJobOf(fileJob("eden", "firmware", own).running, "eden"));
  assert.ok(!isJobOf(installJob(install("eden-nightly", true)).running, "eden"));
  assert.ok(!isJobOf(fileJob("eden-nightly", "firmware", own).running, "eden"));
});

test("problems can be fixed when any has more than its text", () => {
  assert.equal(canFix(fixesFor([], emulators)), false);
  assert.equal(canFix(fixesFor([problem("disk_low")], emulators)), false);
  assert.equal(canFix(fixesFor([problem("disk_low"), emulatorMissing("eden")], emulators)), true);
  assert.equal(canFix(fixesFor([notPrepared, unsupported], emulators)), false);
});

test("files wait for their own build to be installed, not for another one nor for a core", () => {
  const files: FilesFix = { kind: "files", build: "retroarch", core: "mgba", keys: ["gba_bios"] };
  const waits = (...fixes: Fix[]) =>
    waitsForBuild(
      files,
      [...fixes, files].map((fix) => ({ problems: [], fix })),
    );
  assert.equal(waits(install("retroarch", true, ["mgba"])), true);
  assert.equal(waits(install("retroarch", false, ["mgba"])), false);
  assert.equal(waits(install("retroarch-nightly", true)), false);
  assert.equal(waits(), false);
});
