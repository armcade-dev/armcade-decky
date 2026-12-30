import assert from "node:assert/strict";
import { test } from "node:test";
import { focusMoved, type Now, returnStep, type Returning } from "../src/returnFocus.ts";

// What is done after each render of a page, and whether anything is left to do.
function acts(renders: Now<string>[]) {
  let state: Returning<string> = {};
  const done = renders.map((now) => {
    const step = returnStep(state, now);
    state = step.state;
    return step.act;
  });
  return { done, over: !!state.over };
}
const render = (active: string, row?: string, settled = false): Now<string> => ({ active, row, settled });

test("the row takes the focus as soon as it is drawn, and is kept in sight until the page settles", () => {
  assert.deepEqual(acts([render("back", "row"), render("row", "row"), render("row", "row", true)]), {
    done: ["focus", "keep in sight", "keep in sight"],
    over: true,
  });
});

test("on a page drawn in one go, the row takes the focus and that is all", () => {
  assert.deepEqual(acts([render("back", "row", true), render("row", "row", true)]).done, ["focus", undefined]);
});

test("a user who moved from the row keeps the focus, whatever comes in later", () => {
  const moved = [render("back", "row"), render("other", "row"), render("row", "row"), render("other", "row", true)];
  assert.deepEqual(acts(moved), { done: ["focus", undefined, undefined, undefined], over: true });
});

test("a row drawn late takes the focus only if it has not moved meanwhile", () => {
  assert.deepEqual(acts([render("back"), render("back", "row")]).done, [undefined, "focus"]);
  assert.deepEqual(acts([render("back"), render("other", "row"), render("back", "row")]).done, [
    undefined,
    undefined,
    undefined,
  ]);
});

test("a row that is not there once the page has settled is not taken later", () => {
  assert.deepEqual(acts([render("back", undefined, true), render("back", "row", true)]), {
    done: [undefined, undefined],
    over: true,
  });
});

test("a user who moved from the row and back between two renders has moved", () => {
  const { state } = returnStep({}, render("back", "row"));
  assert.equal(focusMoved(state, "row"), state); // the hook's own focus on the row is no move
  assert.deepEqual(returnStep(focusMoved(state, "other"), render("row", "row")), { state: { over: true } });
});

test("a focus before the first render, or once all is over, changes nothing", () => {
  assert.deepEqual(focusMoved({}, "other"), {});
  assert.deepEqual(focusMoved({ over: true }, "other"), { over: true });
});
