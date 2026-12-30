import assert from "node:assert/strict";
import { test } from "node:test";
import { installLacking } from "../src/installLacking.ts";
import type { Waited } from "../src/pageActions.ts";

// What it does given how each wait for the build ends, and whether it still lacks something each time it is asked.
async function steps(waits: Waited[], lacks: boolean[] = []) {
  const done: string[] = [];
  const next = <T>(list: T[], what: string): T => {
    done.push(what);
    assert.ok(list.length > 0, `${what} once too many`);
    return list.shift()!;
  };
  const result = await installLacking({
    whenInstalled: async () => next(waits, "wait"),
    whenFree: async () => void done.push("wait to the end"),
    lacks: async () => next(lacks, "ask"),
    install: async () => {
      done.push("install");
      return { ok: true, data: undefined };
    },
  });
  return { done, result };
}

test("with nothing under way, it is installed at once", async () => {
  assert.deepEqual((await steps(["free"])).done, ["wait", "install"]);
});

test("what another install brought is not installed again; what it did not, is", async () => {
  assert.deepEqual((await steps(["ended"], [false])).done, ["wait", "ask"]);
  assert.deepEqual((await steps(["ended", "free"], [true])).done, ["wait", "ask", "wait", "install"]);
});

test("a build a preparation has installed and holds is left alone", async () => {
  assert.deepEqual((await steps(["held"], [false])).done, ["wait", "ask"]);
});

test("a held build that still lacks something is installed only once it is free", async () => {
  const { done } = await steps(["held", "free"], [true]);
  assert.deepEqual(done, ["wait", "ask", "wait to the end", "wait", "install"]);
});

test("an install the user cancelled is not started again", async () => {
  const { done, result } = await steps(["cancelled"]);
  assert.deepEqual(done, ["wait"]);
  assert.equal(result.ok === false && result.error.code, "cancelled");
});
