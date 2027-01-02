import assert from "node:assert/strict";
import { test } from "node:test";
import { datTitle, forDecky, mergeMatches, ownFirst, SLOTS, usable } from "../src/artworkPick.ts";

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

// As the search answers.
const awakening = [
  { id: 34336, name: "The Legend of Zelda: Link's Awakening", types: [] },
  { id: 5253316, name: "The Legend of Zelda: Link's Awakening", types: [] },
  { id: 5439861, name: "The Legend of Zelda: Link's Awakening DX HD", types: [] },
];

test("a Switch remake is told from the game it shares its name with", () => {
  assert.deepEqual(
    ownFirst(awakening, "switch").map((m) => m.id),
    [5253316, 34336, 5439861],
  );
  assert.deepEqual(ownFirst(awakening, "gb"), awakening);
  assert.deepEqual(ownFirst([], "switch"), []);
});

test("a game also on Steam is not taken for its later remake", () => {
  const evil = [
    { id: 3168, name: "Resident Evil 4", types: ["steam", "eshop"] },
    { id: 5332120, name: "Resident Evil 4", types: ["steam"] },
  ];
  assert.deepEqual(ownFirst(evil, "switch"), evil);
});

// Decky's fetchNoCors wraps the URL in its own (`fetch_url=…`), then decodes it twice: as a query parameter, then
// with Python's unquote.
const throughDecky = (url: string) => {
  const wrapped = `http://127.0.0.1:1337/fetch?fetch_url=${encodeURIComponent(url)}`;
  return decodeURIComponent(new URL(wrapped).searchParams.get("fetch_url")!);
};

test("a URL for Decky reaches the server with any title intact", () => {
  const titles = [
    "Mario & Luigi",
    "100% Orange Juice",
    "50%25 off",
    "Pokémon",
    "Splinter Cell™",
    "Pac-Man + Galaxian",
    "C# Quest?",
    "Sonic Adventure 2: Battle",
    "a=b;c/d\\e",
  ];
  for (const title of titles) {
    const url = `https://h/search?query=${encodeURIComponent(title)}&limit=20`;
    assert.equal(new URL(throughDecky(forDecky(url))).searchParams.get("query"), title);
  }
});
