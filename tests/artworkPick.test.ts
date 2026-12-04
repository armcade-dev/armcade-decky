import assert from "node:assert/strict";
import { test } from "node:test";
import { datTitle, mergeMatches, SLOTS, usable } from "../src/artworkPick.ts";

const slot = (kind: string) => SLOTS.find((s) => s.kind === kind)!;
const image = (url: string, width: number, height: number, more = {}) => ({ url, width, height, ...more });

test("a slot takes the images of its shape, the user's language first, then English", () => {
  const grids = [
    image("wide", 920, 430),
    image("ja", 600, 900, { language: "ja" }),
    image("en", 600, 900, { language: "en" }),
    image("es", 600, 900, { language: "es" }),
    image("small-wide", 460, 215),
  ];
  assert.deepEqual(
    usable(grids, slot("capsule"), "es").map((i) => i.url),
    ["es", "en", "ja"],
  );
  assert.deepEqual(
    usable(grids, slot("header"), "es").map((i) => i.url),
    ["wide", "small-wide"],
  );
});

test("animated, adult and joke images are left out", () => {
  const grids = [
    image("webp", 600, 900, { mime: "image/webp" }),
    image("nsfw", 600, 900, { nsfw: true }),
    image("humor", 600, 900, { humor: true }),
    image("ok", 600, 900, { mime: "image/png" }),
  ];
  assert.deepEqual(
    usable(grids, slot("capsule"), "en").map((i) => i.url),
    ["ok"],
  );
});

test("a DAT name reads as a title", () => {
  assert.equal(datTitle("Legend of Zelda, The - The Wind Waker (USA, Canada)"), "The Legend of Zelda - The Wind Waker");
  assert.equal(
    datTitle("Shadow of the Colossus (Europe) (En,Fr,De,Es,It) (Beta) (2005-12-12)"),
    "Shadow of the Colossus",
  );
  assert.equal(datTitle("Super Mario Sunshine (Japan) (Rev 1)"), "Super Mario Sunshine");
});

test("a search offers the platform's games first, and each game once", () => {
  const gc = [{ id: 1, name: "The Wind Waker", system: "gc" }];
  const sgdb = [
    { id: 2, name: "The Wind Waker HD" },
    { id: 1, name: "The Legend of Zelda: The Wind Waker" },
  ];
  assert.deepEqual(mergeMatches(gc, sgdb), [gc[0], sgdb[0]]);
});
