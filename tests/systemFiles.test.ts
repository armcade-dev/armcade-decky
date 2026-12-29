import assert from "node:assert/strict";
import { test } from "node:test";
import type { SystemFile } from "../src/cli.ts";
import { listedFile } from "../src/systemFiles.ts";

const file = (key: string, rest: Partial<SystemFile> = {}): SystemFile => ({
  key,
  required: true,
  help: `the ${key}`,
  missing: true,
  ...rest,
});

test("a file the emulator needs, there or not, is not optional", () => {
  for (const f of [file("bios"), file("bios", { missing: false, path: "/bios" })]) {
    assert.deepEqual(listedFile(f), { file: f, optional: false, oneIsEnough: false });
  }
});

test("a file it does not need is optional, and so is one of a set another file of which is there", () => {
  for (const f of [
    file("title_keys", { required: false, missing: false }),
    file("jp", { set: "bios", missing: false }),
  ]) {
    assert.deepEqual(listedFile(f), { file: f, optional: true, oneIsEnough: false });
  }
});

test("one of a set none of which is there says that one is enough", () => {
  const f = file("jp", { set: "bios" });
  assert.deepEqual(listedFile(f), { file: f, optional: false, oneIsEnough: true });
});
