import { useEffect, useRef } from "react";
import { focusMoved, type Returning, returnStep } from "./returnFocus";

// Gives the focus back to the row a page was left from, whatever Steam restores (nothing, on a touch screen), as soon
// as it is drawn; then keeps it in sight, while it has the focus, until the page is `settled` (returnFocus.ts). `row`:
// its `data-key`, given once the page has rows. Returns the ref of the element around them.
export function useReturnFocus(row: string | undefined, settled = true) {
  const box = useRef<HTMLDivElement>(null);
  const returning = useRef<Returning<Element>>({});
  // After every render on purpose: each may have put something above the row.
  useEffect(() => {
    if (row === undefined || !box.current || returning.current.over) return;
    const rows = [...box.current.querySelectorAll<HTMLElement>("[data-key]")];
    const target = rows.find((r) => r.dataset.key === row)?.querySelector<HTMLElement>("[tabindex], button");
    // The page is drawn in Steam's window, whose document is not this code's.
    const page = box.current.ownerDocument;
    const active = page.activeElement;
    const { act, state } = returnStep(returning.current, { row: target ?? undefined, active, settled });
    returning.current = state;
    if (act === "focus") target?.focus();
    if (act === "keep in sight") active?.scrollIntoView({ block: "nearest" });
    // The moves between this render and the next. The focus given above is none: the state has the row by then.
    const onFocus = (e: FocusEvent) => {
      returning.current = focusMoved(returning.current, e.target as Element);
    };
    page.addEventListener("focusin", onFocus);
    return () => page.removeEventListener("focusin", onFocus);
  });
  return box;
}
