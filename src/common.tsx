import { createStore } from "./store";
import { useStore } from "./useStore";
import { DialogButton, Field, Focusable, Navigation, ProgressBarWithInfo } from "@decky/ui";
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { FaChevronLeft } from "react-icons/fa";
import * as cli from "./cli";
import type { CliError, Envelope } from "./cli";
import { errorText, t } from "./i18n";
import { withProgress } from "./jobs";
import { sentinelAt } from "./listWindow";
import { forgetLibrary } from "./library";
import { actionsFor, type JobKeys, type PageActions, type PageJob, withError, withJob } from "./pageActions";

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

// For a row's buttons: the width of their text, in a row as wide as it needs (the Field's children, at their widest, go
// below the name when they do not fit). At Steam's fixed widths, "Update to <version>", Open and Uninstall run over
// each other.
export const fitted: CSSProperties = { width: "auto", minWidth: 0, flexShrink: 0 };

// What a page shows while it reads what it needs: nothing at first, as most reads take a blink, then a word. Not
// Steam's spinner: while one is on screen Steam takes its footer away, so every page that opened on one made the
// footer blink.
export function Loading() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 400);
    return () => clearTimeout(timer);
  }, []);
  return <div style={{ minHeight: "2em", opacity: 0.6 }}>{slow && t("loading")}</div>;
}

// A page under one of the sidebar's sections (a game, a platform, an emulator, adding games), as Steam's settings
// show theirs: it takes the section's place in the full page, under a title with a way back.
export function SubPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <Focusable style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "16px" }}>
        <DialogButton
          style={{ width: "40px", minWidth: 0, padding: "8px 0", flexShrink: 0 }}
          onClick={() => Navigation.NavigateBack()}
        >
          <FaChevronLeft />
        </DialogButton>
        <div style={{ fontSize: "1.4em", fontWeight: "bold" }}>{title}</div>
      </Focusable>
      {children}
    </>
  );
}

// For a row a tap activates. Steam moves a row to the middle of the page as it takes the focus, and at once when
// nothing on the page had it: under a finger the row is gone before the tap ends, which then activates nothing
// (the first tap on a page did nothing but scroll it). Such a row stays where it is when it is in sight; with
// something focused before, Steam's own scroll stays, as it starts after the tap.
export const tappable = {
  fnScrollIntoViewHandler: (row: { Element?: HTMLElement }, previous: unknown) => {
    const element = row.Element;
    if (previous || !element) return false;
    return inSight(element);
  },
} as object;

// Whether an element shows whole in the page that scrolls it.
function inSight(element: HTMLElement): boolean {
  let page = element.parentElement;
  while (page && page.scrollHeight <= page.clientHeight) page = page.parentElement;
  if (!page) return true;
  const row = element.getBoundingClientRect();
  const view = page.getBoundingClientRect();
  return row.top >= view.top && row.bottom <= view.bottom;
}

export interface Actions {
  job?: PageJob;
  error?: CliError;
  busy: boolean;
  // Runs a CLI call, keeps its error if any, then reloads the page; returns the call's result.
  act: (call: () => Promise<Envelope<unknown>>) => Promise<Envelope<unknown>>;
  // The same for a job, showing its progress under `text`.
  runJob: (text: string, call: (job: string) => Promise<Envelope<unknown>>) => Promise<Envelope<unknown>>;
}

// The job and the last error of each page's actions, by the page's key, or by what they act on: a job of minutes (an
// emulator's download, a firmware install) goes on when its page is left, and a page finds it again, not offering to
// start another.
const pageActions = createStore<PageActions>({ jobs: {}, errors: {}, finished: 0 });

// How many jobs have ended, whichever page started them.
export const finishedJobs = () => pageActions.get().finished;

// Whether any of these jobs runs. Subscribes the page to every job, so it is drawn again as one goes on.
export function useRunning(jobs: JobKeys[]): boolean {
  const all = useStore(pageActions).jobs;
  return jobs.some((keys) => all[keys.running]);
}

// key: the page's, or what the action is known by on every page that offers it. Without `refresh`, the page reads
// itself again when the job ends (usePageReads).
export function useActions(key: string | JobKeys, refresh?: () => Promise<void>): Actions {
  const keys = typeof key === "string" ? { running: key, own: [key] } : key;
  const { job, error } = actionsFor(useStore(pageActions), keys);
  const setJob = (to?: PageJob) => pageActions.set(withJob(pageActions.get(), keys, to));
  const setError = (to?: CliError) => pageActions.set(withError(pageActions.get(), keys, to));
  const act = async (call: () => Promise<Envelope<unknown>>) => {
    setError(undefined);
    const result = await call();
    if (!result.ok && result.error.code !== "cancelled") setError(result.error);
    // What changed (an emulator, a system file, a setting) may change any game's problems or own settings.
    if (result.ok) forgetLibrary();
    await refresh?.();
    return result;
  };
  const runJob = (text: string, call: (job: string) => Promise<Envelope<unknown>>) =>
    act(async () => {
      let id = "";
      try {
        return await withProgress(
          (job) => {
            id = job;
            setJob({ text, progress: 0, id });
            return call(job);
          },
          (progress) => setJob({ text, progress, id }),
        );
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
      {job && <DialogButton onClick={() => cli.jobCancel(job.id)}>{t("import.cancel")}</DialogButton>}
      {error && <Field focusable description={errorText(error, names)} />}
    </>
  );
}

interface WindowedRowsProps<T> {
  rows: T[];
  limit: number; // how many are drawn
  onMore: () => void; // draws the next window
  keyOf: (row: T) => string | number;
  children: (row: T, index: number) => ReactNode;
}

// The sentinel takes no room and no tap: the list looks and works the same wherever it is.
const sentinelStyle = { position: "absolute", top: 0, width: "1px", height: "1px", pointerEvents: "none" } as const;

// A long list's rows, a window at a time (listWindow.ts). Each row is wrapped in an element keyed by keyOf, also its
// data-key (to find the row), which keeps the sentinel's place: a row stays the same element, with the focus on it,
// as the sentinel moves on.
export function WindowedRows<T>({ rows, limit, onMore, keyOf, children }: WindowedRowsProps<T>) {
  const sentinel = useRef<HTMLDivElement>(null);
  // Run after every render on purpose: a new observer says at once whether the sentinel is in view, so windows are
  // drawn until it is not. With dependencies, a list shorter than the screen would stop at its first window.
  useEffect(() => {
    if (!sentinel.current) return;
    const seen = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) onMore();
    });
    seen.observe(sentinel.current);
    return () => seen.disconnect();
  });
  const at = sentinelAt(limit, rows.length);
  return (
    <>
      {rows.slice(0, limit).map((row, i) => {
        const key = keyOf(row);
        return (
          <div key={key} data-key={key} style={{ position: "relative" }}>
            {i === at && <div ref={sentinel} style={sentinelStyle} />}
            {children(row, i)}
          </div>
        );
      })}
    </>
  );
}
