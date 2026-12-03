import assert from "node:assert/strict";
import { test } from "node:test";
import { createStore } from "../src/store.ts";

test("a store keeps its value and tells its listeners when it changes", () => {
  const store = createStore({ kind: "pick" });
  let calls = 0;
  const stop = store.subscribe(() => calls++);
  store.set({ kind: "copying" });
  assert.deepEqual(store.get(), { kind: "copying" });
  assert.equal(calls, 1);
  stop();
  store.set({ kind: "done" });
  assert.equal(calls, 1);
  assert.deepEqual(store.get(), { kind: "done" });
});
