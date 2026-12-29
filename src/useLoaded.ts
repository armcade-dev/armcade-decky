import { useState } from "react";

// What a page draws reads on its own (settings, files) as it comes in, by name: once it is all in, the
// page is settled and its rows stay where they are (useReturnFocus).
export function useLoaded() {
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(new Set());
  return {
    onLoaded: (name: string) => setLoaded((now) => (now.has(name) ? now : new Set(now).add(name))),
    isLoaded: (name: string) => loaded.has(name),
  };
}
