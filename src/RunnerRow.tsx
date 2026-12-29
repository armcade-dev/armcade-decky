import { FaChevronRight } from "react-icons/fa";
import * as cli from "./cli";
import type { Emulator } from "./cli";
import { LinkRow } from "./common";
import { coreName, programs } from "./emulators";
import { t, tn } from "./i18n";
import { runnerRoute } from "./navigation";
import { optionalNotAdded } from "./systemFiles";

interface Props {
  build?: string; // what runs the games, as the CLI gives it
  core?: string; // its core, for a frontend
  emulators: Emulator[];
  optionalFiles?: number; // countOptionalFiles's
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

// How many optional files its page offers to add. None for a build not installed, whose page has no files yet, nor when
// they cannot be read: that is no problem of the page with the link.
export async function countOptionalFiles(
  build: string | undefined,
  core: string | undefined,
  emulators: Emulator[],
): Promise<number> {
  if (!build || !emulators.find((e) => e.id === build)?.installed) return 0;
  const files = await cli.emulatorsFilesList(build, core);
  return files.ok ? optionalNotAdded(files.data.files) : 0;
}
