import assert from "node:assert/strict";
import { test } from "node:test";
import type { Doctor } from "../src/cli.ts";
import { blockedPlatforms, summary } from "../src/problems.ts";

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

test("problems are placed, and one alone is told, on their one platform, on the device, or on how many platforms", () => {
  assert.deepEqual(summary(doctor({ gc: 0, ps3: 2 }), ["gc", "ps3"]), { count: 2, system: "ps3" });
  assert.deepEqual(summary(doctor({ gc: 0 }, 1), ["gc"]), { count: 1, device: true, problem });
  assert.deepEqual(summary(doctor({ ps3: 1 }), ["ps3"]), { count: 1, system: "ps3", problem });
  assert.deepEqual(summary(doctor({ gc: 1, ps3: 2 }), ["gc", "ps3"]), { count: 3, platforms: 2 });
});

test("problems on the device and on platforms are only counted", () => {
  assert.deepEqual(summary(doctor({ gc: 1 }, 1), ["gc"]), { count: 2 });
});

test("games just added list what each of their platforms still needs, the rest left out", () => {
  const missing = (keys: string[]) => ({ code: "system_files_missing", params: { keys }, message: "" });
  const doctor = {
    ok: false,
    device: [],
    systems: [
      { system: "ps2", choice: "armsx2", problems: [missing(["bios"])] },
      { system: "switch", choice: "eden", problems: [missing(["prod_keys"]), missing(["firmware"])] },
      { system: "gc", choice: "dolphin", problems: [] },
      { system: "psx", choice: "duckstation", problems: [missing(["bios"])] },
    ],
  };
  const keys = (p: { params?: Record<string, unknown> }) => String(p.params?.keys);
  assert.deepEqual(blockedPlatforms(doctor, new Set(["ps2", "switch", "gc"]), keys), [
    { system: "ps2", problems: ["bios"] },
    { system: "switch", problems: ["prod_keys", "firmware"] },
  ]);
});
