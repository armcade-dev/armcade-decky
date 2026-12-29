import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { finishedJobs } from "./common";
import { newestRead, type Take } from "./newestRead";

// Reads what a page shows: as it opens, when asked (`refresh`), and once a job of what it offers ends, whichever page
// started it (`running`: whether one runs). A page that is still reading does not know its jobs yet: any that ends
// meanwhile has it read again. `reading` is true until the newest read is done, so that nothing just done is offered
// again meanwhile.
export function usePageReads(read: (take: Take) => Promise<void>, running: boolean) {
  const [reading, setReading] = useState(false);
  const [newest] = useState(() => newestRead(setReading, finishedJobs));
  const refresh = () => newest(read);
  useEffect(() => {
    refresh();
  }, []);
  const wasRunning = useRef(running);
  // Before the browser paints: no frame shows the job over and its button enabled.
  useLayoutEffect(() => {
    if (wasRunning.current && !running) refresh();
    wasRunning.current = running;
  }, [running]);
  return { reading, refresh };
}
