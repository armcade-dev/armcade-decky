// A text's values: what the CLI gives with an error, or the UI with a count.
type Values = Record<string, unknown>;

const placeholder = /\{(\w+)\}/g;

function has(values: Values, key: string): boolean {
  return values[key] !== undefined && values[key] !== null;
}

// A template with each `{key}` replaced by its value, a list joined with commas; one without a value stays.
export function format(template: string, values: Values = {}): string {
  return template.replace(placeholder, (all, key: string) => {
    const value = values[key];
    if (!has(values, key)) return all;
    return Array.isArray(value) ? value.join(", ") : String(value);
  });
}

// Whether values has every value the template names. The CLI gives one code with different params (an invalid
// system file has a `key` and a `path`; a download that fails its checksum, a `file`), and a text written for some
// of them does not fit the others.
export function fits(template: string, values: Values = {}): boolean {
  return [...template.matchAll(placeholder)].every((m) => has(values, m[1]));
}

// Whether what an error says is missing (`keys`) is one set alone (`one_of`: the sets, each a list of keys one of
// which is enough): then "one of these" says it all.
export function soleSet(values: Values): boolean {
  const { keys, one_of: sets } = values;
  return Array.isArray(keys) && Array.isArray(sets) && sets.length === 1 && sets[0]?.length === keys.length;
}

// The first of a code's texts that fits the values: a code that comes with different params (a format one emulator
// does not read, or none on the device) has a text for each, the one asking for most first. None fits: undefined.
export function fitting(templates: string | string[], values: Values = {}): string | undefined {
  return [templates].flat().find((template) => fits(template, values));
}
