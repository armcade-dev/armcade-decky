import {
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  DropdownItem,
  Field,
  Focusable,
} from "@decky/ui";
import { useEffect, useState } from "react";
import * as cli from "./cli";
import { Loading } from "./common";
import type { CliError, Emulator, SettingSpec } from "./cli";
import { pickPath } from "./Picker";
import { errorText, nameOf, optionLabel, settingHelp, settingLabel, t } from "./i18n";

// `controller` is set by the CLI on install; showing it comes in a later phase (ux.md, "Out for now").
const LATER = new Set(["controller"]);

interface Props {
  emulator: Emulator;
  system?: string; // a game's system; absent on the emulator's page, which shows every system's
  emulators: Emulator[];
  game?: string; // a game's path: its own values over the emulator's
  core?: { id: string; name: string }; // a frontend's core: its own settings, not the frontend's
}

// An emulator's settings as its page shows them (the shared ones, and each one a system holds on its own, named
// after that system), or as a game's page does (those a game of that system can have, each saying whose value it is).
export function EmulatorSettings({ emulator, system, emulators, game, core }: Props) {
  const [specs, setSpecs] = useState<SettingSpec[] | CliError | undefined>();
  const [error, setError] = useState<CliError | undefined>();
  const names = Object.fromEntries(emulators.map((e) => [e.id, e.name]));

  const refresh = async () => {
    const result = await cli.configSpecs(emulator.id, game ?? null, core?.id ?? null);
    setSpecs(result.ok ? result.data.settings : result.error);
  };
  useEffect(() => {
    refresh();
  }, [emulator.id, game, core?.id]);

  if (specs === undefined) return <Loading />;
  if ("code" in specs) return <Field focusable description={errorText(specs, names)} />;

  const shown = specs.filter(
    (s) =>
      !LATER.has(s.key) &&
      (!system || !s.systems || s.systems.includes(system)) &&
      (!game || s.scopes.includes("game")),
  );
  if (shown.length === 0) return null;

  const change = async (spec: SettingSpec, value: string | null) => {
    setError(undefined);
    const on = spec.systems && !game ? (system ?? spec.systems[0]) : null;
    const result =
      value === null
        ? await cli.configUnset(emulator.id, spec.key, on, game ?? null, core?.id ?? null)
        : await cli.configSet(emulator.id, spec.key, value, on, game ?? null, core?.id ?? null);
    if (!result.ok) setError(result.error);
    await refresh();
  };

  // Where a change reaches: every system of the emulator (unless one holds the setting on its own) and the builds
  // sharing its config.
  const reach = game || core || emulator.systems.length < 2 ? [] : emulator.systems.map((s) => nameOf("system", s));
  const sharing = game
    ? []
    : emulators.filter((e) => e.installed && e.adapter === emulator.adapter && e.id !== emulator.id).map((e) => e.name);

  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>
        {t(game ? "settings.game_title" : "settings.title", { emulator: core?.name ?? emulator.name })}
      </DialogControlsSectionHeader>
      {sharing.length > 0 && <Field focusable description={t("settings.shared", { emulators: sharing })} />}
      {error && <Field focusable description={errorText(error, names)} />}
      {shown.map((spec) => {
        const description = [settingHelp(spec.key, spec.help)];
        if (!spec.systems && reach.length > 0) description.push(t("settings.also", { systems: reach }));
        const own = spec.systems && !game ? ` (${spec.systems.map((s) => nameOf("system", s)).join(", ")})` : "";
        if (game) description.unshift(t(spec.from === "game" ? "settings.from_game" : "settings.from_emulator"));
        const lines = description.map((text) => <div key={text}>{text}</div>);
        const key = `${spec.key}:${spec.systems?.join() ?? ""}`;
        return spec.kind === "enum" ? (
          <DropdownItem
            key={key}
            label={settingLabel(spec.key) + own}
            menuLabel={settingLabel(spec.key) + own}
            description={lines}
            rgOptions={[
              { data: null, label: unsetLabel(spec, !!game) },
              ...(spec.options ?? []).map((o) => ({ data: o, label: optionLabel(spec.key, o) })),
              ...(isOwn(spec, !!game) && spec.stored
                ? [{ data: STORED, label: t("settings.stored", { value: spec.stored }) }]
                : []),
            ]}
            selectedOption={!isOwn(spec, !!game) ? null : spec.stored ? STORED : spec.value || null}
            onChange={(o) => o.data !== STORED && change(spec, o.data)}
          />
        ) : (
          <Field
            key={key}
            label={settingLabel(spec.key) + own}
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

// The option of a value set in the emulator's own menu that armcade has none for: shown chosen, it sets nothing.
const STORED = "\u0000stored";

// Whether spec's value is the page's own: the emulator's, or on a game the game's.
const isOwn = (spec: SettingSpec, game: boolean) =>
  (spec.value !== "" || !!spec.stored) && (!game || spec.from === "game");

// The first option of a setting's list, which unsets it: on a game, back to the emulator's value; on the emulator,
// back to its default.
function unsetLabel(spec: SettingSpec, game: boolean): string {
  if (game) {
    if (spec.from !== "game" && spec.stored) {
      return t("settings.emulator_value", { value: t("settings.stored", { value: spec.stored }) });
    }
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
    path = await pickPath("folder");
  } catch {
    return; // closed without a folder
  }
  await change(spec, path);
}
