import assert from "node:assert/strict";
import { test } from "node:test";
import type { Doctor } from "../src/cli.ts";
import { summary } from "../src/problems.ts";

const problem = { code: "emulator_missing", message: "" };
const doctor = (systems: Record<string, number>, device = 0): Doctor => ({
  ok: false,
  systems: Object.entries(systems).map(([system, n]) => ({
    system,
    choice: "default",
    problems: Array(n).fill(problem),
  })),
  device: Array(device).fill(problem),
});

test("nothing to fix", () => {
  assert.deepEqual(summary(doctor({ gc: 0 }), ["gc"]), { count: 0 });
});

test("a platform without games stops nobody", () => {
  assert.deepEqual(summary(doctor({ gc: 0, ps3: 2 }), ["gc"]), { count: 0 });
});

test("problems are placed on their one platform, on the device, or on how many platforms", () => {
  assert.deepEqual(summary(doctor({ gc: 0, ps3: 2 }), ["gc", "ps3"]), { count: 2, system: "ps3" });
  assert.deepEqual(summary(doctor({ gc: 0 }, 1), ["gc"]), { count: 1, device: true });
  assert.deepEqual(summary(doctor({ gc: 1, ps3: 2 }), ["gc", "ps3"]), { count: 3, platforms: 2 });
});

test("problems on the device and on platforms are only counted", () => {
  assert.deepEqual(summary(doctor({ gc: 1 }, 1), ["gc"]), { count: 2 });
});
