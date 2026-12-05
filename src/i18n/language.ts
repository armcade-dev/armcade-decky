export const languageCodes = ["en", "es", "fr", "de", "pt", "ru", "zh", "ja"] as const;
export type Language = (typeof languageCodes)[number];

// Steam's UI language names, as `LocalizationManager` gives them; Brazilian Portuguese also serves Portugal's.
const steamNames: Record<string, Language> = {
  english: "en",
  spanish: "es",
  latam: "es",
  french: "fr",
  german: "de",
  brazilian: "pt",
  portuguese: "pt",
  russian: "ru",
  schinese: "zh",
  japanese: "ja",
};

// The language to show for Steam's UI language, or a BCP 47 tag ("es-ES") when Steam gives none; English otherwise.
// Traditional Chinese readers get English rather than the simplified script.
export function pickLanguage(steam: string): Language {
  const name = steam.toLowerCase();
  if (name in steamNames) return steamNames[name];
  if (/^zh-(tw|hk|mo|hant)/.test(name)) return "en";
  const code = name.split(/[-_]/)[0];
  return (languageCodes as readonly string[]).includes(code) ? (code as Language) : "en";
}
