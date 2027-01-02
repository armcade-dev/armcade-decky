import type { Store } from "./store";

// How long an answer is taken as new: a handheld only ever suspended keeps one Decky session for days.
export const FRESH = 24 * 60 * 60 * 1000;

// Something to offer, asked for once a day and again after a failure, until it is withdrawn for good.
export function createOffer<T>(store: Store<T | undefined>, ask: () => Promise<T | undefined>, now = Date.now) {
  let asked: { at: number; answer: Promise<void> } | undefined;
  let withdrawn = false;
  return {
    look(): Promise<void> {
      if (withdrawn) return Promise.resolve();
      if (asked && now() - asked.at < FRESH) return asked.answer;
      const answer = ask().then(
        (found) => {
          if (!withdrawn) store.set(found);
        },
        () => {
          asked = undefined;
        },
      );
      asked = { at: now(), answer };
      return answer;
    },
    withdraw() {
      withdrawn = true;
      store.set(undefined);
    },
  };
}
