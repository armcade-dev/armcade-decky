import { fetchNoCors } from "@decky/api";
import * as cli from "./cli";
import { PluginUpdate, pickUpdate, RELEASES } from "./pluginUpdate";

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

// What the list says is stale.
export function forgetUpdates() {
  checked = undefined;
}

// Updates a build. The list is forgotten once it is done: one asked for meanwhile still offers this update.
export async function updateEmulator(job: string, build: string) {
  const result = await cli.emulatorsUpdate(job, build);
  forgetUpdates();
  return result;
}

// The plugin's own update, asked once per Decky session like the emulators'.
let pluginChecked: Promise<PluginUpdate | undefined> | undefined;

export function pluginUpdate(): Promise<PluginUpdate | undefined> {
  return (pluginChecked ??= checkPlugin());
}

async function checkPlugin(): Promise<PluginUpdate | undefined> {
  try {
    const response = await fetchNoCors(RELEASES, { headers: { Accept: "application/vnd.github+json" } });
    if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
    return pickUpdate(await response.json(), await cli.pluginVersion());
  } catch {
    pluginChecked = undefined; // offline: ask again next time
    return undefined;
  }
}

// Decky's own install route, the one its store uses (not part of @decky/api): Decky asks the user, downloads the zip,
// checks its sha256, replaces the plugin and reloads it. Absent from a Decky that lacks it: no update is offered.
// It returns once Decky shows its prompt. A page open meanwhile stays mounted from the replaced plugin, so callers
// hide their offer then: reopened, the new plugin finds none, or after a cancel the old one offers it again.
const decky = () => (window as any).DeckyBackend as { call?: (route: string, ...args: unknown[]) => Promise<unknown> };

export const canInstallPlugin = () => typeof decky()?.call === "function";

export async function installPluginUpdate(update: PluginUpdate) {
  // "Armcade" is plugin.json's name, which Decky finds the installed plugin by; 2 is Decky's InstallType.UPDATE.
  await decky().call!("utilities/install_plugin", update.url, "Armcade", update.version, update.sha256, 2);
}
