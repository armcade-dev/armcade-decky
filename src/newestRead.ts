// Applies a change, unless a newer read has started since.
export type Take = (apply: () => void) => void;

// Runs a page's reads so that the newest one wins, whatever the order they answer in. onReading: true as one starts,
// false once the newest ends. finished: how many jobs have ended so far: when one ends during a read, which may have
// looked before the end, it is read again.
export function newestRead(onReading: (reading: boolean) => void, finished: () => number = () => 0) {
  let newest = 0;
  return async (read: (take: Take) => Promise<void>): Promise<void> => {
    const mine = ++newest;
    const take: Take = (apply) => {
      if (mine === newest) apply();
    };
    onReading(true);
    try {
      let before: number;
      do {
        before = finished();
        await read(take);
      } while (mine === newest && finished() !== before);
    } finally {
      if (mine === newest) onReading(false);
    }
  };
}
