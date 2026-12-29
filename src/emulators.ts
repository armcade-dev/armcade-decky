import type { Emulator } from "./cli";

// A program (Eden) and its builds (stable, nightly, GCC): what the user installs is a build, what they configure
// is the program (the CLI's adapter), whose builds share their settings and system files; a Flatpak keeps its own.
export interface Program {
  adapter: string;
  name: string;
  systems: string[];
  builds: Emulator[];
}

export function programs(emulators: Emulator[]): Program[] {
  const byAdapter = new Map<string, Emulator[]>();
  for (const e of emulators) byAdapter.set(e.adapter, [...(byAdapter.get(e.adapter) ?? []), e]);
  return [...byAdapter].map(([adapter, builds]) => ({
    adapter,
    name: (builds.find((b) => b.id === adapter) ?? builds[0]).name,
    systems: [...new Set(builds.flatMap((b) => b.systems))],
    builds,
  }));
}

// The build to install when none is: the one the program is named after.
export const mainBuild = ({ adapter, builds }: Program): Emulator => builds.find((b) => b.id === adapter) ?? builds[0];

// A frontend's (RetroArch) build that its cores are installed and read through; undefined for any other program.
export const frontendOf = (program: Program): Emulator | undefined =>
  program.builds.some((b) => b.cores) ? (program.builds.find((b) => b.installed) ?? mainBuild(program)) : undefined;

// The icon of a program: the one any of its installed builds carries.
export const iconOf = (builds: Emulator[]): string | undefined => builds.find((b) => b.current?.icon)?.current?.icon;

export const namesOf = (emulators: Emulator[]): Record<string, string> =>
  Object.fromEntries(emulators.map((e) => [e.id, e.name]));

// A core's name, as the frontend that offers it gives it.
export const coreName = (emulators: Emulator[], core: string): string =>
  emulators.flatMap((e) => e.cores ?? []).find((c) => c.id === core)?.name ?? core;

// The installed builds of a program, by the config they read: the ones armcade or the system installed share one,
// and each Flatpak keeps its own (`~/.var/app/<app ID>`). Each group's settings and system files are set through its
// first build's ID; the shared group comes first.
export function configs(builds: Emulator[]): Emulator[][] {
  const installed = builds.filter((b) => b.installed);
  const shared = installed.filter((b) => b.install !== "flatpak");
  const own = installed.filter((b) => b.install === "flatpak").map((b) => [b]);
  return shared.length > 0 ? [shared, ...own] : own;
}

// The builds a platform's own settings are asked of: one per installed config that runs it. The one that runs the
// platform (runner) comes first; the others too, as a game may run with another emulator than its platform. No
// frontend: what it keeps for a platform is its cores'.
export function platformBuilds(system: string, runner: string | undefined, emulators: Emulator[]): Emulator[] {
  const able = emulators.filter((e) => e.systems.includes(system));
  const builds = programs(able)
    .filter((p) => !frontendOf(p))
    .flatMap((p) => configs(p.builds))
    .map((group) => group.find((b) => b.id === runner) ?? group[0]);
  const runs = (b: Emulator) => readsConfigOf(b, runner, emulators);
  return [...builds.filter(runs), ...builds.filter((b) => !runs(b))];
}

// Whether what is set through build applies to the games that runner, a build's ID, runs: they read one config
// (configs). A runner not installed counts too, as it will read it once it is.
export function readsConfigOf(build: Emulator, runner: string | undefined, emulators: Emulator[]): boolean {
  if (build.id === runner) return true;
  const other = emulators.find((e) => e.id === runner);
  return other?.adapter === build.adapter && other.install !== "flatpak" && build.install !== "flatpak";
}

// The build that stands for each config: the first of those that read it. One not installed stands for itself.
export const configBuildIn =
  (emulators: Emulator[]) =>
  (build: string): string => {
    const adapter = emulators.find((e) => e.id === build)?.adapter;
    const groups = configs(emulators.filter((e) => e.adapter === adapter));
    return groups.find((group) => group.some((e) => e.id === build))?.[0].id ?? build;
  };

// The other installed builds that read e's config: a change to its settings or system files reaches them too.
export function sharesWith(e: Emulator, emulators: Emulator[]): Emulator[] {
  const group = configs(emulators.filter((b) => b.adapter === e.adapter)).find((g) => g.some((b) => b.id === e.id));
  return (group ?? []).filter((b) => b.id !== e.id);
}

// The emulators a game can be played with: the ones the CLI says can run it on this device (a format only some
// read), else every one that runs its system.
export function choicesFor(game: { system: string; emulators?: string[] }, emulators: Emulator[]): Emulator[] {
  const able = game.emulators;
  return emulators.filter((e) => (able ? able.includes(e.id) : e.systems.includes(game.system)));
}

export type BuildAction = "install" | "update" | "open" | "remove";

// What a build's row offers. Armcade installs, updates and removes only what it installed (`appimage`); a build
// installed outside it is opened like any other, and changed where it was installed. One the CLI says is not
// `openable` (alone, it shows nothing a controller can drive) is never opened.
export function buildActions(e: Emulator, update: boolean): BuildAction[] {
  if (!e.installed) return e.install === "appimage" ? ["install"] : [];
  const open = e.openable === false ? [] : (["open"] as const);
  if (e.install !== "appimage") return [...open];
  return [...(update ? (["update"] as const) : []), ...open, "remove"];
}
