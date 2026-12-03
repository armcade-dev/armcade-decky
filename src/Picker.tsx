import { DialogButton, Focusable, ModalRoot, showModal } from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  FaChevronRight,
  FaEject,
  FaFile,
  FaFolder,
  FaHdd,
  FaLevelUpAlt,
  FaPlug,
  FaSdCard,
  FaUsb,
} from "react-icons/fa";
import * as cli from "./cli";
import type { CliError, Folder } from "./cli";
import { errorText, t } from "./i18n";
import { forgetLibrary } from "./library";
import { isPlace, Place, places, trail } from "./places";
import { sizeText } from "./size";

type Kind = "folder" | "file";

// Asks for a folder or a file, starting at `start` when it can be read, else at the places games come from:
// internal storage, the cards and the USB disks, which are mounted and ejected there. Rejects when closed without
// a choice. Decky's own picker is taller than a handheld's screen and knows nothing of disks left unmounted.
export function pickPath(kind: Kind, start?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    showModal(<Picker kind={kind} start={start} onPick={resolve} onClosed={() => reject(new Error("closed"))} />);
  });
}

export const placeIcon = { internal: <FaHdd />, card: <FaSdCard />, usb: <FaUsb /> };

interface Props {
  kind: Kind;
  start?: string;
  onPick: (path: string) => void;
  onClosed: () => void;
  closeModal?: () => void;
}

const dim = { opacity: 0.6 };
const oneLine: CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
const rowButton: CSSProperties = { display: "flex", alignItems: "center", gap: "12px", textAlign: "left" };
const iconButton: CSSProperties = { minWidth: 0, width: "56px", padding: "10px 0", flexShrink: 0 };

// A row of the list: an icon, a name on one line, something smaller under it and something at its right end.
function Row(props: { icon: ReactNode; name: string; note?: string; end?: ReactNode; onClick?: () => void }) {
  return (
    <DialogButton style={rowButton} disabled={!props.onClick} onClick={props.onClick}>
      <span style={{ display: "flex", fontSize: "1.3em", ...dim }}>{props.icon}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <div style={oneLine}>{props.name}</div>
        {props.note && <div style={{ fontSize: "0.75em", fontWeight: "normal", ...dim }}>{props.note}</div>}
      </span>
      {props.end && <span style={{ display: "flex", ...dim }}>{props.end}</span>}
    </DialogButton>
  );
}

function Picker({ kind, start, onPick, onClosed, closeModal }: Props) {
  // undefined while the first folder loads, null at the places.
  const [folder, setFolder] = useState<Folder | null | undefined>();
  const [all, setAll] = useState<Place[]>([]);
  const [error, setError] = useState<CliError | undefined>();
  const [busy, setBusy] = useState(false);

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
    setFolder(null);
  };
  const enter = async (path: string) => {
    const result = await cli.browse(path, kind === "file");
    if (!result.ok) return setError(result.error);
    setError(undefined);
    setFolder(result.data);
  };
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
    (async () => {
      await loadPlaces();
      const result = start ? await cli.browse(start, kind === "file") : undefined;
      setFolder(result?.ok ? result.data : null);
    })();
  }, []);

  const close = () => {
    onClosed();
    closeModal?.();
  };
  const choose = (path: string) => {
    onPick(path);
    closeModal?.();
  };
  const up = () => (folder?.parent && !isPlace(folder.path, all) ? enter(folder.parent) : toPlaces());
  const note = (p: Place) =>
    p.path === undefined
      ? t("storage.not_mounted")
      : p.free !== undefined
        ? t("import.free", { size: sizeText(p.free) })
        : undefined;

  // After walking to another folder the button pressed is gone: the first row takes the pad's focus.
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
  }, [folder]);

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
          {folder && kind === "folder" && (
            <DialogButton style={{ width: "auto", minWidth: 0, flexShrink: 0 }} onClick={() => choose(folder.path)}>
              {t("picker.use")}
            </DialogButton>
          )}
        </Focusable>
        <div ref={list} style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
          <Focusable style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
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
                      onClick={() => change(() => cli.volumeEject(p.device!))}
                    >
                      <FaEject />
                    </DialogButton>
                  )}
                </Focusable>
              ))}
            {folder?.entries.map((e) => (
              <Row
                key={e.path}
                icon={e.dir ? <FaFolder /> : <FaFile />}
                name={e.name}
                end={e.dir && <FaChevronRight />}
                onClick={() => (e.dir ? enter(e.path) : choose(e.path))}
              />
            ))}
            {folder?.entries.length === 0 && <div style={{ padding: "12px", ...dim }}>{t("picker.empty")}</div>}
          </Focusable>
        </div>
        {error && <div style={{ flexShrink: 0, fontSize: "0.85em", ...oneLine }}>{errorText(error)}</div>}
      </Focusable>
    </ModalRoot>
  );
}
