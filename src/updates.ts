import * as cli from "./cli";

export interface Update {
  emulator: string;
  name: string;
  latest: string;
  system?: string; // the page to update it from
}

// Asked once per Decky session: checking hits every emulator's releases online.
let checked: Promise<Update[]> | undefined;

export function emulatorUpdates(): Promise<Update[]> {
  return (checked ??= check());
}

async function check(): Promise<Update[]> {
  const [updates, list] = [await cli.emulatorsUpdateCheck(), await cli.emulatorsList()];
  if (!updates.ok) {
    checked = undefined; // offline or failed: ask again next time
    return [];
  }
  const known = list.ok ? list.data.emulators : [];
  return updates.data.emulators
    .filter((u) => u.latest && u.latest !== u.current)
    .map((u) => {
      const e = known.find((k) => k.id === u.emulator);
      return { emulator: u.emulator, name: e?.name ?? u.emulator, latest: u.latest, system: e?.systems[0] };
    });
}

// After an update the list is stale.
export function forgetUpdates() {
  checked = undefined;
}
