import {
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  Dropdown,
  Field,
  Focusable,
  showModal,
} from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import * as cli from "./cli";
import { Loading } from "./common";
import type { CliError, Emulator, SettingLevel, SettingSpec } from "./cli";
import { sharesWith } from "./emulators";
import { follows, isOwn, settingsAt } from "./levels";
import { pickPath } from "./Picker";
import { PresetPicker } from "./PresetPicker";
import { OFF, presetName } from "./presets";
import { errorText, nameOf, optionLabel, settingHelp, settingLabel, t } from "./i18n";

interface Props {
  emulator: Emulator;
  emulators: Emulator[];
  system?: string; // one of the emulator's systems: what it keeps for that one alone
  core?: { id: string; name: string; systems?: string[] }; // a frontend's core: its settings, or the one game runs on
  game?: string; // a game's path: its own
  note?: string; // a line under the heading: whose games they are for
  onLoaded?: () => void; // they are drawn
}

// The settings of one level: the emulator's, one of its systems', a core's or a game's. The first option of
// each says whose value applies when it is another level's.
export function EmulatorSettings({ emulator, emulators, system, core, game, note, onLoaded }: Props) {
  const [specs, setSpecs] = useState<SettingSpec[] | CliError | undefined>();
  const [error, setError] = useState<CliError | undefined>();
  const names = Object.fromEntries(emulators.map((e) => [e.id, e.name]));
  const level: SettingLevel = game ? "game" : core ? "core" : system ? "system" : "emulator";
  // A game is on its own system and core: there, those only name what it follows.
  const onSystem = game ? null : (system ?? null);
  const onCore = game ? null : (core?.id ?? null);

  const asked = useRef(0); // only the last question's answer is shown: an earlier one may come later
  const refresh = async () => {
    const turn = ++asked.current;
    const result = await cli.configSpecs(emulator.id, onSystem, game ?? null, onCore);
    if (turn !== asked.current) return;
    setSpecs(result.ok ? result.data.settings : result.error);
    onLoaded?.();
  };
  useEffect(() => {
    refresh();
  }, [emulator.id, system, game, core?.id]);

  if (specs === undefined) return <Loading />;

  // A level as the user knows it: the emulator, the platform or the core by its name.
  const nameOfLevel = (l: SettingLevel) =>
    (l === "core" && core?.name) ||
    (l === "system" && nameOf("system", system ?? emulator.systems[0])) ||
    emulator.name;
  const heading = (
    <DialogControlsSectionHeader>
      {level === "system"
        ? t("settings.platform_title", { platform: nameOfLevel(level), emulator: emulator.name })
        : t(game ? "settings.game_title" : "settings.title", {
            emulator: game ? emulator.name : nameOfLevel(level),
          })}
    </DialogControlsSectionHeader>
  );

  if ("code" in specs) {
    return (
      <DialogControlsSection>
        {heading}
        <Field focusable description={errorText(specs, names)} />
      </DialogControlsSection>
    );
  }

  const shown = settingsAt(specs, level);
  if (shown.length === 0) return null;

  const change = async (spec: SettingSpec, value: string | null) => {
    setError(undefined);
    const result =
      value === null
        ? await cli.configUnset(emulator.id, spec.key, onSystem, game ?? null, onCore)
        : await cli.configSet(emulator.id, spec.key, value, onSystem, game ?? null, onCore);
    if (!result.ok) setError(result.error);
    await refresh();
  };

  // Where a change reaches: every system of the emulator, or of the core, and the builds sharing its config.
  const systems = (core ?? emulator).systems ?? [];
  const reach = game || system || systems.length < 2 ? "" : reachText(systems);
  const sharing = game ? [] : sharesWith(emulator, emulators).map((e) => e.name);

  return (
    <DialogControlsSection>
      {heading}
      {note && <Field focusable description={note} />}
      {sharing.length > 0 && <Field focusable description={t("settings.shared", { emulators: sharing })} />}
      {error && <Field focusable description={errorText(error, names)} />}
      {shown.map((spec) => {
        const description = [settingHelp(spec.key, spec.help)];
        if (reach) description.push(reach);
        const own = isOwn(spec, level);
        const wider = follows(spec, level);
        if (own && game) description.unshift(t("settings.from_game"));
        const unset = unsetLabel(spec, own, wider && nameOfLevel(wider));
        const lines = description.map((text) => <div key={text}>{text}</div>);
        const key = spec.key;
        const label = settingLabel(spec.key);
        if (spec.kind === "preset") {
          const chosen = own ? spec.value || null : null;
          const stored = own && spec.stored ? t("settings.stored", { value: spec.stored }) : undefined;
          return (
            <Field key={key} label={label} description={lines} childrenContainerWidth="max">
              <div style={asWideAsItsText}>
                <DialogButton
                  onClick={() =>
                    showModal(
                      <PresetPicker
                        emulator={emulator.id}
                        game={game}
                        core={onCore ?? undefined}
                        spec={spec}
                        unset={unset}
                        chosen={chosen}
                        stored={stored}
                        names={names}
                        onPick={(value) => change(spec, value)}
                      />,
                    )
                  }
                >
                  {stored ?? (chosen === null ? unset : valueLabel(spec, chosen))}
                </DialogButton>
              </div>
            </Field>
          );
        }
        return spec.kind === "enum" ? (
          <Field key={key} label={label} description={lines} childrenContainerWidth="max">
            <div style={asWideAsItsText}>
              <Dropdown
                menuLabel={label}
                rgOptions={[
                  { data: null, label: unset },
                  ...(spec.options ?? []).map((o) => ({ data: o, label: optionLabel(spec.key, o) })),
                  ...(own && spec.stored
                    ? [{ data: STORED, label: t("settings.stored", { value: spec.stored }) }]
                    : []),
                ]}
                selectedOption={!own ? null : spec.stored ? STORED : spec.value || null}
                onChange={(o) => o.data !== STORED && change(spec, o.data)}
              />
            </div>
          </Field>
        ) : (
          <Field
            key={key}
            label={label}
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

// Two systems by name, more as a count: RetroArch's list would bury the setting's own help.
const reachText = (systems: string[]) =>
  systems.length > 2
    ? t("settings.also_count", { count: systems.length })
    : t("settings.also", { systems: systems.map((s) => nameOf("system", s)) });

// A row's control: at Steam's own width, half the row, "Same as RetroArch (…)" hides the value; at its widest, a
// dropdown takes all the room the text leaves.
const asWideAsItsText: CSSProperties = { width: "fit-content", maxWidth: "100%", marginLeft: "auto" };

// The option of a value set in the emulator's own menu that armcade has none for: shown chosen, it sets nothing.
const STORED = "\u0000stored";

// A value as the user reads it: a preset by its file's name, "off" and the other kinds' as options.
const valueLabel = (spec: SettingSpec, value: string) =>
  spec.kind === "preset" && value !== OFF ? presetName(value) : optionLabel(spec.key, value);

// The first option of a setting's list, which unsets it: the value of the wider level it follows then (its name), or
// the emulator's default. With a value of its own set, that wider value is not known.
function unsetLabel(spec: SettingSpec, own: boolean, wider?: string): string {
  if (wider === undefined) {
    return spec.default ? t("settings.default", { value: valueLabel(spec, spec.default) }) : t("settings.unset");
  }
  const value = own ? "" : spec.value || (!spec.stored && spec.default) || "";
  if (value) return t("settings.same_as_value", { name: wider, value: valueLabel(spec, value) });
  return !own && spec.stored
    ? t("settings.same_as_value", { name: wider, value: t("settings.stored", { value: spec.stored }) })
    : t("settings.same_as", { name: wider });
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
