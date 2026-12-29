import { Field, Navigation } from "@decky/ui";
import type { SystemChoice } from "./cli";
import { tappable } from "./common";
import { nameOf, t } from "./i18n";
import { PlatformIcon } from "./icons";
import { platformRoute } from "./navigation";

// A platform an emulator, or one of a frontend's cores, runs: what runs its games now, and the way to its page.
export function PlatformRow(props: { system: string; systems: SystemChoice[]; names: Record<string, string> }) {
  const { system, systems, names } = props;
  const runs = systems.find((s) => s.system === system)?.emulator;
  return (
    <Field
      focusable
      icon={<PlatformIcon system={system} />}
      label={nameOf("system", system)}
      description={runs ? t("platform.runs_with", { emulator: names[runs] ?? runs }) : t("system.no_emulator")}
      {...tappable}
      onActivate={() => Navigation.Navigate(platformRoute(system))}
    />
  );
}
