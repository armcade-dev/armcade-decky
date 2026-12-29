import { DialogButton, DialogControlsSectionHeader, Field, Focusable } from "@decky/ui";
import type { ReactNode } from "react";
import { FaCheckSquare, FaRegSquare } from "react-icons/fa";
import * as cli from "./cli";
import type { Root } from "./cli";
import { type Extra, type GameExtras, nameClash, type Offer, updateVersion, usable } from "./extras";
import { errorText, t, tn } from "./i18n";
import { libraryRoots, needed, updatesDest } from "./install";
import { withJob, withProgress } from "./jobs";
import { Row } from "./Picker";
import { sizeText } from "./size";

// Reviewing and copying updates and DLC, shared by a platform's page and the import.

// The emulator setting that names the folder its updates and DLC are read from.
export const UPDATES_DIR = "updates.dir";

// Where this platform's updates are read from and where Armcade copies them.
export interface Place {
  emulator: string;
  setting: string; // the folder set, "" when none
  dest: { dir: string; set: boolean };
  free?: number;
}

export async function findPlace(system: string, gamePaths: string[]): Promise<Place | string> {
  const systems = await cli.systemsList();
  if (!systems.ok) return errorText(systems.error);
  const emulator = systems.data.systems.find((s) => s.system === system)?.emulator;
  if (!emulator) return errorText({ code: "emulator_unsupported", params: { system }, message: "" });
  const specs = await cli.configSpecs(emulator, null, null);
  if (!specs.ok) return errorText(specs.error);
  const setting = specs.data.settings.find((s) => s.key === UPDATES_DIR)?.value ?? "";
  const writable: Root[] = await cli.roots();
  const library = libraryRoots(writable, await cli.volumes());
  const dest = updatesDest(system, setting, writable, library, gamePaths);
  const root = [...writable].sort((a, b) => b.path.length - a.path.length).find((r) => dest.dir.startsWith(r.path));
  return { emulator, setting, dest, free: root?.free };
}

// The updates and DLC in a folder, subfolders too.
export const listExtras = (dir: string) => withJob((job) => cli.gamesExtras(job, dir));

// Where a copy is: the extra being copied (the done-th of total), how far it is (0–1), and its job, to cancel it.
export interface Copying {
  done: number;
  total: number;
  extra: Extra;
  progress: number;
  job: string;
}

// Copies the offers to where the emulator reads them, one at a time, then points the emulator at that folder when it
// must be. A cancel stops the rest; one already there counts as no failure, unless only its name is.
export async function copyExtras(
  offers: Offer[],
  place: Place,
  onCopy: (at: Copying) => void,
): Promise<{ copied: number; failed: string[] }> {
  const failed: string[] = [];
  let copied = 0;
  for (const [i, { extra }] of offers.entries()) {
    let running = "";
    const at = { done: i, total: offers.length, extra };
    const result = await withProgress(
      (job) => {
        running = job;
        onCopy({ ...at, progress: 0, job });
        return cli.gamesCopy(job, extra.path, place.dest.dir);
      },
      (progress) => onCopy({ ...at, progress, job: running }),
    );
    if (result.ok) copied++;
    else if (result.error.code === "cancelled") break;
    else if (result.error.code !== "already_exists" || nameClash(extra)) failed.push(errorText(result.error));
  }
  if (copied > 0 && place.dest.set) {
    const set = await cli.configSet(place.emulator, UPDATES_DIR, place.dest.dir, null, null);
    if (!set.ok) failed.push(errorText(set.error));
  }
  return { copied, failed };
}

interface ReviewProps {
  games: GameExtras[];
  picked: Set<string>; // the paths ticked
  onPick: (picked: Set<string>) => void;
  place: Place;
  copy: (offers: Offer[]) => void;
  children?: ReactNode; // below the rows: the page's other buttons
}

// The updates and DLC found, by game, to tick the ones to copy. X copies from any row, Y ticks or unticks them all.
export function ExtrasReview({ games, picked, onPick, place, copy, children }: ReviewProps) {
  const offers = games.flatMap((g) => g.offers);
  const fresh = offers.filter((o) => !o.present && usable(o.extra));
  const chosen = fresh.filter((o) => picked.has(o.extra.path));
  const size = needed(chosen.map((o) => o.extra));
  const tooBig = place.free !== undefined && size > place.free;
  const ready = chosen.length > 0 && !tooBig;
  const where = place.setting ? place.dest.dir : t("extras.folder_new", { dir: place.dest.dir });
  const toggle = (path: string) => {
    const next = new Set(picked);
    if (!next.delete(path)) next.add(path);
    onPick(next);
  };
  const toggleAll = () => onPick(new Set(chosen.length === fresh.length ? [] : fresh.map((o) => o.extra.path)));
  const go = () => copy(chosen);
  const action = tn("extras.copy", chosen.length);
  return (
    <Focusable
      onOptionsButton={toggleAll}
      onOptionsActionDescription={t("import.toggle_all")}
      onSecondaryButton={ready ? go : undefined}
      onSecondaryActionDescription={ready ? action : undefined}
    >
      <Field
        label={t("import.selected", { count: chosen.length, total: fresh.length, size: sizeText(size) })}
        description={
          tooBig
            ? t("extras.no_space", { size: sizeText(size), free: sizeText(place.free ?? 0) })
            : t("extras.to", { dir: where })
        }
      >
        <DialogButton disabled={!ready} onClick={go}>
          {action}
        </DialogButton>
      </Field>
      {games.map((game) => (
        <Focusable key={game.identity}>
          <DialogControlsSectionHeader>{game.title}</DialogControlsSectionHeader>
          {game.offers.map(({ extra, present }) => (
            <Row
              key={extra.path}
              icon={present || picked.has(extra.path) ? <FaCheckSquare /> : <FaRegSquare />}
              name={
                extra.kind === "update" ? t("extras.update", { version: updateVersion(extra) }).trim() : t("extras.dlc")
              }
              note={[
                extra.path.slice(extra.path.lastIndexOf("/") + 1),
                present && t("extras.present"),
                ...(extra.problems ?? []).map((p) => errorText(p)),
              ]
                .filter(Boolean)
                .join(" · ")}
              end={sizeText(extra.size)}
              onClick={present || !usable(extra) ? undefined : () => toggle(extra.path)}
            />
          ))}
        </Focusable>
      ))}
      {children}
    </Focusable>
  );
}
