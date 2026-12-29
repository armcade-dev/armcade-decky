// The links followed from a page's rows, oldest first: Back gives the focus again to the row each was followed from.
// Pure, so it is tested without Steam.
export interface FollowedLink {
  from: string; // the page it was on
  to: string; // the page it opened
  at?: number; // its place in a list drawn a window at a time
}

// The link that going from the page `previous` to `path` comes back from: the last one followed on `path` to
// `previous`, or to a page it is under. undefined for any other move (the sidebar, a link just followed).
export function returned(links: readonly FollowedLink[], previous: string, path: string): FollowedLink | undefined {
  const last = links[links.length - 1];
  if (previous === path) return undefined; // drawn again
  // Two pages may link to each other: following the way back is not going back.
  if (last?.from === previous && last.to === path) return undefined;
  return [...links]
    .reverse()
    .find(({ from, to }) => from === path && (previous === to || previous.startsWith(`${to}/`)));
}

const KEPT = 50; // more than anyone goes back through

export const withFollowed = (links: readonly FollowedLink[], link: FollowedLink): FollowedLink[] =>
  [...links, link].slice(-KEPT);

// The links left once `link` was come back from: those followed after it are behind too.
export const withoutReturned = (links: FollowedLink[], link: FollowedLink | undefined): FollowedLink[] =>
  link ? links.slice(0, links.lastIndexOf(link)) : links;
