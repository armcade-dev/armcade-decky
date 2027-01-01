import { callable } from "@decky/api";
import type { Extra } from "./extras";

// The CLI contract this plugin speaks (`api` in `armcade version --json`).
export const API_VERSION = 1;

// Error codes from armcade's docs/cli.md, plus the ones the plugin finds itself (last group).
export type ErrorCode =
  | "usage"
  | "not_found"
  | "game_missing"
  | "game_unknown"
  | "game_unidentified"
  | "holds_games"
  | "disc_key_missing"
  | "game_encrypted"
  | "not_a_game"
  | "emulator_missing"
  | "emulator_unmanaged"
  | "core_missing"
  | "emulator_unsupported"
  | "format_unsupported"
  | "game_not_prepared"
  | "game_unsupported"
  | "game_version_unsupported"
  | "game_running"
  | "prepare_busy"
  | "prepare_failed"
  | "prepare_unsupported"
  | "game_name_invalid"
  | "arch_mismatch"
  | "invalid_file"
  | "version_invalid"
  | "version_current"
  | "already_exists"
  | "system_files_missing"
  | "system_file_unknown"
  | "setting_invalid"
  | "setting_unsupported"
  | "setting_scope"
  | "download_failed"
  | "ra_unsupported"
  | "ra_unhashable"
  | "ra_dump_unknown"
  | "cancelled"
  | "vulkan_missing"
  | "disk_low"
  | "build_unavailable"
  | "state_corrupt"
  | "io_failed"
  | "auth_failed"
  | "exec_failed"
  | "internal"
  | "cli_missing"
  | "cli_failed"
  | "api_mismatch"
  | "no_network"
  | "pairing_not_found"
  | "volume_busy"
  | "volume_failed";

export type Params = Record<string, unknown>;

// An error or a problem: `code` and `params` are the contract, `message` is the English fallback.
export interface CliError {
  code: string;
  params?: Params;
  message: string;
}

export type Envelope<T> = { ok: true; data: T } | { ok: false; error: CliError };

export interface Version {
  version: string;
  api: number;
  arch: string;
}

export interface SystemStatus {
  system: string;
  emulator?: string;
  choice: string;
  core?: string;
  core_choice?: string;
  problems: CliError[];
}

export interface Doctor {
  ok: boolean;
  systems: SystemStatus[];
  device: CliError[];
}

export interface Emulator {
  id: string;
  name: string;
  adapter: string; // its program: armcade's and the system's builds of it share their settings and system files
  install: "appimage" | "system" | "flatpak"; // armcade installs, updates and removes only appimage builds
  systems: string[];
  installed: boolean;
  current?: { version: string; installed_at: string; icon?: string }; // icon: a file its AppImage carries
  cores?: CoreStatus[]; // a frontend's (RetroArch): it runs games with one of them
  problems: CliError[];
  openable?: boolean; // false: opened with no game, it shows nothing a controller can drive (absent: it does)
}

// A core a frontend offers: one it recommends, for these systems and best first, or another one installed.
export interface CoreStatus {
  id: string;
  name: string;
  systems?: string[];
  installed?: string; // its installed build
}

export const version = callable<[], Envelope<Version>>("version");
export const doctor = callable<[], Envelope<Doctor>>("doctor");
export const emulatorsList = callable<[], Envelope<{ emulators: Emulator[] }>>("emulators_list");

// A file as `games list --long` recognises it: what it is, not what runs it.
export interface Game {
  path: string;
  system: string;
  systems: string[]; // the systems its name allows
  title: string;
  kind: "game" | "update" | "dlc";
  identity?: string;
  base?: string; // an update's or DLC's game identity
  version?: number; // an update's or DLC's; a game's when its file carries it (.nup: 0 for the base game)
  files: string[]; // every file of the game, path first; a disc set's: its discs', after its path once written
  size: number; // bytes of files
  problems: CliError[]; // what stops this game itself (a missing disc key); its platform's are doctor's
  own?: boolean; // it has an emulator or settings of its own
  emulator?: string; // what runs it on this device, which may not be its system's (a newer CLI gives it)
  emulator_choice?: "game" | "system" | "default";
  unsupported_by?: string; // the emulator passed over, as it does not run this game (a newer CLI gives it)
  extras_from?: string[]; // the programs whose updates folder it reads, when not its emulator's own (a newer CLI)
  discs?: Disc[]; // a disc set's, in order: a multi-disc game listed as one
}

export interface Disc {
  path: string;
  disc: number;
  files: string[];
  size: number;
}

// A file `games list --all` lists without recognising it.
export interface Unrecognised {
  path: string;
  reason: "unknown" | "unreadable" | "missing"; // missing: a path given that is not there
}

// What a listing ends with: its items, which also come one batch at a time as `items` events while it runs.
export interface Listing<T> {
  count: number;
  items?: T[]; // absent when there are none
}

// A job's progress line, relayed by the backend as a `progress` event with the job ID the frontend gave and its
// number among the job's (`seq`, from 1): events are not sure to arrive, nor in order.
export interface Progress {
  type: "progress";
  step: string;
  item: string;
  progress: number;
  seq?: number;
}

export interface Installed {
  emulator: string;
  version: string;
}

export const cliPath = callable<[], string>("cli_path");
// An icon file `emulators list` names, as a data URI the page can draw; null when it is not an image.
export const emulatorIcon = callable<[path: string], string | null>("emulator_icon");
// Listings are jobs: their items come as they are found (see jobs.ts's withJob), and the job can be cancelled.
// Every file in folders, alone (not their subfolders), whatever its kind: what the library joins its shortcuts to.
export const gamesLibrary = callable<[job: string, dirs: string[]], Envelope<Listing<Game | Unrecognised>>>(
  "games_library",
);
// The games among paths, files or folders (subfolders too), recognised: what a pick of games, or a search for new
// games, opens. With extras, their updates and DLC too.
export const gamesRecognise = callable<
  [job: string, paths: string[], extras: boolean],
  Envelope<Listing<Game | Unrecognised>>
>("games_recognise");
// The updates and DLC in a folder (Switch), each with its game's identity: to match games kept elsewhere.
export const gamesExtras = callable<[job: string, dir: string], Envelope<Listing<Extra>>>("games_extras");
// Copies a game, whole, into a folder: a job, with progress by bytes. The copy's path is a new game.
export const gamesCopy = callable<
  [job: string, path: string, dir: string],
  Envelope<{ path: string; files: string[] }>
>("games_copy");
// Moves a game, whole, into a folder, with the emulator chosen for it: a job. Its shortcut must follow.
export const gamesMove = callable<
  [job: string, path: string, dir: string],
  Envelope<{ path: string; files: string[] }>
>("games_move");
// A file that may be a game, by its name alone (`games list` without `--long`).
export interface Candidate {
  path: string;
  title: string;
  systems: string[];
}
export const gamesCandidates = callable<[job: string, dir: string], Envelope<Listing<Candidate>>>("games_candidates");
// The same for dir alone, without its subfolders.
export const gamesHere = callable<[job: string, dir: string], Envelope<Listing<Candidate>>>("games_here");
// Deletes a game's files, every one of them, and forgets the emulator chosen for it.
// extras: its updates and DLC go too. keepGenerated: what emulators made from it stays, for another file of the game.
export const gamesRemove = callable<
  [path: string, extras: boolean, keepGenerated: boolean],
  Envelope<{ path: string; generated?: string[]; extras?: string[] }>
>("games_remove");
// A game prepared for its emulator: `pack` is what the emulator runs in its place.
export interface Prepared {
  path: string;
  emulator: string;
  pack: string;
}
// The preparation the backend runs, with its last event, or how the last one ended.
export interface PrepareState {
  job: string;
  path: string;
  build: string;
  event: Progress | null;
  result: Envelope<Prepared> | null;
}
// Prepares a game for its emulator, which takes minutes: a job, one at a time, with the steps `tools`, `code`,
// `extract` and `shaders` (`tools` has no real progress: it stays 0). It goes on in the backend whatever becomes of
// the page.
// build: the emulator it is prepared for, for gamesPrepareState to tell.
export const gamesPrepare = callable<[job: string, path: string, build: string], Envelope<Prepared>>("games_prepare");
// What a page asks as it opens: the preparation running, or how one ended, until gamesPrepareTold says it was shown.
export const gamesPrepareState = callable<[], PrepareState | null>("games_prepare_state");
// This frontend showed how the preparation ended: the next one to load is not told of it again.
export const gamesPrepareTold = callable<[job: string], void>("games_prepare_told");
// The result of a preparation that is running, for a page that did not start it; null when it is not.
export const gamesPrepareWait = callable<[job: string], Envelope<Prepared> | null>("games_prepare_wait");
// Stops a running job, which then answers `cancelled`.
export const jobCancel = callable<[job: string], boolean>("job_cancel");
// cores: a frontend's to install too.
export const emulatorsInstall = callable<[job: string, emulator: string, cores?: string[]], Envelope<Installed>>(
  "emulators_install",
);

// What runs a system's or a game's games: the emulator and, for a frontend (RetroArch), its core.
export interface SystemChoice {
  system: string;
  emulator?: string;
  choice: "game" | "system" | "default";
  core?: string; // only for a frontend
  core_choice?: "game" | "system" | "default";
}

export interface SystemFile {
  key: string;
  required: boolean;
  set?: string; // the files any of which serves: required then means one of them
  help: string;
  path?: string; // where the emulator has it; absent: not there
  missing: boolean; // to be added: required and not there, nor another file of its set
  accepts?: ("file" | "dir")[]; // proposed to the CLI; absent: a file
  systems?: string[]; // the only ones of its core's it is for; absent: all, or the one asked for
}

export const systemsList = callable<[], Envelope<{ systems: SystemChoice[] }>>("systems_list");
export const systemsUse = callable<
  [system: string, emulator: string | null, core?: string | null],
  Envelope<SystemChoice>
>("systems_use");
export const emulatorsUpdate = callable<[job: string, emulator: string], Envelope<unknown>>("emulators_update");
export const emulatorsRemove = callable<[emulator: string], Envelope<unknown>>("emulators_remove");
// core: a frontend's core, for the files it reads; system: for that one alone, required as its games need them.
export const emulatorsFilesList = callable<
  [emulator: string, core?: string, system?: string],
  Envelope<{ files: SystemFile[] }>
>("emulators_files_list");
// A job: some files take minutes to install (RPCS3 runs to install its firmware).
export const emulatorsFilesAdd = callable<
  [job: string, emulator: string, key: string, path: string],
  Envelope<{ files: SystemFile[] }>
>("emulators_files_add");

// The levels a setting can be set at, from the widest: each has those its emulator reads.
export type SettingLevel = "emulator" | "system" | "core" | "game";

export interface SettingSpec {
  key: string;
  kind: "enum" | "dir" | "preset"; // a newer CLI's own kinds are not shown
  scopes: SettingLevel[]; // from the widest
  options?: string[]; // an enum's; a preset's come from configOptions
  default?: string;
  help: string;
  systems?: string[]; // the systems that have it; absent: all
  cores?: string[]; // the frontend's cores that have it; absent: any
  value: string; // "" when unset: the emulator uses `default`; or when it holds one armcade has none for (`stored`)
  stored?: string; // set in the emulator's own menu to a value armcade has none for, as the emulator holds it
  from?: SettingLevel; // where the value comes from; absent for the emulator's own level
}

// A setting is found by emulator, system and core (a frontend's: its own settings).
export const configSpecs = callable<
  [emulator: string, system: string | null, game: string | null, core?: string | null],
  Envelope<{ emulator: string; settings: SettingSpec[] }>
>("config_specs");
// One of the values of a setting of kind `preset`, which also takes "off".
export interface PresetOption {
  value: string; // its path under the emulator's preset folder
  recommended?: boolean;
}

// The presets the emulator has installed, those recommended for the game's system or the core's first; none before
// its resources are installed.
export const configOptions = callable<
  [emulator: string, key: string, game?: string | null, core?: string | null],
  Envelope<{ emulator: string; key: string; options: PresetOption[] }>
>("config_options");
export const configSet = callable<
  [emulator: string, key: string, value: string, system: string | null, game: string | null, core?: string | null],
  Envelope<{ key: string; value: string }>
>("config_set");
export const configUnset = callable<
  [emulator: string, key: string, system: string | null, game: string | null, core?: string | null],
  Envelope<{ key: string; value: string }>
>("config_unset");
export const gamesUse = callable<
  [path: string, emulator: string | null, core?: string | null],
  Envelope<{ emulator: string }>
>("games_use");

// A game as `games show` gives it: also its updates and DLC, what runs it on this device, and what stops it.
export interface GameDetail extends Game {
  extras: string[]; // Switch updates and DLC found next to it
  extras_size?: number; // their bytes together (a newer CLI gives it)
  emulators?: string[]; // the emulators that can run it on this device (a newer CLI gives them)
  emulator?: string;
  problems: CliError[];
  emulator_choice: "game" | "system" | "default";
  core?: string; // only for a frontend
  core_choice?: "game" | "system" | "default";
  settings: { key: string; value: string; from: "game" | "emulator" }[];
  // What emulators made from the game and keep outside it (a prepared game's pack), deleted with the game; a size
  // the CLI had no time to count is absent (a newer CLI gives them).
  generated?: { size?: number; files: { path: string; size?: number }[] };
}

export const gamesShow = callable<[path: string], Envelope<GameDetail>>("games_show");

// The last run of the CLI, by a shortcut: `path` is the game's with its links followed (or `bios:<system>`,
// `emulator:<id>`), `at` when it started or failed. An emulator that started and then crashed is `started`.
export interface LastRun {
  path: string;
  emulator?: string;
  at: string;
  status: "started" | "failed";
  error?: CliError;
}
export const runLast = callable<[], Envelope<LastRun>>("run_last");

// A place games can be installed to: the home folder (no name) or a disk the user can write to.
export interface Root {
  path: string;
  name: string;
  removable: boolean;
  total: number;
  free: number;
}
export const roots = callable<[], Root[]>("roots");

// A file system on a removable disk (a card, a USB disk). Not mounted, it has no path nor free space.
export interface Volume {
  device: string;
  name: string;
  fstype: string;
  size: number;
  usb: boolean;
  path: string | null;
  free: number | null;
  writable: boolean;
}
export const volumes = callable<[], Volume[]>("volumes");
// Mounts a volume, a USB disk read-only: the volume with its path.
export const volumeMount = callable<[device: string], Envelope<Volume>>("volume_mount");
// Unmounts a volume: it can be unplugged, or mounted again.
export const volumeUnmount = callable<[device: string], Envelope<Record<string, never>>>("volume_unmount");

// A folder as the picker shows it: folders first, files only when asked for.
export interface Folder {
  path: string;
  parent: string | null;
  entries: { name: string; path: string; dir: boolean }[];
}
export const browse = callable<[path: string, files: boolean], Envelope<Folder>>("browse");
// Receiving games over the network into root: the URL a phone or a PC opens, and the token its QR code carries;
// stopped with receiveStop.
export const receiveStart = callable<[root: string], Envelope<{ url: string; token: string }>>("receive_start");
// Lets in the browser showing code, typed on the device.
export const receiveApprove = callable<[code: string], Envelope<Record<string, never>>>("receive_approve");
export const receiveStop = callable<[], void>("receive_stop");
export const absentMounts = callable<[paths: string[]], Record<string, string>>("absent_mounts");

export interface Device {
  arch: string;
  page_size: number;
  language: string;
  controllers: { name: string; vendor: string; product: string }[];
  screens: { name: string; mode: string }[];
  vulkan: string[];
}

export interface UpdateCheck {
  emulator: string;
  current: string;
  latest: string;
  updated: boolean;
}

export interface RaStatus {
  signed_in: boolean;
  user?: string;
  score?: number; // omitted offline
  softcore_score?: number;
  emulators: { emulator: string; signed_in: boolean; achievements: boolean; hardcore: boolean }[];
}

// A file as `retroachievements list` reads it: its RetroAchievements game, and signed in, the progress. No game:
// `problems` says why (an unknown dump, an unsupported system).
export interface RaGame {
  id: number;
  title: string;
  icon: string;
  achievements: number;
  points: number;
}
export interface RaProgress {
  unlocked: number;
  unlocked_hardcore: number;
  missable_locked?: number;
  missable_locked_hardcore?: number;
}
export interface RaItem {
  path: string;
  system?: string;
  console?: number;
  hash?: string;
  game?: RaGame;
  progress?: RaProgress;
  problems: CliError[];
}
// What it takes to beat the game: `next` is the ID of the achievement to unlock next.
export interface RaStory {
  total: number;
  win_condition: boolean;
  unlocked: number;
  unlocked_hardcore: number;
  beaten: boolean;
  beaten_hardcore: boolean;
  next?: number;
  next_hardcore?: number;
}
export interface RaAchievement {
  id: number;
  title: string;
  description: string;
  points: number;
  type?: string; // RetroAchievements' own, unfiltered: progression, win_condition, missable, or another
  badge: string;
  badge_locked: string;
  rarity: number;
  rarity_hardcore: number;
  unlocked: boolean;
  unlocked_hardcore: boolean;
}
export interface RaShow extends RaItem {
  story?: RaStory;
  achievements?: RaAchievement[];
}
// A job, like gamesLibrary: every file in folders, alone (not their subfolders).
export const raLibrary = callable<[job: string, dirs: string[]], Envelope<Listing<RaItem | Unrecognised>>>(
  "ra_library",
);
export const raShow = callable<[path: string], Envelope<RaShow>>("ra_show");

export const pluginVersion = callable<[], string>("plugin_version");
export const deviceShow = callable<[], Envelope<Device>>("device_show");
export const logs = callable<[], Envelope<{ lines: string[] }>>("logs");
export const emulatorsUpdateCheck = callable<[], Envelope<{ emulators: UpdateCheck[] }>>("emulators_update_check");
export const raStatus = callable<[], Envelope<RaStatus>>("ra_status");
export const raLogin = callable<[user: string, password: string], Envelope<{ user: string }>>("ra_login");
export const raLogout = callable<[], Envelope<unknown>>("ra_logout");
export const selfUninstall = callable<[], Envelope<unknown>>("self_uninstall");

// The plugin's own settings, kept by the backend in a file. `collections`: the ID of the Steam collection made
// for each platform, by system; a collection is Armcade's by its ID, whatever its name. `group_discs`: a multi-disc
// game is one game (the backend passes it to the CLI's listings).
export interface Settings {
  platform_collections: boolean;
  group_discs: boolean;
  collections: Record<string, string>;
}

const settingsLoad = callable<[], Partial<Settings>>("settings_load");
export const saveSettings = callable<[settings: Settings], boolean>("settings_save");

export async function loadSettings(): Promise<Settings> {
  return { platform_collections: true, group_discs: true, collections: {}, ...(await settingsLoad()) };
}
