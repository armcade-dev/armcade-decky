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

// The first of a code's texts that fits the values: a code that comes with different params (a format one emulator
// does not read, or none on the device) has a text for each, the one asking for most first. None fits: undefined.
export function fitting(templates: string | string[], values: Values = {}): string | undefined {
  return [templates].flat().find((template) => fits(template, values));
}
