// What an import does for a build its games lack. Pure, with the rest handed in, so it is tested without the CLI.
import type { Envelope } from "./cli";
import type { Waited } from "./pageActions";

interface Build {
  whenInstalled: () => Promise<Waited>; // waits for an install of it that another page or a preparation runs
  whenFree: () => Promise<unknown>; // waits until nothing holds it
  lacks: () => Promise<boolean>; // whether it, or a core asked for, is still to install
  install: () => Promise<Envelope<unknown>>;
}

// Installs it unless what was under way did. Never while a preparation holds the build: a newer release would replace
// the files it runs from.
export async function installLacking(build: Build): Promise<Envelope<unknown>> {
  for (;;) {
    const waited = await build.whenInstalled();
    if (waited === "free") return build.install();
    if (waited === "cancelled") return { ok: false, error: { code: "cancelled", message: "cancelled" } };
    if (!(await build.lacks())) return { ok: true, data: undefined };
    if (waited === "held") await build.whenFree();
  }
}
