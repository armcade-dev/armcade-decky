import assert from "node:assert/strict";
import { test } from "node:test";
import { newer, pickUpdate } from "../src/pluginUpdate.ts";

const hex = "0f130dc0cf745aac7583d06d1329c9a05053db34b6d2f8acebf42b3f2f8a0f94";
const release = (tag: string, digest: string | null = `sha256:${hex}`) => ({
  tag_name: tag,
  assets: [
    { name: "SHA256SUMS", browser_download_url: "https://example/SHA256SUMS", digest: "sha256:00" },
    { name: `armcade-decky-${tag}.zip`, browser_download_url: `https://example/${tag}.zip`, digest },
  ],
});

test("versions compare by their numbers, not as text", () => {
  assert.equal(newer("v0.10.0", "0.9.0"), true);
  assert.equal(newer("v0.1.0", "0.1.0"), false);
  assert.equal(newer("v0.1.0", "0.2.0"), false);
  assert.equal(newer("v0.2.0", "dev"), false);
});

test("a newer release offers its zip with the sha256 Decky checks", () => {
  assert.deepEqual(pickUpdate(release("v0.2.0"), "0.1.0"), {
    current: "0.1.0",
    version: "0.2.0",
    url: "https://example/v0.2.0.zip",
    sha256: hex,
  });
});

test("the same or an older release, or one without a checkable zip, offers nothing", () => {
  assert.equal(pickUpdate(release("v0.1.0"), "0.1.0"), undefined);
  assert.equal(pickUpdate(release("v0.2.0", null), "0.1.0"), undefined);
  assert.equal(pickUpdate({ tag_name: "v0.2.0", assets: [] }, "0.1.0"), undefined);
  assert.equal(pickUpdate({}, "0.1.0"), undefined);
});
