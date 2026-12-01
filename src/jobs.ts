import { addEventListener, removeEventListener } from "@decky/api";
import type { Progress } from "./cli";

let next = 0;

// Runs a CLI job, passing on its progress (0–1) while it runs. The job ID tells this job's events from others'.
export async function withProgress<T>(run: (job: string) => Promise<T>, onProgress: (progress: number) => void) {
  const job = `job-${Date.now()}-${next++}`;
  const listener = addEventListener<[string, Progress]>("progress", (id, msg) => {
    if (id === job) onProgress(msg.progress);
  });
  try {
    return await run(job);
  } finally {
    removeEventListener("progress", listener);
  }
}
