// Where a kind of machine goes among its maker's: arcades, home consoles, handhelds, then computers, as a
// collection is shelved.
const KINDS = ["arcade", "console", "handheld", "computer"] as const;
type Kind = (typeof KINDS)[number];

// The maker, the kind and the year of each platform's machine: what platforms are lined up by. A platform missing
// here is one this table has not caught up with: it goes last.
const MACHINES: Record<string, { maker: string; kind: Kind; year: number }> = {
  psx: { maker: "Sony", kind: "console", year: 1994 },
  ps2: { maker: "Sony", kind: "console", year: 2000 },
  psp: { maker: "Sony", kind: "handheld", year: 2004 },
  ps3: { maker: "Sony", kind: "console", year: 2006 },
  gc: { maker: "Nintendo", kind: "console", year: 2001 },
  wii: { maker: "Nintendo", kind: "console", year: 2006 },
  switch: { maker: "Nintendo", kind: "console", year: 2017 },
};

// Platforms as a collection is shelved: by maker, the makers by name; a maker's machines by kind, and oldest
// first within a kind. The platforms of no known maker come last, under no name.
export function byMaker(systems: string[]): [maker: string | undefined, systems: string[]][] {
  const kind = (system: string) => KINDS.indexOf(MACHINES[system].kind);
  const groups = new Map<string | undefined, string[]>();
  for (const system of systems) {
    const maker = MACHINES[system]?.maker;
    groups.set(maker, [...(groups.get(maker) ?? []), system]);
  }
  return [...groups]
    .sort(([a], [b]) => (a === undefined ? 1 : b === undefined ? -1 : a.localeCompare(b)))
    .map(([maker, list]) => [
      maker,
      maker === undefined
        ? list.sort((a, b) => a.localeCompare(b))
        : list.sort((a, b) => kind(a) - kind(b) || MACHINES[a].year - MACHINES[b].year || a.localeCompare(b)),
    ]);
}

// The same in one list: the one order for every place platforms are lined up.
export const inPlatformOrder = (systems: string[]): string[] => byMaker(systems).flatMap(([, list]) => list);
