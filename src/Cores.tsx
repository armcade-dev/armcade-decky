import { DialogButton, DropdownItem, Field } from "@decky/ui";
import type { CoreStatus, Emulator } from "./cli";
import { ToneIcon } from "./icons";
import { errorText, t } from "./i18n";

interface Props {
  emulator: Emulator; // the frontend's build that runs the games: its cores come from `emulators list`
  system: string;
  core: string; // the core they run with
  selected: string | null; // the option shown chosen; null: inherit's
  inherit?: string; // a first option, for the core chosen elsewhere (a game's: its platform's)
  busy: boolean;
  onChange: (core: string | null) => void;
  install?: (core: CoreStatus) => void; // offered when the core is not installed
  names: Record<string, string>;
}

// The core a frontend (RetroArch) runs a platform's or a game's games with, as emulators are chosen: the ones the
// CLI lists for the platform, in its order (best first), then the other ones installed.
export function CoreChoice({ emulator, system, core, selected, inherit, busy, onChange, install, names }: Props) {
  const cores = (emulator.cores ?? []).filter((c) => !c.systems || c.systems.includes(system));
  const label = (c: CoreStatus) => (c.installed ? c.name : `${c.name} · ${t("system.not_installed")}`);
  const current = cores.find((c) => c.id === core);
  return (
    <>
      <DropdownItem
        label={t("core.title")}
        menuLabel={t("core.title")}
        description={t("core.help")}
        disabled={busy}
        rgOptions={[
          ...(inherit ? [{ data: null, label: inherit }] : []),
          ...cores.map((c) => ({ data: c.id, label: label(c) })),
        ]}
        selectedOption={selected}
        onChange={(o) => onChange(o.data)}
      />
      {install && current && !current.installed && (
        <Field
          icon={<ToneIcon tone="warn" />}
          label={errorText(
            { code: "core_missing", params: { emulator: emulator.id, core: current.name }, message: "" },
            names,
          )}
        >
          <DialogButton disabled={busy} onClick={() => install(current)}>
            {t("system.install")}
          </DialogButton>
        </Field>
      )}
    </>
  );
}
