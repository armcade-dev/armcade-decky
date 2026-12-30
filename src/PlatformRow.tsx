import type { Emulator, SystemChoice } from "./cli";
import { LinkRow } from "./common";
import { coreName, namesOf } from "./emulators";
import { nameOf, t } from "./i18n";
import { PlatformIcon } from "./icons";
import { platformRoute } from "./navigation";

// A platform an emulator, or one of a frontend's cores, runs: what runs its games now, and the way to its page.
export function PlatformRow(props: { system: string; systems: SystemChoice[]; emulators: Emulator[] }) {
  const { system, systems, emulators } = props;
  const { emulator, core } = systems.find((s) => s.system === system) ?? {};
  const runs = emulator && (core ? coreName(emulators, core) : (namesOf(emulators)[emulator] ?? emulator));
  return (
    <LinkRow
      to={platformRoute(system)}
      icon={<PlatformIcon system={system} />}
      label={nameOf("system", system)}
      description={runs ? t("platform.runs_with", { emulator: runs }) : t("system.no_emulator")}
    />
  );
}
