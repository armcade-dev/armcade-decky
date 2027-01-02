// The emulator updates the quick access panel shows. Pure, so it is tested without React.
import type { Emulator } from "./cli";
import type { Update } from "./updates";

export interface UpdateRow {
  update: Update;
  build: Emulator;
  // Taken since it was found: the row stays, to say so. By the version left, not by the one found: a newer one may have
  // come out since, and that is the one installed.
  done: boolean;
}

// The updates found, against the builds as they are now: one uninstalled since, or installed outside Armcade (which
// does not update it), has no row.
export function updateRows(updates: Update[], emulators: Emulator[]): UpdateRow[] {
  return updates.flatMap((update) => {
    const build = emulators.find((e) => e.id === update.emulator);
    if (!build?.installed || build.install !== "appimage") return [];
    return [{ update, build, done: build.current?.version !== update.current }];
  });
}
