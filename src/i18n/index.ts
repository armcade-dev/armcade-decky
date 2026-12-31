import type { CliError, ErrorCode, Params } from "../cli";
import * as en from "./en";
import * as es from "./es";
import * as fr from "./fr";
import * as de from "./de";
import * as pt from "./pt";
import * as ru from "./ru";
import * as zh from "./zh";
import * as ja from "./ja";
import type { UiKey } from "./en";
import { fitting, format, soleSet } from "./format";
import { type Language, pickLanguage } from "./language";
import { platformName } from "../platforms";

const languages: Record<Language, typeof es> = { en, es, fr, de, pt, ru, zh, ja };

// Steam's UI language ("spanish", "latam", "english"…), as Decky's own translations read it.
function steamLanguage(): string {
  const manager = (window as any).LocalizationManager;
  return manager?.m_rgLocalesToUse?.[0] ?? navigator.language ?? "english";
}

let current: Language | undefined;
export function language(): Language {
  return (current ??= pickLanguage(steamLanguage()));
}
function lang() {
  return languages[language()];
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

// A display name for an id the CLI gives (`system`, `file`), or the id itself. A system's is its machine's own, the
// same in every language.
export function nameOf(kind: "system" | "file", id: string): string {
  if (kind === "system") return platformName(id);
  const key = `${kind}.${id}`;
  return lang().names[key] ?? en.names[key] ?? id;
}

// What to give a system file, in the user's language, by program first: a key two programs share ("firmware",
// "bios") names a different file in each. The CLI's English help when there is none.
export function fileHelp(adapter: string, key: string, help: string): string {
  return named(`help.${adapter}.${key}`) ?? named(`help.${key}`) ?? help;
}

function named(key: string): string | undefined {
  return lang().names[key] ?? en.names[key];
}

export function settingLabel(key: string): string {
  return named(`setting.${key}`) ?? key;
}

export function settingHelp(key: string, help: string): string {
  return named(`settinghelp.${key}`) ?? help;
}

// A setting's value as the user reads it: languages by name, scales as multiples, the rest translated by key and
// value (on/off for every key), else as the CLI gives it.
export function optionLabel(key: string, value: string): string {
  if (key === "language" || key === "menu_language") {
    try {
      const name = new Intl.DisplayNames([language()], { type: "language" }).of(value);
      if (name) return name.charAt(0).toLocaleUpperCase() + name.slice(1);
    } catch {
      // Not a language tag Intl knows: shown as is.
    }
  }
  if (key === "render_scale") return `${value}×`;
  if (key === "fps_limit" && value !== "auto") return `${value} fps`;
  if (key === "frame_rate") return `${value} fps`;
  if (key === "anisotropic_filtering" && /^\d+$/.test(value)) return `${value}×`;
  return named(`option.${key}.${value}`) ?? named(`option.${value}`) ?? value;
}

// Turns an error's params into display text: emulator ids into their names, systems and file keys into labels.
function displayParams(params: Params, emulators: Record<string, string>): Params {
  const out: Params = { ...params };
  if (typeof params.emulator === "string") out.emulator = emulators[params.emulator] ?? params.emulator;
  if (typeof params.system === "string") out.system = nameOf("system", params.system);
  if (typeof params.key === "string") out.key = nameOf("file", params.key);
  if (Array.isArray(params.keys)) out.keys = params.keys.map((k) => nameOf("file", String(k)));
  // A text naming `one_of` says nothing of the other keys: only when one set is all that is missing.
  if (soleSet(params)) out.one_of = out.keys;
  else delete out.one_of;
  return out;
}

// An error or problem in the user's language; the CLI's English message when the code is unknown, or when none of
// its texts fits: each names a value this error does not carry.
export function errorText(err: CliError, emulators: Record<string, string> = {}): string {
  const params = displayParams(err.params ?? {}, emulators);
  const template = fitting(lang().errors[err.code as ErrorCode] ?? [], params);
  return template ? format(template, params) : err.message;
}
