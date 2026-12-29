// The row that takes the focus of `held`, given the rows before and after a change: itself if it is still there, else
// the next one left, else the first; undefined when none is.
export function focusAfter(before: readonly string[], after: readonly string[], held: string): string | undefined {
  if (after.includes(held)) return held;
  const following = before.slice(before.indexOf(held) + 1);
  return following.find((row) => after.includes(row)) ?? after[0];
}
