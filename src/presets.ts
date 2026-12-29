import type { PresetOption } from "./cli";

// No preset: a value of every setting of kind `preset`, which `config options` does not list.
export const OFF = "off";

// A preset's name, and the folders it is in: its value is its path under the emulator's preset folder.
export const presetName = (value: string): string => value.slice(value.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "");
export const presetFolder = (value: string): string => value.slice(0, Math.max(value.lastIndexOf("/"), 0));

export interface PresetGroup {
  name: string; // the first folder of its presets' values; empty for the ones in none
  presets: PresetOption[];
}

// An emulator's presets as the picker shows them: the recommended ones, then the rest by first folder, all in the
// CLI's order; the ones in no folder come last.
export function presetGroups(options: PresetOption[]): { recommended: PresetOption[]; groups: PresetGroup[] } {
  const byFolder = new Map<string, PresetOption[]>();
  for (const option of options) {
    if (option.recommended) continue;
    const folder = presetFolder(option.value).split("/")[0];
    const group = byFolder.get(folder);
    if (group) group.push(option);
    else byFolder.set(folder, [option]);
  }
  const groups = [...byFolder].map(([name, presets]) => ({ name, presets }));
  return {
    recommended: options.filter((o) => o.recommended),
    groups: [...groups.filter((g) => g.name !== ""), ...groups.filter((g) => g.name === "")],
  };
}

// The presets whose path has the query in it, whatever the case. An empty query leaves every one.
export function matchingPresets(presets: PresetOption[], query: string): PresetOption[] {
  const q = query.trim().toLocaleLowerCase();
  return q ? presets.filter((p) => p.value.toLocaleLowerCase().includes(q)) : presets;
}
