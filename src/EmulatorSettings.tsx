import { openFilePicker } from "@decky/api";
import {
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  DropdownItem,
  Field,
  Focusable,
  SteamSpinner,
} from "@decky/ui";
import { useEffect, useState } from "react";
import * as cli from "./cli";
import type { CliError, Emulator, SettingSpec } from "./cli";
import { errorText, nameOf, optionLabel, settingHelp, settingLabel, t } from "./i18n";

// `controller` is set by the CLI on install; showing it comes in a later phase (ux.md, "Out for now").
const LATER = new Set(["controller"]);

interface Props {
  emulator: Emulator;
  system: string;
  emulators: Emulator[];
  game?: string; // a game's path: its own values over the emulator's
}

// An emulator's settings as one system's page shows them (its shared ones and the ones this system holds on its
// own), or as a game's page does (those a game can have, each saying whose value it is).
export function EmulatorSettings({ emulator, system, emulators, game }: Props) {
  const [specs, setSpecs] = useState<SettingSpec[] | CliError | undefined>();
  const [error, setError] = useState<CliError | undefined>();
  const names = Object.fromEntries(emulators.map((e) => [e.id, e.name]));

  const refresh = async () => {
    const result = await cli.configSpecs(emulator.id, game ?? null);
    setSpecs(result.ok ? result.data.settings : result.error);
  };
  useEffect(() => {
    refresh();
  }, [emulator.id, game]);

  if (specs === undefined) return <SteamSpinner />;
  if ("code" in specs) return <Field focusable description={errorText(specs, names)} />;

  const shown = specs.filter(
    (s) => !LATER.has(s.key) && (!s.systems || s.systems.includes(system)) && (!game || s.scopes.includes("game")),
  );
  if (shown.length === 0) return null;

  const change = async (spec: SettingSpec, value: string | null) => {
    setError(undefined);
    const on = spec.systems && !game ? system : null;
    const result =
      value === null
        ? await cli.configUnset(emulator.id, spec.key, on, game ?? null)
        : await cli.configSet(emulator.id, spec.key, value, on, game ?? null);
    if (!result.ok) setError(result.error);
    await refresh();
  };

  // Where a change reaches beyond this page: the emulator's other systems, the builds sharing its config.
  const otherSystems = game ? [] : emulator.systems.filter((s) => s !== system).map((s) => nameOf("system", s));
  const sharing = game
    ? []
    : emulators.filter((e) => e.installed && e.adapter === emulator.adapter && e.id !== emulator.id).map((e) => e.name);

  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>
        {t(game ? "settings.game_title" : "settings.title", { emulator: emulator.name })}
      </DialogControlsSectionHeader>
      {sharing.length > 0 && <Field focusable description={t("settings.shared", { emulators: sharing })} />}
      {error && <Field focusable description={errorText(error, names)} />}
      {shown.map((spec) => {
        const description = [settingHelp(spec.key, spec.help)];
        if (!spec.systems && otherSystems.length > 0) description.push(t("settings.also", { systems: otherSystems }));
        if (game) description.unshift(t(spec.from === "game" ? "settings.from_game" : "settings.from_emulator"));
        const lines = description.map((text) => <div key={text}>{text}</div>);
        const key = `${spec.key}:${spec.systems?.join() ?? ""}`;
        return spec.kind === "enum" ? (
          <DropdownItem
            key={key}
            label={settingLabel(spec.key)}
            description={lines}
            rgOptions={[
              { data: null, label: unsetLabel(spec, !!game) },
              ...(spec.options ?? []).map((o) => ({ data: o, label: optionLabel(spec.key, o) })),
            ]}
            selectedOption={spec.value === "" || (game && spec.from !== "game") ? null : spec.value}
            onChange={(o) => change(spec, o.data)}
          />
        ) : (
          <Field
            key={key}
            label={settingLabel(spec.key)}
            description={[...lines, <div key="v">{spec.value || t("settings.none")}</div>]}
          >
            <Focusable style={{ display: "flex", gap: "8px" }}>
              <DialogButton onClick={() => pickDir(spec, change)}>{t("system.add_folder")}</DialogButton>
              {spec.value !== "" && (
                <DialogButton onClick={() => change(spec, null)}>{t("settings.clear")}</DialogButton>
              )}
            </Focusable>
          </Field>
        );
      })}
    </DialogControlsSection>
  );
}

// The first option of a setting's list, which unsets it: on a game, back to the emulator's value; on the emulator,
// back to its default.
function unsetLabel(spec: SettingSpec, game: boolean): string {
  if (game) {
    const inherited = spec.from !== "game" ? spec.value || spec.default : undefined;
    return inherited
      ? t("settings.emulator_value", { value: optionLabel(spec.key, inherited) })
      : t("settings.emulator_value_unknown");
  }
  return spec.default ? t("settings.default", { value: optionLabel(spec.key, spec.default) }) : t("settings.unset");
}

async function pickDir(spec: SettingSpec, change: (spec: SettingSpec, value: string) => Promise<void>) {
  let path: string;
  try {
    path = (await openFilePicker(1 /* FileSelectionType.FOLDER */, spec.value || "/run/media", false, true)).realpath;
  } catch {
    return; // closed without a folder
  }
  await change(spec, path);
}
