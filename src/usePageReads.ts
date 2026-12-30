import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { newestRead, type Take } from "./newestRead";
import { finishedJobs, usePreparationInstalls } from "./running";

// Reads what a page shows: as it opens, when asked (`refresh`), and once a job of what it offers ends, whichever page
// started it (`running`: whether one runs), or a preparation has installed its emulator. A page that is still reading
// does not know its jobs yet: any that ends meanwhile has it read again. `reading` is true until the newest read is
// done, so that nothing just done is offered again meanwhile.
export function usePageReads(read: (take: Take) => Promise<void>, running: boolean) {
  const [reading, setReading] = useState(false);
  const [newest] = useState(() => newestRead(setReading, finishedJobs));
  const refresh = () => newest(read);
  useEffect(() => {
    refresh();
  }, []);
  const installing = usePreparationInstalls();
  const before = useRef({ running, installing });
  // Before the browser paints: no frame shows the job over and its button enabled.
  useLayoutEffect(() => {
    if ((before.current.running && !running) || (before.current.installing && !installing)) refresh();
    before.current = { running, installing };
  }, [running, installing]);
  return { reading, refresh };
}
