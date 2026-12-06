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

// Runs a CLI job, passing on its events. The job ID tells this job's events from others'.
export async function withJob<T, I = never>(run: (job: string) => Promise<T>, events: JobEvents<I> = {}) {
  const job = `job-${Date.now()}-${next++}`;
  const progress = addEventListener<[string, Progress]>("progress", (id, msg) => {
    if (id !== job) return;
    events.onProgress?.(msg.progress);
    events.onStep?.(msg.step, msg.item);
  });
  const items = addEventListener<[string, I[]]>("items", (id, batch) => {
    if (id === job) events.onItems?.(batch);
  });
  try {
    return await run(job);
  } finally {
    removeEventListener("progress", progress);
    removeEventListener("items", items);
  }
}

// Runs a CLI job, passing on its progress (0–1) while it runs.
export const withProgress = <T>(run: (job: string) => Promise<T>, onProgress: (progress: number) => void) =>
  withJob(run, { onProgress });
