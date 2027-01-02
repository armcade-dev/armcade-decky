import assert from "node:assert/strict";
import { test } from "node:test";
import { createOffer, FRESH } from "../src/offer.ts";
import { createStore } from "../src/store.ts";

test("an offer is asked for once, and again after a failure", async () => {
  const answers = [() => Promise.reject(new Error("offline")), () => Promise.resolve("0.2.0")];
  let asked = 0;
  const store = createStore<string | undefined>(undefined);
  const offer = createOffer(store, () => answers[asked++]());
  await offer.look();
  assert.equal(store.get(), undefined);
  await offer.look();
  await offer.look();
  assert.equal(store.get(), "0.2.0");
  assert.equal(asked, 2);
});

test("a withdrawn offer is gone from the views that show it, and from the ones opened later", async () => {
  const store = createStore<string | undefined>(undefined);
  const offer = createOffer(store, () => Promise.resolve("0.2.0"));
  await offer.look();
  let told = 0;
  store.subscribe(() => told++);
  offer.withdraw();
  assert.equal(told, 1);
  await offer.look();
  assert.equal(store.get(), undefined);
});

test("an answer that comes after the offer was withdrawn is dropped", async () => {
  let answer = (_: string) => {};
  const store = createStore<string | undefined>(undefined);
  const offer = createOffer(store, () => new Promise<string>((resolve) => (answer = resolve)));
  const looking = offer.look();
  offer.withdraw();
  answer("0.2.0");
  await looking;
  assert.equal(store.get(), undefined);
});

test("an offer is asked for again a day later", async () => {
  const store = createStore<string | undefined>(undefined);
  let time = 0;
  let version = 1;
  const offer = createOffer(
    store,
    () => Promise.resolve(`0.${version++}.0`),
    () => time,
  );
  await offer.look();
  time = FRESH - 1;
  await offer.look();
  assert.equal(store.get(), "0.1.0");
  time = FRESH;
  await offer.look();
  assert.equal(store.get(), "0.2.0");
});
