import assert from "node:assert/strict";
import { test } from "node:test";
import { focusAfter } from "../src/focusAfter.ts";

test("a row still there keeps the focus: its job failed, or was cancelled", () => {
  assert.equal(focusAfter(["a", "b"], ["a", "b"], "a"), "a");
});

test("a row gone gives it to the next one left", () => {
  assert.equal(focusAfter(["a", "b", "c"], ["b", "c"], "a"), "b");
  assert.equal(focusAfter(["a", "b", "c"], ["a", "c"], "b"), "c");
  assert.equal(focusAfter(["a", "b", "c"], ["c"], "a"), "c");
});

test("with none left after it, to the first one", () => {
  assert.equal(focusAfter(["a", "b", "c"], ["a", "b"], "c"), "a");
  assert.equal(focusAfter(["a"], ["new"], "a"), "new");
});

test("with none left, to no row", () => {
  assert.equal(focusAfter(["a"], [], "a"), undefined);
});
