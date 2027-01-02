import { fetchNoCors } from "@decky/api";
import { useEffect } from "react";
import * as cli from "./cli";
import { createOffer, FRESH } from "./offer";
import { PluginUpdate, pickUpdate, RELEASES } from "./pluginUpdate";
import { createStore } from "./store";
import { useStore } from "./useStore";

export interface Update {
  emulator: string;
  name: string;
  latest: string;
  adapter: string; // its page, to update it from
}

// Asked once a day: checking hits every emulator's releases online.
let checked: Promise<Update[]> | undefined;
let checkedAt = 0;
let failed = false;

// Whether the last check could not ask (offline): no updates then means nothing.
export const updatesFailed = () => failed;

export function emulatorUpdates(): Promise<Update[]> {
  if (!checked || Date.now() - checkedAt >= FRESH) {
    checkedAt = Date.now();
    checked = check();
  }
  return checked;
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

// The plugin's own update, asked once a day like the emulators'.
const pluginOffered = createStore<PluginUpdate | undefined>(undefined);
const plugin = createOffer(pluginOffered, async () => {
  const response = await fetchNoCors(RELEASES, { headers: { Accept: "application/vnd.github+json" } });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  return pickUpdate(await response.json(), await cli.pluginVersion());
});

// As Decky replaces the plugin: until the user leaves it, Decky goes on showing the replaced one's panel, and mounts
// it again each time the quick access menu opens. That one has nothing left to offer.
export const withdrawPluginUpdate = plugin.withdraw;

export function usePluginUpdate(): PluginUpdate | undefined {
  useEffect(() => {
    if (canInstallPlugin()) void plugin.look();
  }, []);
  return useStore(pluginOffered);
}

// Decky's own install route, the one its store uses (not part of @decky/api): Decky asks the user, downloads the zip,
// checks its sha256, replaces the plugin and reloads it. Absent from a Decky that lacks it: no update is offered.
// It returns once Decky shows its prompt: cancelled there, the update stays on offer.
const decky = () => (window as any).DeckyBackend as { call?: (route: string, ...args: unknown[]) => Promise<unknown> };

const canInstallPlugin = () => typeof decky()?.call === "function";

export async function installPluginUpdate(update: PluginUpdate) {
  // "Armcade" is plugin.json's name, which Decky finds the installed plugin by; 2 is Decky's InstallType.UPDATE.
  await decky().call!("utilities/install_plugin", update.url, "Armcade", update.version, update.sha256, 2);
}
