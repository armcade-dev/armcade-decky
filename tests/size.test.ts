import assert from "node:assert/strict";
import { test } from "node:test";
import { sizeText } from "../src/size.ts";

test("sizeText", () => {
  assert.equal(sizeText(0), "0 B");
  assert.equal(sizeText(734 * 1024 ** 2), "734 MiB");
  assert.equal(sizeText(7.04 * 1024 ** 3), "7.0 GiB");
});

test("sizeText moves to the next unit when rounding reaches it", () => {
  assert.equal(sizeText(1024 ** 3 - 1024), "1.0 GiB");
  assert.equal(sizeText(1023.6 * 1024), "1 MiB");
});
