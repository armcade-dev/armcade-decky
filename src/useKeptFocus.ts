import { useEffect, useRef } from "react";
import type { FocusEvent } from "react";
import { focusAfter } from "./focusAfter";

// What the pad can be on, in the order of the page: a row's button, or when it is disabled its progress bar, or the row.
const FOCUSABLE = 'button:not(:disabled), [tabindex="0"]:not(button)';

// Keeps the focus among rows that come and go (each an element with its ID in `data-row`): when the element that has it
// goes away or is disabled, Steam would send the focus off to the sidebar, so the same row takes it, or the next one,
// or with none left whatever follows the rows on the page. A focus the user moved elsewhere is left alone.
// Returns the props of the element around the rows, and `keepFocusOn`, for a row to keep the focus though something
// else has it for now (the file picker).
export function useKeptFocus() {
  const box = useRef<HTMLDivElement>(null);
  const held = useRef<string>(undefined);
  const before = useRef<string[]>([]);
  // After every render on purpose: a job's start, its progress and its end each may take the focused element away. The
  // rows' own renders do not run it: it relies on the page being drawn again with them, as useRunning subscribes it to
  // every job.
  useEffect(() => {
    if (!box.current) return;
    const rows = [...box.current.querySelectorAll<HTMLElement>("[data-row]")];
    const after = rows.map((row) => row.dataset.row!);
    const previous = before.current;
    before.current = after;
    // The page is drawn in Steam's window, whose document is not this code's.
    const page = box.current.ownerDocument;
    const active = page.activeElement;
    if (held.current === undefined) return;
    if (active && box.current.contains(active) && active.matches(FOCUSABLE)) return;
    const next = focusAfter(previous, after, held.current);
    const row = rows.find((r) => r.dataset.row === next);
    const target = row
      ? row.querySelector<HTMLElement>(FOCUSABLE)
      : [...page.querySelectorAll<HTMLElement>(FOCUSABLE)].find(
          (e) => box.current!.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING,
        );
    // Nothing to take it: let go, rather than take it back later from wherever the user went.
    held.current = target ? next : undefined;
    target?.focus();
  });
  return {
    keepFocusOn: (row: string) => void (held.current = row),
    props: {
      ref: box,
      onFocus: (e: FocusEvent<HTMLElement>) => {
        held.current = e.target.closest<HTMLElement>("[data-row]")?.dataset.row;
      },
      // An element that goes away while focused tells nobody: one that says where the focus went was left by the user.
      onBlur: (e: FocusEvent<HTMLElement>) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) held.current = undefined;
      },
    },
  };
}
