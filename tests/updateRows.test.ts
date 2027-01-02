import assert from "node:assert/strict";
import { test } from "node:test";
import type { Emulator } from "../src/cli.ts";
import { updateRows } from "../src/updateRows.ts";

const build = (id: string, version?: string, install: Emulator["install"] = "appimage"): Emulator => ({
  id,
  name: id,
  adapter: id,
  install,
  systems: [],
  installed: version !== undefined,
  ...(version ? { current: { version, installed_at: "" } } : {}),
  problems: [],
});
const update = (emulator: string, latest: string) => ({ emulator, name: emulator, latest, adapter: emulator });
const shown = (rows: ReturnType<typeof updateRows>) => rows.map((r) => [r.build.id, r.done]);

test("an update stays in its row once installed, as done", () => {
  const updates = [update("eden", "2"), update("dolphin", "5")];
  assert.deepEqual(shown(updateRows(updates, [build("dolphin", "4"), build("eden", "1")])), [
    ["eden", false],
    ["dolphin", false],
  ]);
  assert.deepEqual(shown(updateRows(updates, [build("dolphin", "4"), build("eden", "2")])), [
    ["eden", true],
    ["dolphin", false],
  ]);
});

test("a build uninstalled since, or that Armcade does not update, has no row", () => {
  const updates = [update("eden", "2"), update("dolphin", "5"), update("gone", "1")];
  assert.deepEqual(updateRows(updates, [build("eden"), build("dolphin", "4", "flatpak")]), []);
});
