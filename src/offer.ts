import type { Store } from "./store";

// Something to offer, asked for once and again after a failure, until it is withdrawn for good.
export function createOffer<T>(store: Store<T | undefined>, ask: () => Promise<T | undefined>) {
  let asked: Promise<void> | undefined;
  let withdrawn = false;
  return {
    look(): Promise<void> {
      if (withdrawn) return Promise.resolve();
      return (asked ??= ask().then(
        (found) => {
          if (!withdrawn) store.set(found);
        },
        () => {
          asked = undefined;
        },
      ));
    },
    withdraw() {
      withdrawn = true;
      store.set(undefined);
    },
  };
}
