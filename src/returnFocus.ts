// What to do, after each render of a page Back came to, about the row it was left from. Pure, so it is tested without
// Steam. T: an element of the page.
export interface Returning<T> {
  had?: T | null; // what had the focus after the last render; undefined before the first
  focused?: boolean; // the row was given it
  over?: boolean; // nothing more to do
}

export interface Now<T> {
  row?: T; // the row, once drawn
  active: T | null; // what has the focus
  settled: boolean; // nothing more is to come in and move the row
}

// The focus is the pad's cursor: given once, as soon as the row is drawn, and never taken back from a user who moved.
// Until the page settles, the row is only kept in sight of what comes in above it.
export function returnStep<T>(
  state: Returning<T>,
  { row, active, settled }: Now<T>,
): { act?: "focus" | "keep in sight"; state: Returning<T> } {
  if (state.over) return { state };
  if (state.had !== undefined && active !== state.had) return { state: { over: true } };
  if (state.focused) return { act: "keep in sight", state: { ...state, over: settled } };
  if (row === undefined) return { state: { had: active, over: settled } };
  return { act: "focus", state: { had: row, focused: true, over: settled } };
}

// The state once the focus has gone to target between two renders: when that is not what had it, the user has moved,
// even if they are back by the next render.
export const focusMoved = <T>(state: Returning<T>, target: T): Returning<T> =>
  state.over || state.had === undefined || target === state.had ? state : { over: true };
