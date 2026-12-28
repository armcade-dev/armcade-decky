import { DialogButton, Focusable, ModalRoot, TextField } from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { FaBan, FaCheck, FaChevronRight, FaFolder, FaLevelUpAlt, FaStar, FaTv, FaUndo } from "react-icons/fa";
import * as cli from "./cli";
import type { CliError, PresetOption, SettingSpec } from "./cli";
import { Loading, WindowedRows } from "./common";
import { errorText, optionLabel, settingLabel, t } from "./i18n";
import { ROWS_PER_WINDOW } from "./listWindow";
import { Row } from "./Picker";
import { SEARCH_FROM } from "./places";
import { matchingPresets, OFF, presetFolder, presetGroups, presetName } from "./presets";

interface Props {
  emulator: string;
  game?: string; // a game's path: the presets recommended are its system's
  core?: string; // a frontend's core: those of the systems it runs
  spec: SettingSpec;
  unset: string; // the label of the row that unsets it
  chosen: string | null; // the page's own value; null: unset
  stored?: string; // the label of a value armcade has none for: shown chosen, it sets nothing
  names: Record<string, string>;
  onPick: (value: string | null) => void;
  closeModal?: () => void; // given by showModal
}

const oneLine: CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
// A section's heading, as the page's own: the recommended presets, then every folder.
const heading: CSSProperties = {
  padding: "16px 0 6px",
  fontSize: "0.85em",
  fontWeight: "bold",
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  opacity: 0.6,
};
const iconButton: CSSProperties = { minWidth: 0, width: "56px", padding: "10px 0", flexShrink: 0 };

// Chooses a setting's preset among the emulator's, thousands of them: none and the recommended ones at once, the
// rest by folder, as the file picker walks them.
export function PresetPicker({ emulator, game, core, spec, unset, chosen, stored, names, onPick, closeModal }: Props) {
  const [options, setOptions] = useState<PresetOption[] | CliError | undefined>();
  const [folder, setFolder] = useState<string | null>(null); // null at the top
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(ROWS_PER_WINDOW);
  const left = useRef<string | null>(null); // the folder just left, which takes the focus back
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    cli
      .configOptions(emulator, spec.key, game ?? null, core ?? null)
      .then((r) => setOptions(r.ok ? r.data.options : r.error));
  }, []);

  const error = options && "code" in options ? options : undefined;
  const all = options && !("code" in options) ? options : [];
  const { recommended, groups } = presetGroups(all);
  const inFolder = groups.find((g) => g.name === folder)?.presets ?? [];
  const found = matchingPresets(inFolder, query);

  const show = (next: string | null) => {
    left.current = folder;
    setQuery("");
    setLimit(ROWS_PER_WINDOW);
    setFolder(next);
  };
  const search = (text: string) => {
    setQuery(text);
    setLimit(ROWS_PER_WINDOW);
    if (list.current) list.current.scrollTop = 0;
  };
  const choose = (value: string | null) => {
    closeModal?.();
    onPick(value);
  };

  // The row pressed is gone after walking: the folder just left, or the first row, takes the pad's focus.
  useEffect(() => {
    if (!list.current) return;
    list.current.scrollTop = 0;
    const rows = [...list.current.querySelectorAll<HTMLElement>("[data-key]")];
    const row = folder === null ? rows.find((r) => r.dataset.key === `folder:${left.current}`) : undefined;
    (row ?? list.current).querySelector<HTMLElement>("button:not(:disabled)")?.focus();
  }, [folder]);

  const check = (value: string | null) => !stored && chosen === value && <FaCheck />;
  const preset = ({ value }: PresetOption, icon = <FaTv />) => (
    <Row
      icon={icon}
      name={presetName(value)}
      note={presetFolder(value)}
      end={check(value)}
      onClick={() => choose(value)}
    />
  );

  return (
    <ModalRoot closeModal={closeModal}>
      {/* B goes back to the folders; there it closes the dialog. Its height stays while walking them. */}
      <Focusable
        onCancelButton={folder === null ? closeModal : () => show(null)}
        style={{ display: "flex", flexDirection: "column", gap: "12px", height: "62vh" }}
      >
        <Focusable style={{ display: "flex", gap: "8px", alignItems: "center", minHeight: "44px", flexShrink: 0 }}>
          {folder !== null && (
            <DialogButton style={iconButton} onClick={() => show(null)}>
              <FaLevelUpAlt />
            </DialogButton>
          )}
          <div style={{ flex: 1, minWidth: 0, fontWeight: "bold", ...oneLine }}>{folder ?? settingLabel(spec.key)}</div>
        </Focusable>
        {inFolder.length > SEARCH_FROM && (
          <div style={{ flexShrink: 0 }}>
            <TextField
              {...({ placeholder: t("filter.search") } as object)}
              value={query}
              onChange={(e) => search(e.currentTarget.value)}
            />
          </div>
        )}
        <div ref={list} style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
          {folder === null ? (
            <Focusable key="top" style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <Row
                icon={<FaUndo />}
                name={unset}
                end={!stored && chosen === null && <FaCheck />}
                onClick={() => choose(null)}
              />
              <Row icon={<FaBan />} name={optionLabel(spec.key, OFF)} end={check(OFF)} onClick={() => choose(OFF)} />
              {stored && <Row icon={<FaTv />} name={stored} end={<FaCheck />} onClick={closeModal} />}
              {/* The chosen one, when it is in a folder below or no longer installed: pressing it changes nothing. */}
              {!stored && chosen && chosen !== OFF && options && !recommended.some((p) => p.value === chosen) && (
                <Row
                  icon={<FaTv />}
                  name={presetName(chosen)}
                  note={presetFolder(chosen)}
                  end={<FaCheck />}
                  onClick={closeModal}
                />
              )}
              {options === undefined && <Loading />}
              {error && <div style={{ padding: "12px" }}>{errorText(error, names)}</div>}
              {options && !error && all.length === 0 && (
                <div style={{ padding: "12px", opacity: 0.6 }}>{t("settings.no_presets")}</div>
              )}
              {recommended.length > 0 && <div style={heading}>{t("settings.recommended")}</div>}
              {recommended.map((p) => (
                <div key={p.value}>{preset(p, <FaStar />)}</div>
              ))}
              {recommended.length > 0 && <div style={heading}>{t("settings.all_presets")}</div>}
              {groups.map((g) =>
                g.name === "" ? (
                  g.presets.map((p) => <div key={p.value}>{preset(p)}</div>)
                ) : (
                  <div key={g.name} data-key={`folder:${g.name}`}>
                    <Row icon={<FaFolder />} name={g.name} end={<FaChevronRight />} onClick={() => show(g.name)} />
                  </div>
                ),
              )}
            </Focusable>
          ) : (
            <Focusable key={folder} style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
              <WindowedRows
                rows={found}
                limit={limit}
                onMore={() => setLimit((n) => n + ROWS_PER_WINDOW)}
                keyOf={(p) => p.value}
              >
                {(p) => preset(p)}
              </WindowedRows>
              {found.length === 0 && <div style={{ padding: "12px", opacity: 0.6 }}>{t("picker.no_match")}</div>}
            </Focusable>
          )}
        </div>
      </Focusable>
    </ModalRoot>
  );
}
