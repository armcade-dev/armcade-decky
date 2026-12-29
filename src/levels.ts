import type { SettingLevel, SettingSpec } from "./cli";

// Whether spec's value is set at level itself, not followed from a wider one. The emulator's own carries no `from`.
export const isOwn = (spec: SettingSpec, level: SettingLevel) =>
  (spec.value !== "" || !!spec.stored) && (spec.from ?? "emulator") === level;

// The level whose value applies when level has none of its own: where it comes from now, else the next wider one the
// setting has; undefined when level is its widest, and the emulator's default applies.
export function follows(spec: SettingSpec, level: SettingLevel): SettingLevel | undefined {
  if (spec.from && spec.from !== level) return spec.from;
  return spec.scopes[spec.scopes.indexOf(level) - 1]; // the CLI gives them from the widest
}
