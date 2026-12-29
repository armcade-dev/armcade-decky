import type { Envelope, SettingLevel, SettingSpec } from "./cli";

// Whether spec's value is set at level itself, not followed from a wider one. The emulator's own carries no `from`.
export const isOwn = (spec: SettingSpec, level: SettingLevel) =>
  (spec.value !== "" || !!spec.stored) && (spec.from ?? "emulator") === level;

// The level whose value applies when level has none of its own: where it comes from now, else the next wider one the
// setting has; undefined when level is its widest, and the emulator's default applies.
export function follows(spec: SettingSpec, level: SettingLevel): SettingLevel | undefined {
  if (spec.from && spec.from !== level) return spec.from;
  return spec.scopes[spec.scopes.indexOf(level) - 1]; // the CLI gives them from the widest
}

// `controller` is set by the CLI on install; showing it comes in a later phase (ux.md, "Out for now").
const LATER = new Set(["controller"]);

// The kinds with a control here: a setting of another one, from a newer CLI, is not shown.
const KINDS = new Set<string>(["enum", "dir", "preset"]);

// The settings drawn at level, on its owner's page: those that can be set there.
export const settingsAt = (specs: readonly SettingSpec[], level: SettingLevel): SettingSpec[] =>
  specs.filter((s) => !LATER.has(s.key) && KINDS.has(s.kind) && s.scopes.includes(level));

// Whether a platform's page has a section for an emulator, from its settings there (`config specs --system`). Ones that
// cannot be read are told only for the emulator that runs the platform: any other's own page says so.
export const hasPlatformSection = (read: Envelope<{ settings: SettingSpec[] }>, runsPlatform: boolean): boolean =>
  read.ok ? settingsAt(read.data.settings, "system").length > 0 : runsPlatform;
