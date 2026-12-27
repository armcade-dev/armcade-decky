import assert from "node:assert/strict";
import { test } from "node:test";
import { ROWS_AHEAD, ROWS_PER_WINDOW, sentinelAt, windowTo } from "../src/listWindow.ts";

test("the next window is asked for before the last row drawn comes into view", () => {
  assert.ok(ROWS_AHEAD < ROWS_PER_WINDOW, "the sentinel is in the window it asks to follow");
  assert.equal(sentinelAt(ROWS_PER_WINDOW, 1000), ROWS_PER_WINDOW - ROWS_AHEAD);
  assert.equal(sentinelAt(3 * ROWS_PER_WINDOW, 1000), 3 * ROWS_PER_WINDOW - ROWS_AHEAD);
});

test("with every row drawn there is no sentinel, whatever the limit", () => {
  assert.equal(sentinelAt(ROWS_PER_WINDOW, 40), undefined);
  assert.equal(sentinelAt(ROWS_PER_WINDOW, ROWS_PER_WINDOW), undefined);
  assert.equal(sentinelAt(windowTo(500), 0), undefined);
});

test("back to a row, whole windows are drawn with the sentinel below it, so scrolling on draws more", () => {
  for (let row = 0; row < 4 * ROWS_PER_WINDOW; row++) {
    const limit = windowTo(row);
    assert.equal(limit % ROWS_PER_WINDOW, 0, `row ${row}: whole windows`);
    assert.ok(row < limit, `row ${row}: drawn`);
    assert.ok(sentinelAt(limit, 10_000)! > row, `row ${row}: the sentinel below it`);
    assert.ok(limit <= row + ROWS_AHEAD + ROWS_PER_WINDOW, `row ${row}: no window more than that`);
  }
  assert.equal(windowTo(-1), ROWS_PER_WINDOW);
});
