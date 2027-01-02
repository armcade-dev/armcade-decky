import assert from "node:assert/strict";
import { test } from "node:test";
import type { Emulator } from "../src/cli.ts";
import type { Library } from "../src/filter.ts";
import { panelView } from "../src/panelView.ts";
import type { Status } from "../src/status.ts";
import type { UpdateRow } from "../src/updateRows.ts";

const row = (id: string, done = false) => ({ build: { id } as Emulator, update: {}, done }) as UpdateRow;
const library = (games: number) => ({ games: Array(games).fill({}), emulators: [], spare: [] }) as Library;
const status = { ok: true, doctor: {}, emulators: [] } as unknown as Status;
const error = { code: "internal", message: "no" };
const known = (more: Partial<Parameters<typeof panelView>[0]> = {}) => ({
  playing: false,
  importing: false,
  status,
  library: library(3),
  updates: [row("eden"), row("dolphin")],
  underWay: new Set<string>(),
  kept: new Set<string>(),
  ...more,
});
const ids = (rows: UpdateRow[]) => rows.map((r) => r.build.id);

test("with nothing running, everything is offered", () => {
  const view = panelView(known({ problems: { count: 2 } }));
  assert.deepEqual(ids(view.rows), ["eden", "dolphin"]);
  assert.equal(view.later, 0);
  assert.equal(view.offersAdd, true);
  assert.equal(view.stopped?.count, 2);
});

test("while playing, updates not started are counted for later, and problems wait", () => {
  const view = panelView(known({ playing: true, problems: { count: 2 }, underWay: new Set(["eden"]) }));
  assert.deepEqual(ids(view.rows), ["eden"]);
  assert.equal(view.later, 1);
  assert.equal(view.offersAdd, false);
  assert.equal(view.stopped, undefined);
});

test("while playing, an update cancelled or failed keeps its row, and is one for later", () => {
  const view = panelView(known({ playing: true, kept: new Set(["eden"]) }));
  assert.deepEqual(ids(view.rows), ["eden"]);
  assert.equal(view.later, 2);
});

test("while playing, an update done keeps its row and is not for later", () => {
  const view = panelView(known({ playing: true, updates: [row("eden", true)] }));
  assert.deepEqual(ids(view.rows), ["eden"]);
  assert.equal(view.later, 0);
});

test("an import under way is shown while playing", () => {
  assert.equal(panelView(known({ playing: true, importing: true })).offersAdd, true);
});

test("adding games comes first only once it is known there are none", () => {
  assert.equal(panelView(known({ library: undefined })).first, false);
  assert.equal(panelView(known({ library: library(0) })).first, true);
  assert.equal(panelView(known({ library: library(1) })).first, false);
});

test("a failure of Armcade's is told alone, whichever read it comes from", () => {
  const broken = panelView(known({ status: { ok: false, error }, library: undefined, problems: { count: 1 } }));
  assert.equal(broken.loaded, true);
  assert.equal(broken.failure, error);
  assert.equal(broken.stopped, undefined);
  assert.equal(panelView(known({ library: error })).failure, error);
});
