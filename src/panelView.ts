// What the quick access panel shows, from what is known. Pure, so it is tested without React.
import type { CliError } from "./cli";
import type { Library } from "./filter";
import type { Summary } from "./problems";
import type { Status } from "./status";
import type { UpdateRow } from "./updateRows";

interface Known {
  playing: boolean; // a game or an emulator of Armcade's runs: nothing but what it allows is offered
  importing: boolean;
  status?: Status;
  library?: Library | CliError;
  problems?: Summary;
  updates: UpdateRow[];
  underWay: ReadonlySet<string>; // the builds being updated
  kept: ReadonlySet<string>; // the ones that were while the panel was open: a row does not go away as it is cancelled
}

export interface PanelView {
  loaded: boolean;
  failure?: CliError; // Armcade itself does not work
  first: boolean; // there are no games yet: adding them comes first
  offersAdd: boolean;
  stopped?: Summary;
  rows: UpdateRow[];
  later: number; // updates for when the game is over
}

export function panelView(known: Known): PanelView {
  const { playing, importing, status, library, problems, updates, underWay, kept } = known;
  const failure = status && !status.ok ? status.error : library && "code" in library ? library : undefined;
  const games = library && !("code" in library) ? library.games : undefined;
  const loaded = !!failure || (!!status && !!games);
  const on = (set: ReadonlySet<string>) => (row: UpdateRow) => row.done || set.has(row.build.id);
  return {
    loaded,
    failure,
    first: loaded && games?.length === 0,
    offersAdd: !playing || importing,
    stopped: !playing && !failure && problems?.count ? problems : undefined,
    rows: playing ? updates.filter((row) => on(underWay)(row) || on(kept)(row)) : updates,
    later: playing ? updates.filter((row) => !on(underWay)(row)).length : 0,
  };
}
