import assert from "node:assert/strict";
import { test } from "node:test";
import { type FollowedLink, returned, withFollowed, withoutReturned } from "../src/followedLinks.ts";
import {
  achievementsRoute,
  artworkRoute,
  coreRoute,
  emulatorRoute,
  gameRoute,
  GAMES,
  PLATFORMS,
  platformRoute,
} from "../src/routes.ts";

const dreamcast = platformRoute("dreamcast");
const flycast = coreRoute("retroarch", "flycast");

test("back from a game's page, or one under it, the Games list returns to the game", () => {
  const link = { from: GAMES, to: gameRoute(42), at: 7 };
  assert.equal(returned([link], gameRoute(42), GAMES), link);
  assert.equal(returned([link], achievementsRoute(42), GAMES), link);
  assert.equal(returned([link], gameRoute(4), GAMES), undefined);
  assert.equal(returned([link], gameRoute(421), GAMES), undefined);
});

test("any other move is no return: the sidebar, a page under the one left, the same page drawn again", () => {
  const link = { from: GAMES, to: gameRoute(42) };
  assert.equal(returned([link], PLATFORMS, GAMES), undefined);
  assert.equal(returned([link], gameRoute(42), PLATFORMS), undefined);
  assert.equal(returned([link], gameRoute(42), artworkRoute(42)), undefined);
  assert.equal(returned([link], GAMES, GAMES), undefined);
  assert.equal(returned([], gameRoute(42), GAMES), undefined);
});

test("following a link to the page before is not going back to it", () => {
  const links = [
    { from: dreamcast, to: flycast },
    { from: flycast, to: dreamcast },
  ];
  assert.equal(returned(links, flycast, dreamcast), undefined);
});

test("each Back of a chain of links returns to its own row, across sections", () => {
  const retroarch = emulatorRoute("retroarch");
  let links: FollowedLink[] = [
    { from: dreamcast, to: flycast },
    { from: flycast, to: dreamcast },
    { from: dreamcast, to: flycast },
    { from: flycast, to: retroarch },
  ];
  const back = (previous: string, path: string) => {
    const link = returned(links, previous, path);
    links = withoutReturned(links, link);
    return link?.to;
  };
  assert.equal(back(retroarch, flycast), retroarch);
  assert.equal(back(flycast, dreamcast), flycast);
  assert.equal(back(dreamcast, flycast), dreamcast);
  assert.equal(back(flycast, dreamcast), flycast);
  assert.deepEqual(links, []);
});

test("a link never gone back from does not hide the ones before it", () => {
  const first = { from: dreamcast, to: flycast };
  const links = [first, { from: flycast, to: emulatorRoute("retroarch") }];
  assert.equal(returned(links, flycast, dreamcast), first);
  assert.deepEqual(withoutReturned(links, first), []);
  assert.equal(withoutReturned(links, undefined), links);
});

test("a page drawn again is come back to from nowhere, though a page it is under links to it", () => {
  const retroarch = emulatorRoute("retroarch");
  const links = [
    { from: flycast, to: retroarch },
    { from: retroarch, to: flycast },
  ];
  assert.equal(returned(links, flycast, flycast), undefined);
  assert.equal(returned(links, retroarch, retroarch), undefined);
});

test("only the last 50 links are kept", () => {
  let links: FollowedLink[] = [];
  for (let appid = 1; appid <= 60; appid++) links = withFollowed(links, { from: GAMES, to: gameRoute(appid) });
  assert.equal(links.length, 50);
  assert.equal(links[0].to, gameRoute(11));
  assert.equal(links[49].to, gameRoute(60));
});
