// Games to add, by platform: pure, so it is tested without Steam or the CLI.

// How many games of each platform a search has found, with a batch more counted: platforms in the order they come.
export function countFound(counts: [string, number][], batch: { system: string }[]): [string, number][] {
  const next = new Map(counts);
  for (const { system } of batch) next.set(system, (next.get(system) ?? 0) + 1);
  return [...next];
}
