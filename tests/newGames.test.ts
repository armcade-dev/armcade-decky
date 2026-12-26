import assert from "node:assert/strict";
import { test } from "node:test";
import { addNew, applyNew, dropNew, keepNew, parseNew } from "../src/newGames.ts";
import type { NewGame } from "../src/newGames.ts";

const DAY = 86400;
const NOW = 1_800_000_000;

test("only the newest games of the last week are kept, newest first", () => {
  const games = [1, 2, 3, 4, 5, 6].map((appid) => ({ appid, added: NOW - 10 + appid }));
  assert.deepEqual(
    keepNew(games, NOW).map((g) => g.appid),
    [6, 5, 4, 3, 2],
  );
  assert.deepEqual(keepNew([{ appid: 1, added: NOW - 8 * DAY }], NOW), []);
});

test("games added in the same second keep the order they came in", () => {
  let games: NewGame[] = [];
  for (const appid of [1, 2, 3, 4, 5, 6]) games = addNew(games, appid, NOW);
  assert.deepEqual(
    games.map((g) => g.appid),
    [6, 5, 4, 3, 2],
  );
  assert.equal(new Set(games.map((g) => g.added)).size, 5);
});

test("what is stored is read back, and anything else is no games", () => {
  const games = [{ appid: 1, added: NOW }];
  assert.deepEqual(parseNew(JSON.stringify(games)), games);
  for (const bad of [null, "", "{", "{}", '[1,null,{"appid":"1"}]']) assert.deepEqual(parseNew(bad), []);
});

test("a new game takes the dates Steam gives a purchase, once", () => {
  const app: { rt_purchased_time?: number; rt_recent_activity_time?: number } = { rt_recent_activity_time: 0 };
  const find = (appid: number) => (appid === 1 ? app : null);
  const games = [
    { appid: 1, added: NOW },
    { appid: 2, added: NOW },
  ];
  assert.equal(applyNew(games, find), true);
  assert.deepEqual(app, { rt_purchased_time: NOW, rt_recent_activity_time: NOW });
  assert.equal(applyNew(games, find), false);
});

test("a game already played keeps its own activity", () => {
  const app = { rt_purchased_time: undefined, rt_recent_activity_time: NOW + 60 };
  applyNew([{ appid: 1, added: NOW }], () => app);
  assert.equal(app.rt_recent_activity_time, NOW + 60);
});

test("a game that is no longer new loses the dates it was given, not its own", () => {
  const given = { rt_purchased_time: NOW, rt_recent_activity_time: NOW };
  const played = { rt_purchased_time: NOW, rt_recent_activity_time: NOW + 60 };
  const find = (appid: number) => [given, played][appid];
  const games = [0, 1, 2].map((appid) => ({ appid, added: NOW }));
  dropNew(games, find);
  assert.deepEqual(given, { rt_purchased_time: undefined, rt_recent_activity_time: 0 });
  assert.deepEqual(played, { rt_purchased_time: undefined, rt_recent_activity_time: NOW + 60 });
});
