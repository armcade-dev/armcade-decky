import { useState } from "react";

// Whether any of the calls passed to `track` is still going. They are counted: of two that overlap, the first to end
// does not end the wait.
export function usePending() {
  const [count, setCount] = useState(0);
  const track = async <T>(call: Promise<T>): Promise<T> => {
    setCount((n) => n + 1);
    try {
      return await call;
    } finally {
      setCount((n) => n - 1);
    }
  };
  return { pending: count > 0, track };
}
