import type { Emulator } from "./cli";

// A program (Eden) and its builds (stable, nightly, GCC): what the user installs is a build, what they configure
// is the program, as every build of it shares its settings and system files (the CLI's adapter).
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

// The icon of a program: the one any of its installed builds carries.
export const iconOf = (builds: Emulator[]): string | undefined => builds.find((b) => b.current?.icon)?.current?.icon;

export const namesOf = (emulators: Emulator[]): Record<string, string> =>
  Object.fromEntries(emulators.map((e) => [e.id, e.name]));
