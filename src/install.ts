// Where the plugin puts the games it copies: `<root>/ROMs/<system>`, the folder names ES-DE uses. The CLI knows
// nothing of this layout: it copies a game into the folder it is given.
export function installDir(root: string, system: string): string {
  return `${root.replace(/\/+$/, "")}/ROMs/${system}`;
}

// Bytes a copy of these games takes.
export function needed(games: { size: number }[]): number {
  return games.reduce((sum, g) => sum + g.size, 0);
}
