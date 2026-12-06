import { addEventListener, removeEventListener } from "@decky/api";
import type { Progress } from "./cli";

let next = 0;

// What a job passes on while it runs: its progress (0–1), and a listing's items, a batch at a time.
export interface JobEvents<I> {
  onProgress?: (progress: number) => void;
  onItems?: (items: I[]) => void;
}

// Runs a CLI job, passing on its events. The job ID tells this job's events from others'.
export async function withJob<T, I = never>(run: (job: string) => Promise<T>, events: JobEvents<I> = {}) {
  const job = `job-${Date.now()}-${next++}`;
  const progress = addEventListener<[string, Progress]>("progress", (id, msg) => {
    if (id === job) events.onProgress?.(msg.progress);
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
