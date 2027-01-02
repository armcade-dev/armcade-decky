// What more than one page draws the same way.
import type { CSSProperties } from "react";

// Steam's blue.
export const BLUE = "#1a9fff";

// For a line that must not wrap: a folder, a game's title.
export const oneLine: CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
