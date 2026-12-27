import {
  ConfirmModal,
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  Field,
  Focusable,
  GamepadEvent,
  Menu,
  MenuItem,
  ModalRoot,
  Navigation,
  showContextMenu,
  showModal,
  SteamSpinner,
  TextField,
} from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { FaCheckSquare, FaEyeSlash, FaPlus, FaRegSquare, FaTrophy } from "react-icons/fa";
import * as cli from "./cli";
import { Loading, tappable, WindowedRows } from "./common";
import { ROWS_PER_WINDOW, windowTo } from "./listWindow";
import type { Emulator } from "./cli";
import { namesOf } from "./emulators";
import { Cover, PlatformIcon, ToneIcon } from "./icons";
import { sameEntries } from "./discSets";
import { errorText, nameOf, t, tn } from "./i18n";
import { useImportActivity } from "./Import";
import { filtered, hasOwn, platformCounts, problemsOf } from "./filter";
import type { Filter, LibraryGame } from "./filter";
import { forgetLibrary, readLibrary, removeGames, setGroupDiscs, useLibrary, useRaLibrary } from "./library";
import { ADD_ROUTE, gameRoute, takeGamesOf } from "./navigation";
import { inPlatformOrder, platformShortName } from "./platforms";
import { raMark } from "./raView";
import { canHide, setHidden } from "./steam";
import type { Shortcut } from "./steam";
import { createStore } from "./store";
import { stepTab, Tabs } from "./Tabs";
import type { Tab } from "./Tabs";
import { useStore } from "./useStore";

// What the list shows, kept while the plugin is loaded: coming back from a game's page finds the same games.
const gamesFilter = createStore<Filter>({ query: "" });
// The game whose page was opened from the list, and its place in it: back from that page (returnTo), the list is
// drawn down to it and the focus put on it, whatever Steam restores (nothing, on a touch screen).
const gameLeft = createStore<{ appid: number; at: number } | undefined>(undefined);

// The tab of the games something stops, among the platforms' own: no platform has this id.
const PROBLEMS = "problems";

function base(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

const oneLine: CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
const auto: CSSProperties = { width: "auto", minWidth: 0, flexShrink: 0 };

// A game's row: what stands for it at the left, its name and one or two smaller lines.
function GameLabel(props: {
  lead: ReactNode;
  name: string;
  notes: ReactNode[];
  onLongPress?: (target: EventTarget) => void;
}) {
  return (
    <div
      style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}
      onContextMenu={(e) => {
        e.preventDefault();
        props.onLongPress?.(e.currentTarget);
      }}
    >
      <div style={{ flexShrink: 0, width: "44px", display: "flex", justifyContent: "center", fontSize: "1.4em" }}>
        {props.lead}
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={oneLine}>{props.name}</div>
        {props.notes.map((note, i) => (
          <div key={i} style={{ ...oneLine, fontSize: "0.75em", fontWeight: "normal", opacity: 0.7 }}>
            {note}
          </div>
        ))}
      </div>
    </div>
  );
}

// The discs' entries being asked about: one question, however often the library is read meanwhile.
let askingSpare = false;

// Entries left on the discs of games now shown as one: removing them loses their playtime, so it is asked. Kept,
// every disc stays a game of its own: the setting goes off. Dismissed, it is asked again when the page is next opened.
function SpareModal({ count, closeModal }: { count: number; closeModal?: () => void }) {
  // The entries there when it is answered, not when it was asked.
  const remove = async () => {
    const library = await readLibrary();
    if (!("code" in library)) removeGames(library.spare.map((s) => s.appid));
  };
  const answer = (act?: () => void) => () => {
    askingSpare = false;
    act?.();
  };
  return (
    <ConfirmModal
      strTitle={t("discs.spare_title")}
      strDescription={tn("discs.spare_text", count)}
      strOKButtonText={t("discs.spare_remove")}
      strMiddleButtonText={t("discs.spare_keep")}
      bDestructiveWarning
      closeModal={closeModal}
      onOK={answer(remove)}
      onMiddleButton={answer(() => {
        setGroupDiscs(false);
        closeModal?.();
      })}
      onCancel={answer()}
    />
  );
}

function askSpare(spare: Shortcut[]) {
  if (askingSpare) return;
  askingSpare = true;
  showModal(<SpareModal count={spare.length} />);
}

// Games: the ones in Steam, to manage. Not a library to play from: Steam's is. Bringing games in has a page of
// its own.
export function GamesPage({ returnTo }: { returnTo?: number }) {
  const library = useLibrary();
  const ra = useRaLibrary();
  const activity = useImportActivity();
  const filter = useStore(gamesFilter);
  const [back] = useState(() => (gameLeft.get()?.appid === returnTo ? gameLeft.get() : undefined));
  const [limit, setLimit] = useState(() => windowTo(back?.at ?? 0));
  const focusBack = useRef(back?.appid);
  const [selected, setSelected] = useState<Set<number> | undefined>(); // undefined: not selecting
  const spare = library && !("code" in library) ? library.spare : undefined;
  // Asked once while the page is open: the library is read again behind the question, and gives the same entries.
  const asked = useRef<Shortcut[]>([]);
  useEffect(() => {
    if (!spare?.length || sameEntries(asked.current, spare)) return;
    asked.current = spare;
    askSpare(spare);
  }, [spare]);

  // A platform's "See games" opens this page on its tab.
  useEffect(() => {
    const system = takeGamesOf();
    if (system) gamesFilter.set({ ...gamesFilter.get(), system, problems: false });
  }, []);

  // The row in focus goes away with its tab, and Steam would send the focus off to the sidebar: after a move with
  // the bumpers the new tab's first game takes it.
  const list = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    list.current?.querySelector<HTMLElement>("[tabindex]")?.focus();
  }, [filter.system, filter.problems]);
  useEffect(() => gameLeft.set(undefined), []);
  // Back from a game's page, its row takes the focus once the library is read, and drawn with it. One not drawn at
  // its place (gone, games added before it meanwhile, no list) leaves the focus to Steam, and is not taken later.
  useEffect(() => {
    if (focusBack.current === undefined || library === undefined) return;
    const row = list.current?.querySelector(`[data-key="${focusBack.current}"]`);
    focusBack.current = undefined;
    row?.querySelector<HTMLElement>("[tabindex]")?.focus();
  });

  const add = () => Navigation.Navigate(ADD_ROUTE);
  const addButton = (
    <DialogButton style={{ ...auto, display: "flex", alignItems: "center", gap: "8px" }} onClick={add}>
      <FaPlus />
      {t("add.title")}
    </DialogButton>
  );
  // An import goes on after its page is left: it is found again from here.
  const banner = activity && <Field focusable label={activity} {...tappable} onActivate={add} />;

  if (library === undefined || "code" in library || library.games.length === 0) {
    return (
      <>
        <Focusable style={{ display: "flex", marginBottom: "8px" }}>{addButton}</Focusable>
        {banner}
        {library === undefined && <Loading />}
        {library && <Field focusable description={"code" in library ? errorText(library) : t("games.none")} />}
      </>
    );
  }

  const names = namesOf(library.emulators);
  const systems = inPlatformOrder([...new Set(library.emulators.flatMap((e) => e.systems))]);
  const platforms = platformCounts(library.games, systems);
  const stopped = library.games.filter((g) => problemsOf(g).length > 0).length;
  // A tab whose last game went away is no tab: back to every game.
  const problems = !!filter.problems && stopped > 0;
  const system = !problems && platforms.some(([s]) => s === filter.system) ? filter.system : undefined;
  const tab = problems ? PROBLEMS : system;
  const problemsLabel = (
    <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
      <ToneIcon tone="warn" />
      {t("games.to_fix")}
    </span>
  );
  // The games something stops have a tab of their own, there only while there are some.
  const tabs: Tab[] = [
    { label: t("games.all"), count: library.games.length },
    ...platforms.map(([s, count]) => ({ id: s, label: platformShortName(s), count })),
    ...(stopped > 0 ? [{ id: PROBLEMS, label: problemsLabel, count: stopped }] : []),
  ];
  const games = filtered(library.games, { query: filter.query, system, problems });
  const change = (next: Partial<Filter>) => {
    gamesFilter.set({ ...filter, ...next });
    setLimit(ROWS_PER_WINDOW);
  };
  const openTab = (id?: string) =>
    change(id === PROBLEMS ? { system: undefined, problems: true } : { system: id, problems: false });
  const bumpers = (e: GamepadEvent) => {
    const next = stepTab(tabs, tab, e);
    if (!next) return;
    // From the search or a button the focus has no reason to move: they stay where they are.
    // (The page is drawn in Steam's window, whose document is not this code's.)
    refocus.current = !!list.current?.contains(list.current.ownerDocument.activeElement);
    openTab(next.id);
  };

  const hide = (list: LibraryGame[], hidden: boolean) => {
    setHidden(
      list.map((g) => g.shortcut.appid),
      hidden,
    );
    forgetLibrary();
  };
  const toggle = (appid: number) => {
    const next = new Set(selected);
    if (!next.delete(appid)) next.add(appid);
    setSelected(next);
  };
  const picked = selected ? library.games.filter((g) => selected.has(g.shortcut.appid)) : [];
  const actions = () =>
    showModal(
      <BulkActions games={picked} emulators={library.emulators} hide={hide} done={() => setSelected(undefined)} />,
    );
  // A game's page, from its row (at: its place in the list).
  const open = (g: LibraryGame, at: number) => {
    gameLeft.set({ appid: g.shortcut.appid, at });
    Navigation.Navigate(gameRoute(g.shortcut.appid));
  };
  // A game's own menu, as Steam gives every game one: on the Menu button, or a long press on a touch screen. What
  // can be done to a game is there, and not on a button each: the footer has room for few hints.
  const menu = (g: LibraryGame, at: number, target?: EventTarget | null) =>
    showContextMenu(
      <Menu label={g.shortcut.name}>
        <MenuItem onClick={() => open(g, at)}>{t("games.open")}</MenuItem>
        {canHide() && (
          <MenuItem onClick={() => hide([g], !g.hidden)}>{t(g.hidden ? "games.show" : "games.hide")}</MenuItem>
        )}
        <MenuItem onClick={() => setSelected(new Set([g.shortcut.appid]))}>{t("games.select")}</MenuItem>
      </Menu>,
      target ?? undefined,
    );

  // Search and adding games stay above the tabs, as in Steam's library; selecting takes their place.
  const bar = (
    <Focusable>
      {selected ? (
        <Focusable
          flow-children="horizontal"
          style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "8px" }}
        >
          <div style={{ flex: 1, fontWeight: "bold" }}>{t("games.selected", { count: selected.size })}</div>
          <DialogButton style={auto} onClick={() => setSelected(new Set(games.map((g) => g.shortcut.appid)))}>
            {t("games.select_all", { count: games.length })}
          </DialogButton>
          <DialogButton style={auto} disabled={selected.size === 0} onClick={actions}>
            {t("games.actions")}
          </DialogButton>
          <DialogButton style={auto} onClick={() => setSelected(undefined)}>
            {t("import.finish")}
          </DialogButton>
        </Focusable>
      ) : (
        <Focusable
          flow-children="horizontal"
          style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "8px" }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <TextField
              {...({ placeholder: t("filter.search") } as object)}
              value={filter.query}
              onChange={(e) => change({ query: e.currentTarget.value })}
            />
          </div>
          {addButton}
        </Focusable>
      )}
      {banner}
    </Focusable>
  );
  const content = (
    <div ref={list}>
      {games.length === 0 && <Field focusable description={t("games.no_match")} />}
      <WindowedRows
        rows={games}
        limit={limit}
        onMore={() => setLimit((n) => n + ROWS_PER_WINDOW)}
        keyOf={(g) => g.shortcut.appid}
      >
        {(g, at) => {
          const { appid, name } = g.shortcut;
          const problems = problemsOf(g);
          const state = [...(hasOwn(g) ? [t("games.own")] : []), ...problems.map((p) => errorText(p, names))];
          // Inside a platform's tab its name on every row says nothing.
          const file = `${g.game && !system ? nameOf("system", g.game.system) + " · " : ""}${base(g.shortcut.path)}`;
          const notes: ReactNode[] = [file, ...(state.length ? [state.join(" · ")] : [])];
          // What sets a game apart is seen down the list at a glance: its achievements (unlocked of all, or all when
          // signed out), hidden in Steam, something stops it.
          const trophy = raMark(ra?.get(g.shortcut.path));
          const marks = (trophy || g.hidden || problems.length > 0) && (
            <span style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              {trophy && (
                <span style={{ display: "flex", alignItems: "center", gap: "6px", opacity: 0.6 }}>
                  <FaTrophy />
                  {trophy.unlocked === undefined ? trophy.total : `${trophy.unlocked}/${trophy.total}`}
                </span>
              )}
              {g.hidden && <FaEyeSlash title={t("games.hidden")} style={{ opacity: 0.6 }} />}
              {problems.length > 0 && <ToneIcon tone="warn" />}
            </span>
          );
          if (selected) {
            const lead = selected.has(appid) ? <FaCheckSquare /> : <FaRegSquare />;
            return (
              <Field
                focusable
                label={<GameLabel lead={lead} name={name} notes={notes} />}
                {...tappable}
                onActivate={() => toggle(appid)}
                onOptionsButton={selected.size > 0 ? actions : undefined}
                onOptionsActionDescription={t("games.actions")}
              >
                {marks}
              </Field>
            );
          }
          const icon = g.game ? <PlatformIcon system={g.game.system} /> : null;
          const lead = <Cover appid={appid} fallback={icon} />;
          return (
            <Field
              focusable
              label={<GameLabel lead={lead} name={name} notes={notes} onLongPress={(target) => menu(g, at, target)} />}
              {...tappable}
              onActivate={() => open(g, at)}
              onMenuButton={(e) => menu(g, at, e.currentTarget)}
              onMenuActionDescription={t("games.menu")}
            >
              {marks}
            </Field>
          );
        }}
      </WindowedRows>
    </div>
  );
  return (
    <Focusable onButtonDown={bumpers}>
      {bar}
      <Tabs tabs={tabs} active={tab} onChange={openTab} />
      {content}
    </Focusable>
  );
}

interface BulkProps {
  games: LibraryGame[];
  emulators: Emulator[];
  hide: (games: LibraryGame[], hidden: boolean) => void;
  done: () => void;
  closeModal?: () => void;
}

// What can be done to several games at once. Choosing an emulator needs them to be of one platform that has more
// than one.
function BulkActions({ games, emulators, hide, done, closeModal }: BulkProps) {
  const [busy, setBusy] = useState(false);
  const finish = () => {
    done();
    closeModal?.();
  };
  const allHidden = games.every((g) => g.hidden);
  const system = games.every((g) => g.game && g.game.system === games[0].game?.system)
    ? games[0].game?.system
    : undefined;
  const choices = system ? emulators.filter((e) => e.systems.includes(system)) : [];

  const remove = () =>
    showModal(
      <ConfirmModal
        strTitle={tn("library.remove_games", games.length)}
        strDescription={t("library.remove_text")}
        strOKButtonText={t("library.remove")}
        bDestructiveWarning
        onOK={() => {
          removeGames(games.map((g) => g.shortcut.appid));
          finish();
        }}
      />,
    );
  // One CLI call per game: a choice is the user's, made for a handful of games.
  const use = async (emulator: string | null) => {
    setBusy(true);
    for (const g of games) await cli.gamesUse(g.shortcut.path, emulator);
    forgetLibrary();
    finish();
  };
  const button = { style: { marginBottom: "4px" }, disabled: busy };

  return (
    <ModalRoot closeModal={closeModal}>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("games.selected", { count: games.length })}</DialogControlsSectionHeader>
        {busy && <SteamSpinner />}
        {canHide() && (
          <DialogButton
            {...button}
            onClick={() => {
              hide(games, !allHidden);
              finish();
            }}
          >
            {t(allHidden ? "games.show" : "games.hide")}
          </DialogButton>
        )}
        <DialogButton {...button} onClick={remove}>
          {t("game.remove")}
        </DialogButton>
      </DialogControlsSection>
      {choices.length > 1 && (
        <DialogControlsSection>
          <DialogControlsSectionHeader>{t("game.emulator_help")}</DialogControlsSectionHeader>
          <DialogButton {...button} onClick={() => use(null)}>
            {t("game.system_emulator")}
          </DialogButton>
          {choices.map((e) => (
            <DialogButton key={e.id} {...button} onClick={() => use(e.id)}>
              {e.installed ? e.name : `${e.name} · ${t("system.not_installed")}`}
            </DialogButton>
          ))}
        </DialogControlsSection>
      )}
    </ModalRoot>
  );
}
