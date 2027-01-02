// The plugin updates itself from its GitHub releases, outside Decky's store: the newest release's zip, installed by
// Decky as its store installs one, once the user confirms in Decky's own prompt.

export const RELEASES = "https://api.github.com/repos/armcade-dev/armcade-decky/releases/latest";

export interface PluginUpdate {
  current: string; // the plugin's version now: "0.1.0"
  version: string; // "0.2.0"
  url: string; // the zip
  sha256: string;
}

// The fields of GitHub's release JSON read here; `digest` is "sha256:<hex>".
export interface Release {
  tag_name?: string;
  assets?: { name?: string; browser_download_url?: string; digest?: string | null }[];
}

function numbers(version: string): number[] | undefined {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return m ? m.slice(1).map(Number) : undefined;
}

// Whether a is a newer release than b ("0.2.0" > "0.1.9"); false when either is not one.
export function newer(a: string, b: string): boolean {
  const [x, y] = [numbers(a), numbers(b)];
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

// The update a release offers to the plugin at `current`: its zip and that zip's sha256, which Decky checks.
export function pickUpdate(release: Release, current: string): PluginUpdate | undefined {
  const tag = release.tag_name ?? "";
  if (!newer(tag, current)) return undefined;
  const zip = release.assets?.find((a) => a.name === `armcade-decky-${tag}.zip`);
  const sha256 = /^sha256:([0-9a-f]{64})$/.exec(zip?.digest ?? "")?.[1];
  if (!zip?.browser_download_url || !sha256) return undefined;
  return { current, version: tag.replace(/^v/, ""), url: zip.browser_download_url, sha256 };
}
