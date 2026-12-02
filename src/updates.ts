import * as cli from "./cli";

export interface Update {
  emulator: string;
  name: string;
  latest: string;
  adapter: string; // its page, to update it from
}

// Asked once per Decky session: checking hits every emulator's releases online.
let checked: Promise<Update[]> | undefined;
let failed = false;

// Whether the last check could not ask (offline): no updates then means nothing.
export const updatesFailed = () => failed;

export function emulatorUpdates(): Promise<Update[]> {
  return (checked ??= check());
}

async function check(): Promise<Update[]> {
  const [updates, list] = [await cli.emulatorsUpdateCheck(), await cli.emulatorsList()];
  failed = !updates.ok;
  if (!updates.ok) {
    checked = undefined; // offline or failed: ask again next time
    return [];
  }
  const known = list.ok ? list.data.emulators : [];
  return updates.data.emulators
    .filter((u) => u.latest && u.latest !== u.current)
    .map((u) => {
      const e = known.find((k) => k.id === u.emulator);
      return { emulator: u.emulator, name: e?.name ?? u.emulator, latest: u.latest, adapter: e?.adapter ?? u.emulator };
    });
}

// After an update the list is stale.
export function forgetUpdates() {
  checked = undefined;
}
