// What stops games, in one line. Pure, so it is tested without Steam or the CLI.
import type { Doctor } from "./cli";

// How many problems there are and where: on one platform, on the device, on several platforms; on nothing that
// can be named in a word when they are spread over both.
export interface Summary {
  count: number;
  system?: string;
  device?: boolean;
  platforms?: number;
}

// The problems of the device and of the platforms that have games: an emulator missing for a platform with no
// games stops nobody.
export function summary(doctor: Doctor, withGames: string[]): Summary {
  const stopped = doctor.systems.filter((s) => withGames.includes(s.system) && s.problems.length > 0);
  const count = stopped.reduce((n, s) => n + s.problems.length, doctor.device.length);
  if (count === 0) return { count };
  if (stopped.length === 0) return { count, device: true };
  if (doctor.device.length > 0) return { count };
  return stopped.length === 1 ? { count, system: stopped[0].system } : { count, platforms: stopped.length };
}

// The platforms among `systems` that still have problems, each with them: what games just added still need.
export function blockedPlatforms<T>(doctor: Doctor, systems: Set<string>, text: (p: Doctor["device"][number]) => T) {
  return doctor.systems
    .filter((s) => systems.has(s.system) && s.problems.length > 0)
    .map((s) => ({ system: s.system, problems: s.problems.map(text) }));
}
