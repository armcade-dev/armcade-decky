// Long lists (the Games page, a platform's games to add, the file picker) draw their rows a window at a time: a
// library or a folder may hold thousands. The next window is drawn when a sentinel, ROWS_AHEAD rows before the last
// row drawn, comes into view: drawn by the time the list is scrolled to its end, which is never seen while there
// are more.
export const ROWS_PER_WINDOW = 60;
export const ROWS_AHEAD = 20;

// How many rows to draw to go back to the one at index: whole windows, as scrolling down adds them, enough for the
// sentinel to be below it, so that scrolling on from it draws more.
export const windowTo = (index: number): number =>
  (Math.floor((Math.max(index, 0) + ROWS_AHEAD) / ROWS_PER_WINDOW) + 1) * ROWS_PER_WINDOW;

// The row the sentinel goes before, with limit rows of total drawn; undefined when every row is drawn.
export function sentinelAt(limit: number, total: number): number | undefined {
  const drawn = Math.min(limit, total);
  return drawn < total ? drawn - ROWS_AHEAD : undefined;
}
