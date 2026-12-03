import { useSyncExternalStore } from "react";
import type { Store } from "./store";

// A store's value, drawn again when it changes.
export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get);
}
