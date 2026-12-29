import type { CoreStatus } from "./cli";

// Where a kind of machine goes among its maker's: arcades, home consoles, handhelds, then computers, as a
// collection is shelved.
const KINDS = ["arcade", "console", "handheld", "computer"] as const;
type Kind = (typeof KINDS)[number];

// A platform's machine: the name it is shown by, a shorter one where room is short (a tab), and the maker, the
// kind and the year platforms are lined up by.
interface Platform {
  name: string;
  short?: string;
  maker: string;
  kind: Kind;
  year: number;
}

// The machines by the CLI's system ids (ES-DE's folder names), more of them than the CLI knows today: a system it
// learns shows its name at once. Names are the machines' own, the same in every language. A platform missing here
// is shown by its id and goes last.
// prettier-ignore
const PLATFORMS: Record<string, Platform> = {
  nes: { name: "Nintendo Entertainment System", short: "NES", maker: "Nintendo", kind: "console", year: 1983 },
  snes: { name: "Super Nintendo", short: "SNES", maker: "Nintendo", kind: "console", year: 1990 },
  virtualboy: { name: "Virtual Boy", short: "VB", maker: "Nintendo", kind: "console", year: 1995 },
  n64: { name: "Nintendo 64", short: "N64", maker: "Nintendo", kind: "console", year: 1996 },
  gc: { name: "GameCube", short: "GC", maker: "Nintendo", kind: "console", year: 2001 },
  wii: { name: "Wii", maker: "Nintendo", kind: "console", year: 2006 },
  wiiu: { name: "Wii U", maker: "Nintendo", kind: "console", year: 2012 },
  switch: { name: "Nintendo Switch", short: "Switch", maker: "Nintendo", kind: "console", year: 2017 },
  switch2: { name: "Nintendo Switch 2", short: "Switch 2", maker: "Nintendo", kind: "console", year: 2025 },
  gb: { name: "Game Boy", short: "GB", maker: "Nintendo", kind: "handheld", year: 1989 },
  gbc: { name: "Game Boy Color", short: "GBC", maker: "Nintendo", kind: "handheld", year: 1998 },
  gba: { name: "Game Boy Advance", short: "GBA", maker: "Nintendo", kind: "handheld", year: 2001 },
  pokemini: { name: "Pokémon Mini", maker: "Nintendo", kind: "handheld", year: 2001 },
  nds: { name: "Nintendo DS", short: "NDS", maker: "Nintendo", kind: "handheld", year: 2004 },
  n3ds: { name: "Nintendo 3DS", short: "3DS", maker: "Nintendo", kind: "handheld", year: 2011 },
  psx: { name: "PlayStation", short: "PS1", maker: "Sony", kind: "console", year: 1994 },
  ps2: { name: "PlayStation 2", short: "PS2", maker: "Sony", kind: "console", year: 2000 },
  ps3: { name: "PlayStation 3", short: "PS3", maker: "Sony", kind: "console", year: 2006 },
  psp: { name: "PSP", maker: "Sony", kind: "handheld", year: 2004 },
  psvita: { name: "PlayStation Vita", short: "Vita", maker: "Sony", kind: "handheld", year: 2011 },
  "sg-1000": { name: "SG-1000", maker: "Sega", kind: "console", year: 1983 },
  mastersystem: { name: "Master System", short: "SMS", maker: "Sega", kind: "console", year: 1986 },
  megadrive: { name: "Mega Drive", short: "MD", maker: "Sega", kind: "console", year: 1988 },
  genesis: { name: "Genesis", short: "GEN", maker: "Sega", kind: "console", year: 1988 },
  segacd: { name: "Mega-CD", short: "MCD", maker: "Sega", kind: "console", year: 1991 },
  sega32x: { name: "32X", maker: "Sega", kind: "console", year: 1994 },
  saturn: { name: "Saturn", maker: "Sega", kind: "console", year: 1994 },
  dreamcast: { name: "Dreamcast", short: "DC", maker: "Sega", kind: "console", year: 1998 },
  gamegear: { name: "Game Gear", short: "GG", maker: "Sega", kind: "handheld", year: 1990 },
  xbox: { name: "Xbox", maker: "Microsoft", kind: "console", year: 2001 },
  xbox360: { name: "Xbox 360", short: "X360", maker: "Microsoft", kind: "console", year: 2005 },
  atari2600: { name: "Atari 2600", short: "2600", maker: "Atari", kind: "console", year: 1977 },
  atari5200: { name: "Atari 5200", short: "5200", maker: "Atari", kind: "console", year: 1982 },
  atari7800: { name: "Atari 7800", short: "7800", maker: "Atari", kind: "console", year: 1986 },
  atarijaguar: { name: "Atari Jaguar", short: "Jaguar", maker: "Atari", kind: "console", year: 1993 },
  atarilynx: { name: "Atari Lynx", short: "Lynx", maker: "Atari", kind: "handheld", year: 1989 },
  pcengine: { name: "PC Engine", short: "PCE", maker: "NEC", kind: "console", year: 1987 },
  neogeo: { name: "Neo Geo", maker: "SNK", kind: "arcade", year: 1990 },
  ngp: { name: "Neo Geo Pocket", short: "NGP", maker: "SNK", kind: "handheld", year: 1998 },
  ngpc: { name: "Neo Geo Pocket Color", short: "NGPC", maker: "SNK", kind: "handheld", year: 1999 },
  wonderswan: { name: "WonderSwan", short: "WS", maker: "Bandai", kind: "handheld", year: 1999 },
  wonderswancolor: { name: "WonderSwan Color", short: "WSC", maker: "Bandai", kind: "handheld", year: 2000 },
  "3do": { name: "3DO", maker: "Panasonic", kind: "console", year: 1993 },
  colecovision: { name: "ColecoVision", short: "CV", maker: "Coleco", kind: "console", year: 1982 },
  intellivision: { name: "Intellivision", short: "INTV", maker: "Mattel", kind: "console", year: 1979 },
  vectrex: { name: "Vectrex", maker: "GCE", kind: "console", year: 1982 },
  odyssey2: { name: "Odyssey 2", short: "O2", maker: "Magnavox", kind: "console", year: 1978 },
  supervision: { name: "Supervision", maker: "Watara", kind: "handheld", year: 1992 },
  c64: { name: "Commodore 64", short: "C64", maker: "Commodore", kind: "computer", year: 1982 },
  msx: { name: "MSX", maker: "ASCII", kind: "computer", year: 1983 },
};

// Platforms as a collection is shelved: by maker, the makers by name; a maker's machines by kind, and oldest
// first within a kind. The platforms of no known maker come last, under no name.
export function byMaker(systems: string[]): [maker: string | undefined, systems: string[]][] {
  const kind = (system: string) => KINDS.indexOf(PLATFORMS[system].kind);
  const groups = new Map<string | undefined, string[]>();
  for (const system of systems) {
    const maker = PLATFORMS[system]?.maker;
    groups.set(maker, [...(groups.get(maker) ?? []), system]);
  }
  return [...groups]
    .sort(([a], [b]) => (a === undefined ? 1 : b === undefined ? -1 : a.localeCompare(b)))
    .map(([maker, list]) => [
      maker,
      maker === undefined
        ? list.sort((a, b) => a.localeCompare(b))
        : list.sort((a, b) => kind(a) - kind(b) || PLATFORMS[a].year - PLATFORMS[b].year || a.localeCompare(b)),
    ]);
}

// The same in one list: the one order for every place platforms are lined up.
export const inPlatformOrder = (systems: string[]): string[] => byMaker(systems).flatMap(([, list]) => list);

// The cores to install, by platform. Each is there once, under the first platform it runs, its main one: a row for each
// of its platforms would make a long list longer.
export function coresToInstall(cores: readonly CoreStatus[]): [system: string, cores: CoreStatus[]][] {
  const groups = new Map<string, CoreStatus[]>();
  for (const core of cores) {
    const [main] = core.systems ?? []; // one without is installed: the CLI gives every core it offers its platforms
    if (core.installed || !main) continue;
    groups.set(main, [...(groups.get(main) ?? []), core]);
  }
  return inPlatformOrder([...groups.keys()]).map((system) => [system, groups.get(system)!]);
}

// A platform's name, or its id for one the table lacks.
export const platformName = (system: string): string => PLATFORMS[system]?.name ?? system;

// Its name where room is short (a tab): the usual abbreviation, when it has one.
export const platformShortName = (system: string): string => PLATFORMS[system]?.short ?? platformName(system);
