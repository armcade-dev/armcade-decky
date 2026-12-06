import { DialogButton, Focusable, ModalRoot, showModal, TextField } from "@decky/ui";
import type { FooterLegendProps } from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  FaCheckSquare,
  FaChevronRight,
  FaEject,
  FaFile,
  FaFolder,
  FaGamepad,
  FaHdd,
  FaLevelUpAlt,
  FaPlug,
  FaRegSquare,
  FaSdCard,
  FaUsb,
} from "react-icons/fa";
import * as cli from "./cli";
import { withJob } from "./jobs";
import type { CliError, Folder } from "./cli";
import { errorText, t } from "./i18n";
import { forgetLibrary } from "./library";
import type { Row as Entry } from "./places";
import {
  gameRows,
  isPlace,
  matching,
  Place,
  places,
  SEARCH_FROM,
  toSearch,
  toggle,
  trail,
  WINDOW,
  windowTo,
} from "./places";
import { sizeText } from "./size";

type Kind = "folder" | "file" | "games";

// What was chosen: a folder or a file; for games, the folder and what to search for games, the files and folders
// ticked in it or else the folder itself.
interface Picked {
  path: string;
  search: string[];
}

function pick(kind: Kind): Promise<Picked> {
  return new Promise((resolve, reject) => {
    showModal(<Picker kind={kind} onPick={resolve} onClosed={() => reject(new Error("closed"))} />);
  });
}

// Asks for a folder or a file, starting at the places games come from: internal storage, the cards and the USB
// disks, which are mounted and unmounted there. Rejects when closed without a choice. Decky's own picker is taller
// than a handheld's screen and knows nothing of disks left unmounted.
export const pickPath = async (kind: "folder" | "file") => (await pick(kind)).path;

// Asks for games: a folder shows the ones in it, listed by name alone, and its folders, to tick some or take the
// whole folder.
export const pickGames = () => pick("games");

export const placeIcon = { internal: <FaHdd />, card: <FaSdCard />, usb: <FaUsb /> };

interface Props {
  kind: Kind;
  onPick: (picked: Picked) => void;
  onClosed: () => void;
  closeModal?: () => void;
}

const dim = { opacity: 0.6 };
const oneLine: CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
const rowButton: CSSProperties = { display: "flex", alignItems: "center", gap: "12px", textAlign: "left" };
const iconButton: CSSProperties = { minWidth: 0, width: "56px", padding: "10px 0", flexShrink: 0 };

// A row of the list: an icon, a name on one line, something smaller under it and something at its right end.
// `actions`: what the pad's other buttons do on it.
export function Row(props: {
  icon: ReactNode;
  name: string;
  note?: string;
  end?: ReactNode;
  onClick?: () => void;
  actions?: FooterLegendProps;
}) {
  return (
    <DialogButton {...props.actions} style={rowButton} disabled={!props.onClick} onClick={props.onClick}>
      <span style={{ display: "flex", fontSize: "1.3em", ...dim }}>{props.icon}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <div style={oneLine}>{props.name}</div>
        {props.note && <div style={{ fontSize: "0.75em", fontWeight: "normal", ...dim }}>{props.note}</div>}
      </span>
      {props.end && <span style={{ display: "flex", ...dim }}>{props.end}</span>}
    </DialogButton>
  );
}

function Picker({ kind, onPick, onClosed, closeModal }: Props) {
  // null at the places.
  const [folder, setFolder] = useState<Folder | null>(null);
  const [rows, setRows] = useState<Entry[]>([]);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [all, setAll] = useState<Place[]>([]);
  const [error, setError] = useState<CliError | undefined>();
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(WINDOW);
  const [query, setQuery] = useState("");
  // The row to focus once a folder is drawn: the folder just left, going up; else the first.
  const focusAt = useRef(0);

  const loadPlaces = async () => {
    const [roots, volumes] = await Promise.all([cli.roots(), cli.volumes()]);
    setAll(
      places(
        roots.find((r) => !r.removable),
        volumes,
      ),
    );
  };
  const toPlaces = async () => {
    await loadPlaces();
    focusAt.current = Math.max(
      all.findIndex((p) => p.path !== undefined && p.path === folder?.path),
      0,
    );
    setFolder(null);
  };
  // `from`: the folder left, going up from it.
  const enter = async (path: string, from?: string) => {
    const [result, games] = await Promise.all([
      cli.browse(path, kind === "file"),
      kind === "games" ? withJob((job) => cli.gamesHere(job, path)) : undefined,
    ]);
    if (!result.ok) return setError(result.error);
    if (games && !games.ok) return setError(games.error);
    setError(undefined);
    setTicked(new Set());
    setQuery("");
    const next: Entry[] = games
      ? gameRows(result.data.entries, games.data.items ?? [])
      : result.data.entries.map((e) => ({ kind: e.dir ? "folder" : "file", name: e.name, path: e.path }));
    const at = Math.max(
      next.findIndex((r) => r.path === from),
      0,
    );
    focusAt.current = at;
    setLimit(windowTo(at));
    setRows(next);
    setFolder(result.data);
  };
  const tick = (path: string) => setTicked(toggle(ticked, path));
  // X ticks any row, game or folder, from the row or from the box at its right.
  const tickAction = (path: string): FooterLegendProps => ({
    onSecondaryButton: () => tick(path),
    onSecondaryActionDescription: t(ticked.has(path) ? "picker.unselect" : "picker.select"),
  });
  // Mounts or ejects a volume, staying at the places.
  const change = async (call: () => Promise<cli.Envelope<unknown>>) => {
    setBusy(true);
    const result = await call();
    setError(result.ok ? undefined : result.error);
    forgetLibrary(); // its games are found, or missing, from now on
    await loadPlaces();
    setBusy(false);
  };
  useEffect(() => {
    loadPlaces();
  }, []);

  const close = () => {
    onClosed();
    closeModal?.();
  };
  const choose = (path: string, search: string[] = [path]) => {
    onPick({ path, search });
    closeModal?.();
  };
  const up = () => (folder?.parent && !isPlace(folder.path, all) ? enter(folder.parent, folder.path) : toPlaces());
  const note = (p: Place) =>
    p.path === undefined
      ? t("storage.not_mounted")
      : p.free !== undefined
        ? t("import.free", { size: sizeText(p.free) })
        : undefined;

  // After walking to another folder the button pressed is gone: the folder just left, going up, or the first row
  // takes the pad's focus.
  const list = useRef<HTMLDivElement>(null);
  const items = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = items.current?.children[focusAt.current] ?? items.current;
    if (!focusAt.current && list.current) list.current.scrollTop = 0;
    row?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
  }, [folder]);
  // A folder may hold thousands of entries: a window of rows is drawn, and more each time the list's end comes into
  // view, as the focus goes down.
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!end.current) return;
    const seen = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setLimit((n) => n + WINDOW);
    });
    seen.observe(end.current);
    return () => seen.disconnect();
  });
  // A search narrows the folder's rows, from their top; what is ticked stays ticked while it is hidden.
  const search = (text: string) => {
    setQuery(text);
    setLimit(WINDOW);
    if (list.current) list.current.scrollTop = 0;
  };
  const found = matching(rows, query);
  const shown = found.slice(0, limit);

  // Every part keeps its height whatever is shown, so the dialog does not change size while walking folders.
  return (
    <ModalRoot closeModal={close}>
      {/* B goes up a folder; at the places it closes the dialog. */}
      <Focusable
        onCancelButton={folder ? up : close}
        style={{ display: "flex", flexDirection: "column", gap: "12px", height: "62vh" }}
      >
        <Focusable
          flow-children="horizontal"
          style={{ display: "flex", gap: "8px", alignItems: "center", minHeight: "44px", flexShrink: 0 }}
        >
          {folder && (
            <DialogButton style={iconButton} onClick={up}>
              <FaLevelUpAlt />
            </DialogButton>
          )}
          {/* A long trail is cut at its start: its end is what tells folders apart. */}
          <div style={{ flex: 1, minWidth: 0, fontWeight: "bold", direction: "rtl", textAlign: "left", ...oneLine }}>
            <bdi>{folder ? trail(folder.path, all, t("import.internal")) : t("picker.places")}</bdi>
          </div>
          {folder && kind !== "file" && (
            <DialogButton
              style={{ width: "auto", minWidth: 0, flexShrink: 0 }}
              onClick={() => choose(folder.path, toSearch(folder.path, rows, ticked))}
            >
              {/* Taking a folder of games adds every game in it: the button says so. What is ticked is counted
                  alike, games and folders: a folder's games are not known yet. */}
              {ticked.size === 0
                ? t(kind === "games" ? "picker.add_all" : "picker.use")
                : t("picker.add_selected", { count: ticked.size })}
            </DialogButton>
          )}
        </Focusable>
        {/* A long folder is searched by name, as the Games list is: scrolling to a game among thousands takes long. */}
        {folder && rows.length > SEARCH_FROM && (
          <div style={{ flexShrink: 0 }}>
            <TextField
              {...({ placeholder: t("filter.search") } as object)}
              value={query}
              onChange={(e) => search(e.currentTarget.value)}
            />
          </div>
        )}
        <div ref={list} style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
          <Focusable ref={items} style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            {folder === null &&
              all.map((p) => (
                <Focusable key={p.device ?? p.path} flow-children="horizontal" style={{ display: "flex", gap: "4px" }}>
                  <Row
                    icon={placeIcon[p.kind]}
                    name={p.name || t("import.internal")}
                    note={note(p)}
                    end={p.path !== undefined && <FaChevronRight />}
                    onClick={p.path !== undefined ? () => enter(p.path!) : undefined}
                  />
                  {/* Internal storage keeps the button's room, so every row ends at the same place. */}
                  {!p.device && <div style={iconButton} />}
                  {p.device && p.path === undefined && (
                    <DialogButton
                      style={iconButton}
                      disabled={busy}
                      onClick={() => change(() => cli.volumeMount(p.device!))}
                    >
                      <FaPlug />
                    </DialogButton>
                  )}
                  {p.device && p.path !== undefined && (
                    <DialogButton
                      style={iconButton}
                      disabled={busy}
                      onClick={() => change(() => cli.volumeUnmount(p.device!))}
                    >
                      <FaEject />
                    </DialogButton>
                  )}
                </Focusable>
              ))}
            {folder &&
              shown.map((r) =>
                kind === "games" && r.kind !== "file" ? (
                  // Games and folders tick alike, with X or the box at their right. A opens a folder; a game, which
                  // cannot be opened, it ticks.
                  <Focusable key={r.path} flow-children="horizontal" style={{ display: "flex", gap: "4px" }}>
                    {r.kind === "game" ? (
                      <Row
                        icon={<FaGamepad />}
                        name={r.name}
                        note={r.file}
                        onClick={() => tick(r.path)}
                        actions={tickAction(r.path)}
                      />
                    ) : (
                      <Row
                        icon={<FaFolder />}
                        name={r.name}
                        end={<FaChevronRight />}
                        onClick={() => enter(r.path)}
                        actions={tickAction(r.path)}
                      />
                    )}
                    <DialogButton style={iconButton} onClick={() => tick(r.path)} {...tickAction(r.path)}>
                      {ticked.has(r.path) ? <FaCheckSquare /> : <FaRegSquare />}
                    </DialogButton>
                  </Focusable>
                ) : (
                  <Row
                    key={r.path}
                    icon={r.kind === "folder" ? <FaFolder /> : <FaFile />}
                    name={r.name}
                    end={r.kind === "folder" && <FaChevronRight />}
                    onClick={() => (r.kind === "folder" ? enter(r.path) : choose(r.path))}
                  />
                ),
              )}
            {folder && found.length === 0 && (
              <div style={{ padding: "12px", ...dim }}>{t(rows.length === 0 ? "picker.empty" : "picker.no_match")}</div>
            )}
          </Focusable>
          {folder && found.length > limit && <div ref={end} style={{ height: "1px" }} />}
        </div>
        {error && <div style={{ flexShrink: 0, fontSize: "0.85em", ...oneLine }}>{errorText(error)}</div>}
      </Focusable>
    </ModalRoot>
  );
}
