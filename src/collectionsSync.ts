// Steam's collections per platform, kept as the library is.
import { loadSettings, saveSettings } from "./cli";
import { collectionSteps, heldCollections, platformApps } from "./collections";
import type { LibraryGame } from "./filter";
import { nameOf } from "./i18n";
import { canCollect, changeCollection, collectionApps, collectionNamed, createCollection, whenKnown } from "./steam";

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

// Makes each platform's collection hold its games. A collection is the account's, and the shortcuts it holds are kept
// per device: a platform takes the collection by its name there is before one is made (heldCollections), and one
// whose platform has no games here (or with the setting off) is only emptied of them, never deleted, as on another
// device it holds that device's. A collection takes its platform's name when made; renamed in Steam, it keeps it.
export function syncCollections(games: LibraryGame[]): Promise<void> {
  return inTurn(async () => {
    if (!canCollect()) return;
    const settings = await loadSettings();
    const { ids, held } = heldCollections(
      settings.collections,
      games.flatMap((g) => g.game?.system ?? []),
      settings.platform_collections,
      new Set(games.map((g) => g.shortcut.appid)),
      { apps: collectionApps, named: (system) => collectionNamed(nameOf("system", system)) },
    );
    const wanted = platformApps(settings.platform_collections ? games : [], held);
    // A game just added is in the library before Steam knows its app, which a collection cannot hold yet: it is
    // left out now, and the collections are made to follow again once Steam knows it.
    whenKnown(Object.values(wanted).flat(), () => syncCollections(games));
    // The collections there are, as each step leaves them: saved even when a later step fails, as a collection whose
    // ID is lost is looked for again by its name.
    try {
      for (const step of collectionSteps(held, wanted)) {
        if ("create" in step) {
          const id = await createCollection(nameOf("system", step.system), step.create);
          if (id) ids[step.system] = id;
        } else {
          changeCollection(ids[step.system], step.add, step.remove);
          if (step.forget) delete ids[step.system];
        }
      }
    } finally {
      if (JSON.stringify(ids) !== JSON.stringify(settings.collections)) {
        await saveSettings({ ...settings, collections: ids });
      }
    }
  }).then(() => undefined);
}

// Whether a multi-disc game is one game: saved in the same turn as the collections' IDs, which are the same file.
export function saveGroupDiscs(on: boolean): Promise<void> {
  return inTurn(async () => {
    await saveSettings({ ...(await loadSettings()), group_discs: on });
  }).then(() => undefined);
}

// Turns the collections per platform on or off; they follow at the library's next reading.
export function setPlatformCollections(on: boolean): Promise<void> {
  return inTurn(async () => {
    await saveSettings({ ...(await loadSettings()), platform_collections: on });
  }).then(() => undefined);
}
