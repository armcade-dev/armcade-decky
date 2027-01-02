import type { Store } from "./store";

// How long an answer is taken as new: a handheld only ever suspended keeps one Decky session for days.
export const FRESH = 24 * 60 * 60 * 1000;

// Something asked for once a day, and again after a failure or once forgotten.
export function createDaily<T>(ask: () => Promise<T>, now = Date.now) {
  let asked: { at: number; answer: Promise<T> } | undefined;
  return {
    get(): Promise<T> {
      if (asked && now() - asked.at < FRESH) return asked.answer;
      const mine = { at: now(), answer: ask() };
      asked = mine;
      mine.answer.catch(() => {
        if (asked === mine) asked = undefined; // not one asked for since
      });
      return mine.answer;
    },
    forget() {
      asked = undefined;
    },
  };
}

// Something to offer, looked for daily until it is withdrawn for good.
export function createOffer<T>(store: Store<T | undefined>, ask: () => Promise<T | undefined>, now = Date.now) {
  const daily = createDaily(ask, now);
  let withdrawn = false;
  return {
    async look(): Promise<void> {
      if (withdrawn) return;
      try {
        const found = await daily.get();
        if (!withdrawn) store.set(found);
      } catch (e) {
        console.warn("Armcade: looking for an update", e);
      }
    },
    withdraw() {
      withdrawn = true;
      store.set(undefined);
    },
  };
}
