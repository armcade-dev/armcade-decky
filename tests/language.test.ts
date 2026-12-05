import assert from "node:assert/strict";
import { test } from "node:test";
import { pickLanguage } from "../src/i18n/language.ts";

test("Steam's language names pick their translation", () => {
  assert.equal(pickLanguage("latam"), "es");
  assert.equal(pickLanguage("brazilian"), "pt");
  assert.equal(pickLanguage("portuguese"), "pt");
  assert.equal(pickLanguage("schinese"), "zh");
  assert.equal(pickLanguage("japanese"), "ja");
});

test("a browser tag picks by its language; Traditional Chinese and the rest get English", () => {
  assert.equal(pickLanguage("de-AT"), "de");
  assert.equal(pickLanguage("zh-CN"), "zh");
  assert.equal(pickLanguage("zh-TW"), "en");
  assert.equal(pickLanguage("tchinese"), "en");
  assert.equal(pickLanguage("koreana"), "en");
});
