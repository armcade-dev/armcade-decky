import { Field, ProgressBarWithInfo, SidebarNavigation } from "@decky/ui";
import { ReactNode, useEffect, useState } from "react";
import type { CliError, Envelope } from "./cli";
import { errorText } from "./i18n";
import { withProgress } from "./jobs";

// Loads one CLI result for a section: undefined while loading.
export function useCli<T>(call: () => Promise<Envelope<T>>): [Envelope<T> | undefined, () => Promise<void>] {
  const [result, setResult] = useState<Envelope<T> | undefined>();
  const load = async () => setResult(await call());
  useEffect(() => {
    load();
  }, []);
  return [result, load];
}

export function lines(texts: string[]) {
  return texts.map((text, i) => <div key={i}>{text}</div>);
}

// A page outside the sidebar (a game, a platform, an emulator), laid out as the main page so margins and scrolling
// are Steam's own.
export function SubPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ marginTop: "40px", height: "calc(100% - 40px)" }}>
      <SidebarNavigation title={title} showTitle pages={[{ title, content: <>{children}</> }]} />
    </div>
  );
}

export interface Actions {
  job?: { text: string; progress: number };
  error?: CliError;
  busy: boolean;
  // Runs a CLI call, keeps its error if any, then reloads the page.
  act: (call: () => Promise<Envelope<unknown>>) => Promise<void>;
  // The same for a job, showing its progress under `text`.
  runJob: (text: string, call: (job: string) => Promise<Envelope<unknown>>) => Promise<void>;
}

export function useActions(refresh: () => Promise<void>): Actions {
  const [job, setJob] = useState<{ text: string; progress: number } | undefined>();
  const [error, setError] = useState<CliError | undefined>();
  const act = async (call: () => Promise<Envelope<unknown>>) => {
    setError(undefined);
    const result = await call();
    if (!result.ok) setError(result.error);
    await refresh();
  };
  const runJob = (text: string, call: (job: string) => Promise<Envelope<unknown>>) =>
    act(async () => {
      setJob({ text, progress: 0 });
      try {
        return await withProgress(call, (progress) => setJob({ text, progress }));
      } finally {
        setJob(undefined);
      }
    });
  return { job, error, busy: job !== undefined, act, runJob };
}

// The running job and the last error of a page's actions.
export function ActionStatus({ actions, names }: { actions: Actions; names: Record<string, string> }) {
  const { job, error } = actions;
  return (
    <>
      {job && (
        <ProgressBarWithInfo
          focusable
          nProgress={100 * job.progress}
          indeterminate={job.progress === 0}
          sOperationText={job.text}
        />
      )}
      {error && <Field focusable description={errorText(error, names)} />}
    </>
  );
}
