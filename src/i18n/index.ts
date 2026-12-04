import type { CliError, ErrorCode, Params } from "../cli";
import * as en from "./en";
import * as es from "./es";
import type { UiKey } from "./en";

const languages = { en, es };
type Language = keyof typeof languages;

// Steam's UI language ("spanish", "latam", "english"…), as Decky's own translations read it.
function steamLanguage(): string {
  const manager = (window as any).LocalizationManager;
  return manager?.m_rgLocalesToUse?.[0] ?? navigator.language ?? "english";
}

export function pickLanguage(steam: string): Language {
  return /^(spanish|latam|es)/i.test(steam) ? "es" : "en";
}

let current: Language | undefined;
export function language(): Language {
  return (current ??= pickLanguage(steamLanguage()));
}
function lang() {
  return languages[language()];
}

function format(template: string, params: Params = {}): string {
  return template.replace(/\{(\w+)\}/g, (all, key: string) => {
    const value = params[key];
    if (value === undefined || value === null) return all;
    return Array.isArray(value) ? value.join(", ") : String(value);
  });
}

export function t(key: UiKey, params?: Params): string {
  return format(lang().ui[key], params);
}

// The keys that come as a pair, `key.one` and `key.other`: a text with a count in it.
type CountKey = UiKey extends infer K ? (K extends `${infer Base}.other` ? Base : never) : never;

// A text that counts something, in the singular for one: "1 game", "4 games".
export function tn(key: CountKey, count: number, params?: Params): string {
  return t(`${key}.${count === 1 ? "one" : "other"}` as UiKey, { ...params, count });
}

// A display name for an id the CLI gives (`system`, `file`), or the id itself.
export function nameOf(kind: "system" | "file", id: string): string {
  const key = `${kind}.${id}`;
  return lang().names[key] ?? en.names[key] ?? id;
}

// A system's name where room is short (a tab): its usual abbreviation, the same in every language.
export function shortName(system: string): string {
  return en.names[`short.${system}`] ?? nameOf("system", system);
}

// What to give a system file, in the user's language; the CLI's English help otherwise.
export function fileHelp(key: string, help: string): string {
  return lang().names[`help.${key}`] ?? help;
}

function named(key: string): string | undefined {
  return lang().names[key] ?? en.names[key];
}

export function settingLabel(key: string): string {
  return named(`setting.${key}`) ?? key;
}

export function settingHelp(key: string, help: string): string {
  return lang().names[`settinghelp.${key}`] ?? help;
}

// A setting's value as the user reads it: languages by name, scales as multiples, the rest translated by key and
// value (on/off for every key), else as the CLI gives it.
export function optionLabel(key: string, value: string): string {
  if (key === "language") {
    try {
      const name = new Intl.DisplayNames([language()], { type: "language" }).of(value);
      if (name) return name.charAt(0).toLocaleUpperCase() + name.slice(1);
    } catch {
      // Not a language tag Intl knows: shown as is.
    }
  }
  if (key === "render_scale") return `${value}×`;
  return named(`option.${key}.${value}`) ?? named(`option.${value}`) ?? value;
}

// Turns an error's params into display text: emulator ids into their names, systems and file keys into labels.
function displayParams(params: Params, emulators: Record<string, string>): Params {
  const out: Params = { ...params };
  if (typeof params.emulator === "string") out.emulator = emulators[params.emulator] ?? params.emulator;
  if (typeof params.system === "string") out.system = nameOf("system", params.system);
  if (typeof params.key === "string") out.key = nameOf("file", params.key);
  if (Array.isArray(params.keys)) out.keys = params.keys.map((k) => nameOf("file", String(k)));
  return out;
}

// An error or problem in the user's language; the CLI's English message when the code is unknown.
export function errorText(err: CliError, emulators: Record<string, string> = {}): string {
  const template = lang().errors[err.code as ErrorCode];
  return template ? format(template, displayParams(err.params ?? {}, emulators)) : err.message;
}
