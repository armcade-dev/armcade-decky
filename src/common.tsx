import { createStore } from "./store";
import { useStore } from "./useStore";
import { DialogButton, Field, ProgressBarWithInfo, SidebarNavigation } from "@decky/ui";
import { ReactNode, useEffect, useState } from "react";
import * as cli from "./cli";
import type { CliError, Envelope } from "./cli";
import { errorText, t } from "./i18n";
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
  job?: PageJob;
  error?: CliError;
  busy: boolean;
  // Runs a CLI call, keeps its error if any, then reloads the page.
  act: (call: () => Promise<Envelope<unknown>>) => Promise<void>;
  // The same for a job, showing its progress under `text`.
  runJob: (text: string, call: (job: string) => Promise<Envelope<unknown>>) => Promise<void>;
}

// The job and the last error of each page's actions, by the page's key: a job of minutes (an emulator's download, a
// firmware install) goes on when its page is left, and the page finds it again, not offering to start another.
type PageJob = { text: string; progress: number; id: string };
const pageActions = createStore<Record<string, { job?: PageJob; error?: CliError }>>({});

function setPageActions(key: string, change: { job?: PageJob; error?: CliError }) {
  pageActions.set({ ...pageActions.get(), [key]: { ...pageActions.get()[key], ...change } });
}

export function useActions(key: string, refresh: () => Promise<void>): Actions {
  const { job, error } = useStore(pageActions)[key] ?? {};
  const act = async (call: () => Promise<Envelope<unknown>>) => {
    setPageActions(key, { error: undefined });
    const result = await call();
    if (!result.ok && result.error.code !== "cancelled") setPageActions(key, { error: result.error });
    await refresh();
  };
  const runJob = (text: string, call: (job: string) => Promise<Envelope<unknown>>) =>
    act(async () => {
      let id = "";
      try {
        return await withProgress(
          (job) => {
            id = job;
            setPageActions(key, { job: { text, progress: 0, id } });
            return call(job);
          },
          (progress) => setPageActions(key, { job: { text, progress, id } }),
        );
      } finally {
        setPageActions(key, { job: undefined });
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
      {job && <DialogButton onClick={() => cli.jobCancel(job.id)}>{t("import.cancel")}</DialogButton>}
      {error && <Field focusable description={errorText(error, names)} />}
    </>
  );
}
