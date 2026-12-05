// Steam's collections per platform, kept as the library is.
import { loadSettings, saveSettings } from "./cli";
import { changes, platformApps } from "./collections";
import type { LibraryGame } from "./filter";
import { nameOf } from "./i18n";
import { canCollect, changeCollection, collectionApps, createCollection, deleteCollection, whenKnown } from "./steam";

// One change at a time: two at once would each make a platform's collection, or save over the other's settings.
let last: Promise<unknown> = Promise.resolve();

function inTurn<T>(change: () => Promise<T>): Promise<T | undefined> {
  const done = last.then(change).catch((e) => {
    console.error("Armcade: Steam collections", e);
    return undefined;
  });
  last = done;
  return done;
}

// Makes each platform's collection hold its games: one is made for a platform that has none (again, when it was
// deleted in Steam), and deleted when its platform has no games left. With the setting off, or no games, they all
// go. A collection takes its platform's name when made; renamed in Steam, it keeps the new one.
export function syncCollections(games: LibraryGame[]): Promise<void> {
  return inTurn(async () => {
    if (!canCollect()) return;
    const settings = await loadSettings();
    const held: Record<string, number[]> = {};
    for (const [system, id] of Object.entries(settings.collections)) {
      const apps = collectionApps(id);
      if (apps) held[system] = apps;
    }
    const wanted = platformApps(settings.platform_collections ? games : [], held);
    // The collections there are, as each step leaves them: saved even when a later step fails, as a collection
    // whose ID is lost is made twice.
    const ids = Object.fromEntries(Object.keys(held).map((system) => [system, settings.collections[system]]));
    // A game just added is in the library before Steam knows its app, which a collection cannot hold yet: it is
    // left out now, and the collections are made to follow again once Steam knows it.
    whenKnown(Object.values(wanted).flat(), () => syncCollections(games));
    try {
      for (const system of new Set([...Object.keys(held), ...Object.keys(wanted)])) {
        if (!wanted[system]) {
          await deleteCollection(ids[system]);
          delete ids[system];
        } else if (!held[system]) {
          const id = await createCollection(nameOf("system", system), wanted[system]);
          if (id) ids[system] = id;
        } else {
          const { add, remove } = changes(held[system], wanted[system]);
          changeCollection(ids[system], add, remove);
        }
      }
    } finally {
      if (JSON.stringify(ids) !== JSON.stringify(settings.collections)) {
        await saveSettings({ ...settings, collections: ids });
      }
    }
  }).then(() => undefined);
}

// Turns the collections per platform on or off; they follow at the library's next reading.
export function setPlatformCollections(on: boolean): Promise<void> {
  return inTurn(async () => {
    await saveSettings({ ...(await loadSettings()), platform_collections: on });
  }).then(() => undefined);
}
