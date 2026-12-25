// How Steam's own components are told apart among its modules. Its beta (November 2026) is built as ES modules, where
// they are unexported variables with minified names: they are known by their methods or by the code around them.

// The menu of a game: a class component.
export function isGameMenu(value: any): boolean {
  const methods = value?.prototype;
  return typeof methods?.BuildManageSubmenu === "function" && typeof methods.GetTargetApps === "function";
}

// The name, in its module, of the section "Your Stuff" shows a game's media in; undefined unless `value` is the
// function that draws the tab: it has `sections.has("screenshots") && jsx(Name, …)`.
export function mediaSectionName(value: unknown): string | undefined {
  if (typeof value !== "function") return undefined;
  return /\.has\([`"']screenshots[`"']\)\s*&&\s*\(0,\s*[\w$]+\.jsx\)\(([\w$]+),/.exec(String(value))?.[1];
}
