import {
  ConfirmModal,
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  Field,
  Focusable,
  GamepadButton,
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
import { FaCheckSquare, FaEyeSlash, FaPlus, FaRegSquare } from "react-icons/fa";
import * as cli from "./cli";
import { Loading } from "./common";
import type { Emulator } from "./cli";
import { namesOf } from "./emulators";
import { Cover, PlatformIcon, ToneIcon } from "./icons";
import { errorText, nameOf, shortName, t, tn } from "./i18n";
import { useImportActivity } from "./Import";
import { filtered, hasOwn, platformCounts, problemsOf } from "./filter";
import type { Filter, LibraryGame } from "./filter";
import { forgetLibrary, removeGames, useLibrary } from "./library";
import { ADD_ROUTE, gameRoute, takeGamesOf } from "./navigation";
import { inPlatformOrder } from "./platformOrder";
import { canHide, setHidden } from "./steam";
import { createStore } from "./store";
import { useStore } from "./useStore";

// Rows drawn at first, and added each time the list's end comes into view: a library has thousands of games.
const WINDOW = 60;

// What the list shows, kept while the plugin is loaded: coming back from a game's page finds the same games.
const gamesFilter = createStore<Filter>({ query: "" });

// The tab of the games something stops, among the platforms' own: no platform has this id.
const PROBLEMS = "problems";

function base(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

const oneLine: CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
const auto: CSSProperties = { width: "auto", minWidth: 0, flexShrink: 0 };

const glyph: CSSProperties = {
  flexShrink: 0,
  padding: "2px 7px",
  borderRadius: "4px",
  background: "#fff",
  color: "#0e141b",
  fontSize: "0.8em",
  fontWeight: "bold",
};

interface Tab {
  id?: string; // a platform, PROBLEMS, or nothing for every game
  label: ReactNode;
  count: number;
}

// The platforms that have games, as Steam's library shows its own tabs: moved between with L1 and R1 wherever the
// focus is on the page, or by touch. Steam's own component takes the bumpers only while the focus is inside it.
function PlatformTabs(props: { tabs: Tab[]; active?: string; onChange: (id?: string) => void }) {
  const current = useRef<HTMLDivElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [props.active]);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "12px", margin: "4px 0 12px" }}>
      <div style={glyph}>L1</div>
      <div style={{ flex: 1, minWidth: 0, display: "flex", gap: "4px", overflowX: "auto", scrollbarWidth: "none" }}>
        {props.tabs.map((tab) => {
          const active = tab.id === props.active;
          return (
            <div
              key={tab.id ?? ""}
              ref={active ? current : undefined}
              onClick={() => props.onChange(tab.id)}
              style={{
                flexShrink: 0,
                padding: "6px 16px",
                borderRadius: "20px",
                fontSize: "0.75em",
                fontWeight: "bold",
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                background: active ? "#fff" : undefined,
                color: active ? "#0e141b" : undefined,
              }}
            >
              {tab.label} <span style={{ marginLeft: "6px", opacity: 0.6 }}>{tab.count}</span>
            </div>
          );
        })}
      </div>
      <div style={glyph}>R1</div>
    </div>
  );
}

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

// Games: the ones in Steam, to manage. Not a library to play from: Steam's is. Bringing games in has a page of
// its own.
export function GamesPage() {
  const library = useLibrary();
  const activity = useImportActivity();
  const filter = useStore(gamesFilter);
  const [limit, setLimit] = useState(WINDOW);
  const [selected, setSelected] = useState<Set<number> | undefined>(); // undefined: not selecting
  const end = useRef<HTMLDivElement>(null);

  // A platform's "See games" opens this page on its tab.
  useEffect(() => {
    const system = takeGamesOf();
    if (system) gamesFilter.set({ ...gamesFilter.get(), system, problems: false });
  }, []);
  useEffect(() => {
    if (!end.current) return;
    const seen = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setLimit((n) => n + WINDOW);
    });
    seen.observe(end.current);
    return () => seen.disconnect();
  });

  // The row in focus goes away with its tab, and Steam would send the focus off to the sidebar: after a move with
  // the bumpers the new tab's first game takes it.
  const list = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    list.current?.querySelector<HTMLElement>("[tabindex]")?.focus();
  }, [filter.system, filter.problems]);

  const add = () => Navigation.Navigate(ADD_ROUTE);
  const addButton = (
    <DialogButton style={{ ...auto, display: "flex", alignItems: "center", gap: "8px" }} onClick={add}>
      <FaPlus />
      {t("add.title")}
    </DialogButton>
  );
  // An import goes on after its page is left: it is found again from here.
  const banner = activity && <Field focusable label={activity} onActivate={add} />;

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
    ...platforms.map(([s, count]) => ({ id: s, label: shortName(s), count })),
    ...(stopped > 0 ? [{ id: PROBLEMS, label: problemsLabel, count: stopped }] : []),
  ];
  const games = filtered(library.games, { query: filter.query, system, problems });
  const shown = games.slice(0, limit);
  const change = (next: Partial<Filter>) => {
    gamesFilter.set({ ...filter, ...next });
    setLimit(WINDOW);
  };
  const openTab = (id?: string) =>
    change(id === PROBLEMS ? { system: undefined, problems: true } : { system: id, problems: false });
  const bumpers = (e: GamepadEvent) => {
    const by = { [GamepadButton.BUMPER_LEFT]: -1, [GamepadButton.BUMPER_RIGHT]: 1 }[e.detail.button as number];
    if (!by) return;
    const at = tabs.findIndex((other) => other.id === tab) + by;
    if (at < 0 || at >= tabs.length) return;
    // From the search or a button the focus has no reason to move: they stay where they are.
    // (The page is drawn in Steam's window, whose document is not this code's.)
    refocus.current = !!list.current?.contains(list.current.ownerDocument.activeElement);
    openTab(tabs[at].id);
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
  // A game's own menu, as Steam gives every game one: on the Menu button, or a long press on a touch screen. What
  // can be done to a game is there, and not on a button each: the footer has room for few hints.
  const menu = (g: LibraryGame, target?: EventTarget | null) =>
    showContextMenu(
      <Menu label={g.shortcut.name}>
        <MenuItem onClick={() => Navigation.Navigate(gameRoute(g.shortcut.appid))}>{t("games.open")}</MenuItem>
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
      {shown.map((g) => {
        const { appid, name } = g.shortcut;
        const problems = problemsOf(g);
        const state = [...(hasOwn(g) ? [t("games.own")] : []), ...problems.map((p) => errorText(p, names))];
        // Inside a platform's tab its name on every row says nothing.
        const file = `${g.game && !system ? nameOf("system", g.game.system) + " · " : ""}${base(g.shortcut.path)}`;
        const notes: ReactNode[] = [file, ...(state.length ? [state.join(" · ")] : [])];
        // What sets a game apart is seen down the list at a glance: hidden in Steam, something stops it.
        const marks = (g.hidden || problems.length > 0) && (
          <span style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            {g.hidden && <FaEyeSlash title={t("games.hidden")} style={{ opacity: 0.6 }} />}
            {problems.length > 0 && <ToneIcon tone="warn" />}
          </span>
        );
        if (selected) {
          const lead = selected.has(appid) ? <FaCheckSquare /> : <FaRegSquare />;
          return (
            <Field
              key={appid}
              focusable
              label={<GameLabel lead={lead} name={name} notes={notes} />}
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
            key={appid}
            focusable
            label={<GameLabel lead={lead} name={name} notes={notes} onLongPress={(target) => menu(g, target)} />}
            onActivate={() => Navigation.Navigate(gameRoute(appid))}
            onMenuButton={(e) => menu(g, e.currentTarget)}
            onMenuActionDescription={t("games.menu")}
          >
            {marks}
          </Field>
        );
      })}
      <div ref={end} style={{ height: "1px" }} />
    </div>
  );
  return (
    <Focusable onButtonDown={bumpers}>
      {bar}
      <PlatformTabs tabs={tabs} active={tab} onChange={openTab} />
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
