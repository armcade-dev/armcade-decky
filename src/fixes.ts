// How each problem the CLI gives for a platform or a game is fixed: the one place that says so. Pure, so it is tested
// without Steam or the CLI.
import type { CliError, Emulator, ErrorCode, Params } from "./cli";
import type { JobKeys } from "./pageActions";

// What to do about a problem, from its own params: never from the page it is shown on.
export type Fix = InstallFix | FilesFix | PrepareFix | TextFix;

// Installs a build, its cores, or both at once.
export interface InstallFix {
  kind: "install";
  build: string;
  buildMissing: boolean; // false: only the cores are
  cores: string[];
}

// Adds system files, named as the CLI names them.
export interface FilesFix {
  kind: "files";
  build: string;
  core?: string;
  keys: string[];
  one_of?: string[][];
}

// Prepares the game at path, which installs its emulator too.
export interface PrepareFix {
  kind: "prepare";
  path: string;
  build: string;
}

// Nothing to press: the problem is shown as text only.
export interface TextFix {
  kind: "text";
}

// A fix and the problems it solves.
export interface ProblemFix {
  problems: CliError[];
  fix: Fix;
}

// How a code is fixed. A build and a core are told apart here, though both end up as an install.
type CodeFixKind = "installBuild" | "installCore" | "files" | "prepare" | "text";

// The fix of every code. The record is complete, so a new code does not compile until its fix is decided here.
const FIX_KIND_BY_CODE: Record<ErrorCode, CodeFixKind> = {
  emulator_missing: "installBuild",
  core_missing: "installCore",
  system_files_missing: "files",
  game_not_prepared: "prepare",

  usage: "text",
  not_found: "text",
  game_missing: "text",
  game_unknown: "text",
  game_unidentified: "text",
  holds_games: "text",
  disc_key_missing: "text",
  game_encrypted: "text",
  not_a_game: "text",
  emulator_unmanaged: "text",
  emulator_unsupported: "text",
  format_unsupported: "text",
  game_unsupported: "text",
  game_version_unsupported: "text",
  game_running: "text",
  prepare_busy: "text",
  prepare_failed: "text",
  prepare_unsupported: "text",
  game_name_invalid: "text",
  arch_mismatch: "text",
  invalid_file: "text",
  version_invalid: "text",
  version_current: "text",
  already_exists: "text",
  system_file_unknown: "text",
  setting_invalid: "text",
  setting_unsupported: "text",
  setting_scope: "text",
  download_failed: "text",
  ra_unsupported: "text",
  ra_unhashable: "text",
  ra_dump_unknown: "text",
  cancelled: "text",
  vulkan_missing: "text",
  disk_low: "text",
  build_unavailable: "text",
  state_corrupt: "text",
  io_failed: "text",
  auth_failed: "text",
  exec_failed: "text",
  internal: "text",
  cli_missing: "text",
  cli_failed: "text",
  api_mismatch: "text",
  no_network: "text",
  pairing_not_found: "text",
  volume_busy: "text",
  volume_failed: "text",
};

// The order to do them in: an emulator is installed before it is given files, and has them before it prepares a game.
const ORDER: Fix["kind"][] = ["install", "files", "prepare", "text"];

// The fixes for the problems of one platform or one game, taken together, in the order to do them. `emulators`: as
// `emulators list` gives them. A build Armcade does not install, or one missing from the list, is shown as text: wait
// for the list before calling, or every install shows as text.
export function fixesFor(problems: readonly CliError[], emulators: readonly Emulator[]): ProblemFix[] {
  const installable = new Set(emulators.filter((e) => e.install === "appimage").map((e) => e.id));
  const prepareFix = findPrepareFix(problems);
  const result: ProblemFix[] = [];
  for (const problem of problems) {
    const fix = fixOf(problem, installable, prepareFix);
    const at = result.findIndex((r) => canMerge(r.fix, fix));
    if (at < 0) result.push({ problems: [problem], fix });
    else result[at] = { problems: [...result[at].problems, problem], fix: mergeFixes(result[at].fix, fix) };
  }
  return ORDER.flatMap((kind) => result.filter((r) => r.fix.kind === kind));
}

// Whether any of them has something to press.
export const canFix = (fixes: readonly ProblemFix[]): boolean => fixes.some(({ fix }) => fix.kind !== "text");

// The build that stands for those sharing a build's config (emulators.ts's configBuildIn).
type ConfigBuild = (build: string) => string;

// The jobs a fix may start, so that one offered on two pages is one. A preparation uses its build until it
// ends, so it cannot run beside an install of it; its steps are kept in prepare.ts.
export function jobsOf(fix: Fix, configBuild: ConfigBuild): JobKeys[] {
  switch (fix.kind) {
    case "install":
      return [installJob(fix)];
    case "files":
      return fix.keys.map((key) => fileJob(fix.build, key, configBuild));
    case "prepare":
      return [installJob({ build: fix.build, buildMissing: true, cores: [] })];
    case "text":
      return [];
  }
}

// One install of a build at a time, whatever cores each brings: the CLI goes through the build's own install first,
// which deletes what another one is downloading. An error is told of the build, if it was to be installed, and the cores.
export function installJob({ build, buildMissing, cores }: Omit<InstallFix, "kind">): JobKeys {
  const key = `install:${build}`;
  return { running: key, own: [...(buildMissing ? [key] : []), ...cores.map((core) => `${key}/${core}`)] };
}

// The core that asks for the file does not matter: the build has it for all, and so have the builds that
// share its config.
export function fileJob(build: string, file: string, configBuild: ConfigBuild): JobKeys {
  const key = `file:${configBuild(build)}/${file}`;
  return { running: key, own: [key] };
}

// Whether a job's key (`running`) is of this build: its install, or a file added to it.
export const isJobOf = (key: string, build: string): boolean =>
  key === `install:${build}` || key.startsWith(`file:${build}/`);

// Whether these files can be added only once another of the fixes has installed their build: until then the CLI may put
// them in the folder of another build of the same program (a Flatpak), and the problem stays.
export const waitsForBuild = (files: FilesFix, fixes: readonly ProblemFix[]): boolean =>
  fixes.some(({ fix }) => fix.kind === "install" && fix.buildMissing && fix.build === files.build);

// The build a problem is about. `emulator` alone does not always say: for a core or system files it is the adapter,
// which several builds share. A CLI older than the `build` param gives only that, so it stands in for the build.
const buildOf = (params: Params): string | undefined => stringParam(params.build) ?? stringParam(params.emulator);

// undefined for a code of a newer CLI.
function fixKindOf(code: string): CodeFixKind | undefined {
  const byCode: Partial<Record<string, CodeFixKind>> = FIX_KIND_BY_CODE;
  return byCode[code];
}

// How the game is prepared, if it can be: preparing one the installed build cannot run would take minutes for nothing.
function findPrepareFix(problems: readonly CliError[]): PrepareFix | undefined {
  // Checked by name: the table says how a code is fixed, and these only rule out another code's fix.
  if (problems.some((p) => p.code === "game_unsupported" || p.code === "game_version_unsupported")) return undefined;
  const params = problems.find((p) => fixKindOf(p.code) === "prepare")?.params ?? {};
  const path = stringParam(params.path);
  const build = buildOf(params);
  return path && build ? { kind: "prepare", path, build } : undefined;
}

// One problem's fix: text when it lacks the params the fix needs.
function fixOf(problem: CliError, installable: ReadonlySet<string>, prepareFix: PrepareFix | undefined): Fix {
  const params = problem.params ?? {};
  const build = buildOf(params);
  const core = stringParam(params.core);
  if (!build) return { kind: "text" };
  switch (fixKindOf(problem.code)) {
    case "installBuild":
      if (!installable.has(build)) break;
      if (build === prepareFix?.build) return prepareFix; // preparing the game installs it
      return { kind: "install", build, buildMissing: true, cores: [] };
    case "installCore":
      if (core && installable.has(build)) return { kind: "install", build, buildMissing: false, cores: [core] };
      break;
    case "files":
      if (isStringArray(params.keys) && params.keys.length > 0) {
        const one_of = isStringArrays(params.one_of) ? params.one_of : undefined;
        return { kind: "files", build, ...(core && { core }), keys: params.keys, ...(one_of && { one_of }) };
      }
      break;
    case "prepare":
      if (prepareFix) return prepareFix;
      break;
  }
  return { kind: "text" };
}

// Whether one action does both fixes: a build and its cores are installed at once, and preparing a game installs its
// emulator.
function canMerge(a: Fix, b: Fix): boolean {
  if (a.kind === "install" && b.kind === "install") return a.build === b.build;
  return a.kind === "prepare" && b.kind === "prepare"; // a game is prepared once
}

function mergeFixes(a: Fix, b: Fix): Fix {
  if (a.kind !== "install" || b.kind !== "install") return a;
  return { ...a, buildMissing: a.buildMissing || b.buildMissing, cores: [...new Set([...a.cores, ...b.cores])] };
}

const stringParam = (value: unknown): string | undefined => (typeof value === "string" && value ? value : undefined);

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === "string");

const isStringArrays = (value: unknown): value is string[][] => Array.isArray(value) && value.every(isStringArray);
