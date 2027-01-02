// Armcade's shortcuts in Steam: the library, as nothing else keeps a list of games.

// Steam's app type for a non-Steam shortcut.
const SHORTCUT = 1073741824;

// One shell word: launch options go through a shell (ArmadaOS adds `%command%` to every shortcut).
export function quote(arg: string): string {
  return `'${arg.replace(/'/g, `'\\''`)}'`;
}

export function launchOptions(path: string): string {
  return `run ${quote(path)}`;
}

// The game path in a shortcut's launch options (after anything prefixed to them), or undefined when they do not
// run a game.
export function gamePath(options: string): string | undefined {
  const match = /(?:^|\s)run\s+(?!--)(.+)$/.exec(options);
  if (!match) return undefined;
  let path = "";
  let quoted: "'" | '"' | undefined;
  const rest = match[1].trimEnd();
  for (let i = 0; i < rest.length; i++) {
    const c = rest[i];
    if (quoted === "'") {
      if (c === "'") quoted = undefined;
      else path += c;
    } else if (c === "\\" && i + 1 < rest.length) {
      path += rest[++i];
    } else if (quoted === '"') {
      if (c === '"') quoted = undefined;
      else path += c;
    } else if (c === "'" || c === '"') {
      quoted = c;
    } else if (/\s/.test(c)) {
      return undefined; // more than one argument: not a shortcut Armcade made
    } else {
      path += c;
    }
  }
  return quoted || !path ? undefined : path;
}

// Launch options running the game at another path, keeping what came before `run` (ArmadaOS' launcher);
// undefined when they do not run a game.
export function repointed(options: string, path: string): string | undefined {
  const match = /(?:^|\s)run\s+(?!--)(.+)$/.exec(options);
  if (!match || gamePath(options) === undefined) return undefined;
  const run = match.index + match[0].indexOf("run");
  return options.slice(0, run) + launchOptions(path);
}

function unquoted(path: string): string {
  return path.replace(/^"(.*)"$/, "$1");
}

// Whether a shortcut's exe is the CLI. A shortcut just removed has empty details while Steam still lists it.
export function isCliShortcut(details: { strShortcutExe?: string }, cli: string): boolean {
  return typeof details.strShortcutExe === "string" && unquoted(details.strShortcutExe) === cli;
}

function details(appid: number): Promise<{ strShortcutExe: string; strShortcutLaunchOptions: string }> {
  const cached = window.appDetailsStore?.GetAppDetails(appid);
  if (cached) return Promise.resolve(cached);
  return new Promise((resolve) => {
    let done = false;
    const registration = SteamClient.Apps.RegisterForAppDetails(appid, (d) => {
      if (done) return;
      done = true;
      setTimeout(() => registration.unregister());
      resolve(d);
    });
  });
}

export interface Shortcut {
  appid: number;
  name: string;
  path: string;
}

// App IDs of the shortcuts removed since the plugin loaded: an app ID is not given to another shortcut.
const removed = new Set<number>();

// The shortcuts that are still there: Steam goes on listing one for a moment after it is asked to remove it, so
// the ones removed here are left out by their app ID rather than by waiting for Steam.
export function present(shortcuts: Shortcut[], gone: Set<number>): Shortcut[] {
  return shortcuts.filter((s) => !gone.has(s.appid));
}

// Removes games' shortcuts: from then on armcadeShortcuts does not give them.
export function removeShortcuts(appids: number[]) {
  for (const appid of appids) {
    removed.add(appid);
    SteamClient.Apps.RemoveShortcut(appid);
  }
}

// Where the games moved since the plugin loaded are now, by app ID: Steam's details go on giving a shortcut's old
// launch options for a moment after SetAppLaunchOptions.
const moved = new Map<number, string>();

// The game path a shortcut runs: the one it was just pointed at, until Steam's own options say the same.
export function currentPath(appid: number, options: string, pointed: Map<number, string>): string | undefined {
  const path = gamePath(options);
  const now = pointed.get(appid);
  if (path === undefined || now === undefined) return path;
  if (path === now) pointed.delete(appid);
  return now;
}

// The games added since the plugin loaded that Steam does not list yet, by app ID: a shortcut takes a moment after
// AddShortcut to show up among the apps with its exe and its launch options.
const added = new Map<number, Omit<Shortcut, "appid">>();

// The shortcuts Steam lists and the ones just added it does not list yet; one it lists is its own from then on.
export function withAdded(shortcuts: Shortcut[], pending: Map<number, Omit<Shortcut, "appid">>): Shortcut[] {
  for (const s of shortcuts) pending.delete(s.appid);
  return [...shortcuts, ...[...pending].map(([appid, s]) => ({ appid, ...s }))];
}

// The shortcuts whose exe is Armcade's CLI, with the game path each runs.
export async function armcadeShortcuts(cli: string): Promise<Shortcut[]> {
  const found = (await shortcutsOf(cli)).map((s) => {
    const path = currentPath(s.appid, s.details.strShortcutLaunchOptions, moved);
    const name = window.appStore?.GetAppOverviewByAppID(s.appid)?.display_name ?? "";
    return path ? { appid: s.appid, name, path } : undefined;
  });
  return present(
    withAdded(
      found.filter((s): s is Shortcut => s !== undefined),
      added,
    ),
    removed,
  );
}

// The Armcade game a shortcut runs, or undefined when the app is not one of Armcade's game shortcuts.
export async function armcadeGame(cli: string, appid: number): Promise<Shortcut | undefined> {
  const app = window.appStore?.GetAppOverviewByAppID(appid);
  if (!app || app.app_type !== SHORTCUT) return undefined;
  const d = await details(appid);
  const path = isCliShortcut(d, cli) ? currentPath(appid, d.strShortcutLaunchOptions, moved) : undefined;
  return path ? { appid, name: app.display_name, path } : undefined;
}

// The shortcut of a game.
export const shortcutAt = async (cli: string, path: string): Promise<Shortcut | undefined> =>
  (await armcadeShortcuts(cli)).find((s) => s.path === path);

// Whether an app runs Armcade: a game of its, an emulator opened with none or a console's menu.
export async function isArmcadeApp(cli: string, appid: number): Promise<boolean> {
  if (window.appStore?.GetAppOverviewByAppID(appid)?.app_type !== SHORTCUT) return false;
  return isCliShortcut(await details(appid), cli);
}

// Whether an app is one of Armcade's game shortcuts, from what Steam already holds: for a render, which cannot wait.
// False while Steam has not loaded the app's details.
export function isArmcadeGameNow(cli: string, appid: number): boolean {
  const app = window.appStore?.GetAppOverviewByAppID(appid);
  const d = app?.app_type === SHORTCUT ? window.appDetailsStore?.GetAppDetails(appid) : undefined;
  return !!d && isCliShortcut(d, cli) && currentPath(appid, d.strShortcutLaunchOptions, moved) !== undefined;
}

// Adds a shortcut that runs the CLI with these options. Steam ignores AddShortcut's name and quotes its paths: the
// Set* calls fix both.
async function addCliShortcut(cli: string, name: string, options: string): Promise<number> {
  const dir = cli.slice(0, cli.lastIndexOf("/"));
  const appid = await SteamClient.Apps.AddShortcut(name, cli, dir, options);
  SteamClient.Apps.SetShortcutName(appid, name);
  SteamClient.Apps.SetShortcutExe(appid, cli);
  SteamClient.Apps.SetShortcutStartDir(appid, dir);
  SteamClient.Apps.SetAppLaunchOptions(appid, options);
  return appid;
}

export async function addShortcut(cli: string, name: string, path: string): Promise<number> {
  const appid = await addCliShortcut(cli, name, launchOptions(path));
  added.set(appid, { name, path });
  return appid;
}

// Points a game's shortcut at the path its file moved to: the same appid, so playtime, artwork and collections stay.
export async function repoint(appid: number, path: string): Promise<void> {
  const options = (await details(appid)).strShortcutLaunchOptions;
  SteamClient.Apps.SetAppLaunchOptions(appid, repointed(options, path) ?? launchOptions(path));
  moved.set(appid, path);
}

// The system a shortcut boots the BIOS of (`run --bios <system>`), or undefined.
export function biosSystem(options: string): string | undefined {
  return /(?:^|\s)run\s+--bios\s+(\S+)\s*$/.exec(options)?.[1];
}

async function shortcutsOf(cli: string) {
  const apps: { appid: number; app_type: number }[] = (window as any).appStore?.allApps ?? [];
  const all = await Promise.all(
    apps.filter((a) => a.app_type === SHORTCUT).map(async (a) => ({ appid: a.appid, details: await details(a.appid) })),
  );
  return all.filter((s) => isCliShortcut(s.details, cli));
}

// The emulator a shortcut opens with no game (`emulators open <name> [--games-dir <dir>]...`), or undefined.
export function openedEmulator(options: string): string | undefined {
  return /(?:^|\s)emulators\s+open\s+(\S+)(?:\s+--games-dir\s.*)?\s*$/.exec(options)?.[1];
}

// The launch options a shortcut made for the occasion and left by an earlier run takes to run options, keeping what
// came before them (ArmadaOS' launcher); undefined when it already runs them.
export function relaunched(current: string, options: string): string | undefined {
  const command = options.split(" ").slice(0, 2).join(" "); // "emulators open", "run --bios"
  const at = current.indexOf(command);
  const next = (at < 0 ? "" : current.slice(0, at)) + options;
  return next === current ? undefined : next;
}

// The launch options opening an emulator with no game, its game list showing the games in dirs.
export function openOptions(emulator: string, dirs: string[]): string {
  return [`emulators open ${emulator}`, ...dirs.map((d) => `--games-dir ${quote(d)}`)].join(" ");
}

// The launch options being opened: a second press while the first one's shortcut is still being added would add
// another.
const opening = new Set<string>();

// How long Steam is given to start a shortcut: it says nothing when it does not.
const START_TIMEOUT = 20_000;

// Runs the CLI with options for the occasion. Only what Steam launches is shown, so it runs from a shortcut made
// for it and removed when it closes; one left by an earlier run (isSame tells it by its options) is reused.
// Resolves once Steam has started it, which takes a few seconds with nothing on screen: the caller shows it.
async function openOnce(cli: string, name: string, options: string, isSame: (options: string) => boolean) {
  if (opening.has(options)) return;
  opening.add(options);
  try {
    // Steam goes on listing a shortcut for a moment after its removal: one removed here is not there to reuse.
    const found = (await shortcutsOf(cli)).find(
      (s) => !removed.has(s.appid) && isSame(s.details.strShortcutLaunchOptions),
    );
    // One left by an earlier run may hold other options (the library's folders then): it takes these.
    const relaunch = found && relaunched(found.details.strShortcutLaunchOptions, options);
    if (found && relaunch) SteamClient.Apps.SetAppLaunchOptions(found.appid, relaunch);
    const appid = found?.appid ?? (await addCliShortcut(cli, name, options));
    await new Promise<void>((started) => {
      const giveUp = setTimeout(started, START_TIMEOUT);
      const registration = SteamClient.GameSessions.RegisterForAppLifetimeNotifications((n) => {
        if (n.unAppID !== appid) return;
        clearTimeout(giveUp);
        started();
        if (n.bRunning) return;
        registration.unregister();
        removeShortcuts([appid]);
      });
      launch(appid);
    });
  } finally {
    opening.delete(options);
  }
}

// Opens a system's BIOS menu (where a PS2's language is set).
export function openBios(cli: string, system: string, name: string): Promise<void> {
  return openOnce(cli, name, `run --bios ${system}`, (o) => biosSystem(o) === system);
}

// Opens an emulator with no game: its own interface, for what Armcade offers no setting for, its game list showing
// the games in dirs.
export function openEmulator(cli: string, emulator: string, name: string, dirs: string[]): Promise<void> {
  return openOnce(cli, name, openOptions(emulator, dirs), (o) => openedEmulator(o) === emulator);
}

// A shortcut's 64-bit game ID, which RunGame takes: its app ID in the high half, the shortcut flag in the low.
export function gameId(appid: number): string {
  return ((BigInt(appid) << 32n) | 0x02000000n).toString();
}

// Starts a shortcut as Steam does from the library, so gamescope shows it. A shortcut just added may not be in the
// app store yet: its game ID is then computed.
export function launch(appid: number) {
  const known = window.appStore?.GetAppOverviewByAppID(appid)?.gameid;
  SteamClient.Apps.RunGame(known ?? gameId(appid), "", -1, 100);
}

// Steam hides apps through its collections, which also say which are hidden (an app's own
// `visible_in_game_list` stays true). Absent on a client without them: hiding is then not offered.
interface Collections {
  SetAppsAsHidden(appids: number[], hidden: boolean): void;
  BIsHidden(appid: number): boolean;
}

function collections(): Collections | undefined {
  const store = (window as any).collectionStore;
  return typeof store?.SetAppsAsHidden === "function" && typeof store.BIsHidden === "function" ? store : undefined;
}

// A game hidden from Steam's library stays one of Armcade's: it is only out of sight there.
export function isHidden(appid: number): boolean {
  return collections()?.BIsHidden(appid) ?? false;
}

export const canHide = () => collections() !== undefined;

export function setHidden(appids: number[], hidden: boolean) {
  collections()?.SetAppsAsHidden(appids, hidden);
}

// The collections a user makes, and Armcade for them. A collection is asked for by its ID each time: the one
// NewUnsavedCollection gives is not the one Steam keeps.
interface UserCollection {
  id: string;
  allApps: { appid: number }[];
  Save(): Promise<void>;
}

interface UserCollections {
  GetCollection(id: string): UserCollection | undefined;
  NewUnsavedCollection(name: string, filter: undefined, apps: unknown[]): UserCollection | undefined;
  AddOrRemoveApp(appids: number[], add: boolean, id: string): void;
  GetUserCollectionsByName?(name: string): UserCollection[] | undefined;
  userCollections?: (UserCollection & { displayName: string })[];
}

function userCollections(): UserCollections | undefined {
  const store = (window as any).collectionStore;
  const has = (method: string) => typeof store?.[method] === "function";
  return ["GetCollection", "NewUnsavedCollection", "AddOrRemoveApp"].every(has) ? store : undefined;
}

export const canCollect = () => userCollections() !== undefined;

// The apps Steam knows: AddOrRemoveApp throws on any other.
const known = (appids: number[]) => appids.filter((appid) => window.appStore?.GetAppOverviewByAppID(appid));

const appListeners = new Set<() => void>();
let listening = false;

// Calls `listener` after each change Steam makes to its apps; returns what stops it. Steam's registration cannot be
// undone, so there is one for everybody; its methods only work called on their object.
export function onAppsChanged(listener: () => void): () => void {
  const apps = SteamClient.Apps as any;
  if (!listening && typeof apps.RegisterForAppOverviewChanges === "function") {
    listening = true;
    // After Steam's own handlers of the change, which are what write the apps.
    apps.RegisterForAppOverviewChanges(() => setTimeout(() => [...appListeners].forEach((l) => l())));
  }
  appListeners.add(listener);
  return () => appListeners.delete(listener);
}

let stopWaiting: (() => void) | undefined;

// Calls `then` once Steam knows every one of these apps: a shortcut just added takes a moment to be one, and a
// collection cannot hold it before. Never when it knows them all already; a later call replaces the one waiting.
export function whenKnown(appids: number[], then: () => void) {
  stopWaiting?.();
  stopWaiting = undefined;
  if (known(appids).length === appids.length) return;
  const stop = onAppsChanged(() => {
    if (known(appids).length < appids.length) return;
    stop();
    then();
  });
  stopWaiting = stop;
}

// The apps a collection holds; undefined when there is no such collection (never made, or deleted in Steam).
export function collectionApps(id: string): number[] | undefined {
  return userCollections()
    ?.GetCollection(id)
    ?.allApps.map((a) => a.appid);
}

// The ID of a collection with this name, made by the user, Armcade on another device or here before; undefined when
// there is none. Steam keeps one collection by a name: saving a new one deletes the one there was, on every device.
export function collectionNamed(name: string): string | undefined {
  const store = userCollections();
  const named = store?.GetUserCollectionsByName
    ? store.GetUserCollectionsByName(name)
    : store?.userCollections?.filter((c) => c.displayName === name);
  return named?.[0]?.id;
}

// Makes a collection holding these apps: its ID, or undefined when Steam makes none. One with the same name is
// deleted: look for it first (collectionNamed).
export async function createCollection(name: string, appids: number[]): Promise<string | undefined> {
  const overviews = known(appids).map((appid) => window.appStore?.GetAppOverviewByAppID(appid));
  const collection = userCollections()?.NewUnsavedCollection(name, undefined, overviews);
  await collection?.Save();
  return collection?.id;
}

export function changeCollection(id: string, add: number[], remove: number[]) {
  if (known(add).length) userCollections()?.AddOrRemoveApp(known(add), true, id);
  if (known(remove).length) userCollections()?.AddOrRemoveApp(known(remove), false, id);
}

// Removes every shortcut that runs Armcade's CLI (games, BIOS menus and opened emulators): the first half of
// removing Armcade.
export async function removeArmcadeShortcuts(cli: string): Promise<number> {
  const shortcuts = await shortcutsOf(cli);
  for (const s of shortcuts) SteamClient.Apps.RemoveShortcut(s.appid);
  return shortcuts.length;
}

// Where Steam serves the portrait cover set on a shortcut (a jpg and a png address: one of them exists); none when
// the shortcut has no artwork of its own.
export function coverUrls(appid: number): string[] {
  const store = (window as any).appStore;
  const app = store?.GetAppOverviewByAppID(appid);
  return (app && store.GetCustomVerticalCapsuleURLs?.(app)) || [];
}
