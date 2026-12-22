import { addEventListener, removeEventListener } from "@decky/api";
import type { Progress } from "./cli";

let next = 0;

// What a job passes on while it runs: its progress (0–1), the step it is on and the item it works on (a listing:
// the folder it walks), and a listing's items, a batch at a time.
export interface JobEvents<I> {
  onProgress?: (progress: number) => void;
  onStep?: (step: string, item: string) => void;
  onItems?: (items: I[]) => void;
}

// An ID for a job, which tells its events from others'.
export const newJob = () => `job-${Date.now()}-${next++}`;

// Passes on the progress events of a job, whoever started it, until the function returned is called.
export function listenJob(job: string, onEvent: (event: Progress) => void): () => void {
  const listener = addEventListener<[string, Progress]>("progress", (id, msg) => {
    if (id === job) onEvent(msg);
  });
  return () => removeEventListener("progress", listener);
}

// Runs a CLI job, passing on its events.
export async function withJob<T, I = never>(run: (job: string) => Promise<T>, events: JobEvents<I> = {}) {
  const job = newJob();
  const stop = listenJob(job, (msg) => {
    events.onProgress?.(msg.progress);
    events.onStep?.(msg.step, msg.item);
  });
  const items = addEventListener<[string, I[]]>("items", (id, batch) => {
    if (id === job) events.onItems?.(batch);
  });
  try {
    return await run(job);
  } finally {
    stop();
    removeEventListener("items", items);
  }
}

// Runs a CLI job, passing on its progress (0–1) while it runs.
export const withProgress = <T>(run: (job: string) => Promise<T>, onProgress: (progress: number) => void) =>
  withJob(run, { onProgress });
