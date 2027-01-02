import { fetchNoCors } from "@decky/api";
import { useEffect } from "react";
import * as cli from "./cli";
import { useImportActivity } from "./Import";
import { createDaily, createOffer } from "./offer";
import { PluginUpdate, pickUpdate, RELEASES } from "./pluginUpdate";
import { useNamedPreparation, usePageActions } from "./running";
import { createStore } from "./store";
import { useStore } from "./useStore";

export interface Update {
  emulator: string;
  name: string;
  current: string; // the version it had when the update was found
  latest: string;
  adapter: string; // its page, to update it from
}

// Checking hits every emulator's releases online.
const emulators = createDaily(check);
let failed = false;

// Whether the last check could not ask (offline): no updates then means nothing.
export const updatesFailed = () => failed;

export async function emulatorUpdates(): Promise<Update[]> {
  try {
    const updates = await emulators.get();
    failed = false;
    return updates;
  } catch (e) {
    console.warn("Armcade: looking for emulator updates", e);
    failed = true;
    return [];
  }
}

async function check(): Promise<Update[]> {
  const [updates, list] = [await cli.emulatorsUpdateCheck(), await cli.emulatorsList()];
  if (!updates.ok) throw new Error(updates.error.message);
  const known = list.ok ? list.data.emulators : [];
  return updates.data.emulators
    .filter((u) => u.latest && u.latest !== u.current)
    .map(({ emulator, current, latest }) => {
      const e = known.find((k) => k.id === emulator);
      return { emulator, name: e?.name ?? emulator, current, latest, adapter: e?.adapter ?? emulator };
    });
}

// What the list says is stale.
export const forgetUpdates = emulators.forget;

// Updates a build. The list is forgotten once it is over: one asked for meanwhile still offers this update.
export async function updateEmulator(job: string, build: string) {
  try {
    return await cli.emulatorsUpdate(job, build);
  } finally {
    forgetUpdates();
  }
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

// Whether something is under way that the update would cut short: as it is replaced, the plugin stops all its jobs.
export function usePluginHeld(): boolean {
  const { jobs } = usePageActions();
  const preparation = useNamedPreparation();
  const importing = useImportActivity();
  return !!preparation || !!importing || Object.values(jobs).some(Boolean);
}

// Decky's own install route, the one its store uses (not part of @decky/api): Decky asks the user, downloads the zip,
// checks its sha256, replaces the plugin and reloads it. Absent from a Decky that lacks it: no update is offered.
// It returns once Decky shows its prompt: cancelled there, the update stays on offer.
const decky = () => (window as any).DeckyBackend as { call?: (route: string, ...args: unknown[]) => Promise<unknown> };

const canInstallPlugin = () => typeof decky()?.call === "function";

export async function installPluginUpdate(update: PluginUpdate) {
  // "Armcade" is plugin.json's name, which Decky finds the installed plugin by; 2 is Decky's InstallType.UPDATE.
  try {
    await decky().call!("utilities/install_plugin", update.url, "Armcade", update.version, update.sha256, 2);
  } catch (e) {
    console.error("Armcade: asking Decky for the update", e);
  }
}
