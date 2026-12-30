import { FaChevronRight } from "react-icons/fa";
import * as cli from "./cli";
import type { Emulator, SystemFile } from "./cli";
import { LinkRow } from "./common";
import { coreName, programs } from "./emulators";
import { t, tn } from "./i18n";
import { runnerRoute } from "./navigation";
import { optionalNotAdded } from "./systemFiles";

interface Props {
  build?: string; // what runs the games, as the CLI gives it
  core?: string; // its core, for a frontend
  emulators: Emulator[];
  optionalFiles?: number; // how many it could be given and lacks
}

// The way to the page of what runs a platform or a game, where its settings and system files are.
export function RunnerRow({ build, core, emulators, optionalFiles = 0 }: Props) {
  const route = runnerRoute(build, core, emulators);
  if (!route) return null;
  const program = programs(emulators).find((p) => p.builds.some((b) => b.id === build))!;
  return (
    <LinkRow
      to={route}
      label={t("platform.settings", { emulator: core ? coreName(emulators, core) : program.name })}
      description={optionalFiles > 0 ? tn("system.optional_not_added", optionalFiles) : t("platform.settings_help")}
    >
      <FaChevronRight />
    </LinkRow>
  );
}

// The system files of what runs a system's games, for that system. undefined for a build not installed,
// whose page has no files yet, and when they cannot be read: that is no problem of the page with the link.
export async function runnerFiles(
  system: string,
  build: string | undefined,
  core: string | undefined,
  emulators: Emulator[],
): Promise<SystemFile[] | undefined> {
  if (!build || !emulators.find((e) => e.id === build)?.installed) return undefined;
  const files = await cli.emulatorsFilesList(build, core, system);
  return files.ok ? files.data.files : undefined;
}

// How many optional files it could be given for that system.
export async function countOptionalFiles(
  system: string,
  build: string | undefined,
  core: string | undefined,
  emulators: Emulator[],
): Promise<number> {
  return optionalNotAdded((await runnerFiles(system, build, core, emulators)) ?? []);
}
