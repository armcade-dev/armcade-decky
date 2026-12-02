import {
  ConfirmModal,
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  Dropdown,
  Field,
  Focusable,
  GamepadButton,
  GamepadEvent,
  ModalRoot,
  Navigation,
  showModal,
  SteamSpinner,
  TextField,
  ToggleField,
} from "@decky/ui";
import { useEffect, useState } from "react";
import * as cli from "./cli";
import type { Emulator } from "./cli";
import { lines } from "./common";
import { namesOf } from "./emulators";
import { errorText, nameOf, t } from "./i18n";
import { ImportSection } from "./Import";
import { filtered, hasOwn, matches, platformCounts, problemsOf } from "./filter";
import type { Filter, LibraryGame, Show } from "./filter";
import { forgetLibrary, useLibrary } from "./library";
import { gameRoute, platformRoute, takeGamesOf } from "./navigation";
import { ReviewSection } from "./Review";
import { canHide, setHidden } from "./steam";
import { loadStatus, Status } from "./status";

// Games: bring them in, see what stops them, and manage the ones in Steam. Not a library to play from: Steam's is.
export function GamesPage() {
  return (
    <>
      <ImportSection />
      <ReviewSection />
      <ToFix />
      <GameList />
    </>
  );
}

// What stops games from running, each line opening the page that fixes it. Nothing when all is well.
function ToFix() {
  const [status, setStatus] = useState<Status | undefined>();
  useEffect(() => {
    loadStatus().then(setStatus);
  }, []);
  if (!status) return null;
  if (!status.ok) return <Field focusable description={errorText(status.error)} />;
  const systems = status.doctor.systems.filter((s) => s.problems.length > 0);
  const { device } = status.doctor;
  if (systems.length + device.length === 0) return null;
  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("games.to_fix")}</DialogControlsSectionHeader>
      {systems.map((s) => (
        <Field
          key={s.system}
          focusable
          label={nameOf("system", s.system)}
          description={lines(s.problems.map((p) => errorText(p, status.emulators)))}
          onActivate={() => Navigation.Navigate(platformRoute(s.system))}
        />
      ))}
      {device.length > 0 && (
        <Field
          focusable
          label={t("status.device")}
          description={lines(device.map((p) => errorText(p, status.emulators)))}
        />
      )}
    </DialogControlsSection>
  );
}

// Rows drawn at once: a library has thousands of games, and Steam's fields are not made for that many.
const PAGE = 50;

const SHOWS: Show[] = ["all", "problems", "hidden", "own", "unidentified"];

function base(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

// Every game Armcade added to Steam, filtered, to act on one (its page, hide it) or on several at once.
function GameList() {
  const library = useLibrary();
  const [filter, setFilter] = useState<Filter>(() => ({
    system: takeGamesOf(),
    show: "all",
    query: "",
    order: "name",
  }));
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<number> | undefined>(); // undefined: not selecting

  const header = <DialogControlsSectionHeader>{t("games.title")}</DialogControlsSectionHeader>;
  if (library === undefined || "code" in library) {
    return (
      <DialogControlsSection>
        {header}
        {library ? <Field focusable description={errorText(library)} /> : <SteamSpinner />}
      </DialogControlsSection>
    );
  }
  if (library.games.length === 0) {
    return (
      <DialogControlsSection>
        {header}
        <Field focusable description={t("games.none")} />
      </DialogControlsSection>
    );
  }

  const names = namesOf(library.emulators);
  const systems = [...new Set(library.emulators.flatMap((e) => e.systems))];
  const platforms = platformCounts(library.games, systems);
  const inPlatform = library.games.filter((g) => !filter.system || g.game?.system === filter.system);
  const games = filtered(library.games, filter, systems);
  const pages = Math.max(1, Math.ceil(games.length / PAGE));
  const at = Math.min(page, pages - 1);
  const shown = games.slice(at * PAGE, (at + 1) * PAGE);
  const change = (next: Partial<Filter>) => {
    setFilter({ ...filter, ...next });
    setPage(0);
  };
  const turn = (by: number) => setPage(Math.max(0, Math.min(pages - 1, at + by)));
  const bumpers = (e: GamepadEvent) => {
    if (e.detail.button === GamepadButton.BUMPER_LEFT) turn(-1);
    if (e.detail.button === GamepadButton.BUMPER_RIGHT) turn(1);
  };

  const hide = (list: LibraryGame[], hidden: boolean) => {
    setHidden(
      list.map((g) => g.shortcut.appid),
      hidden,
    );
    forgetLibrary();
  };
  const toggle = (appid: number, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(appid);
    else next.delete(appid);
    setSelected(next);
  };
  const picked = selected ? library.games.filter((g) => selected.has(g.shortcut.appid)) : [];
  const actions = () =>
    showModal(
      <BulkActions games={picked} emulators={library.emulators} hide={hide} done={() => setSelected(undefined)} />,
    );

  return (
    <DialogControlsSection>
      {header}
      <Focusable style={{ display: "flex", gap: "8px", marginBottom: "8px" }}>
        <div style={{ flex: 1 }}>
          <Dropdown
            rgOptions={[
              { data: undefined, label: t("filter.all_platforms", { count: library.games.length }) },
              ...platforms.map(([system, count]) => ({
                data: system,
                label: `${nameOf("system", system)} (${count})`,
              })),
            ]}
            selectedOption={filter.system}
            onChange={(o) => change({ system: o.data })}
          />
        </div>
        <div style={{ flex: 1 }}>
          <Dropdown
            rgOptions={SHOWS.map((show) => ({
              data: show,
              label: t(`filter.show.${show}`, { count: inPlatform.filter((g) => matches(g, show)).length }),
            }))}
            selectedOption={filter.show}
            onChange={(o) => change({ show: o.data })}
          />
        </div>
        <div style={{ flex: 1 }}>
          <Dropdown
            rgOptions={[
              { data: "name", label: t("filter.order.name") },
              { data: "platform", label: t("filter.order.platform") },
            ]}
            selectedOption={filter.order}
            onChange={(o) => change({ order: o.data })}
          />
        </div>
      </Focusable>
      <TextField
        label={t("filter.search")}
        value={filter.query}
        onChange={(e) => change({ query: e.currentTarget.value })}
      />
      <Field
        label={t("games.count", { count: games.length, total: library.games.length })}
        description={pages > 1 ? t("games.page", { page: at + 1, pages }) : undefined}
      >
        <Focusable style={{ display: "flex", gap: "8px" }}>
          {pages > 1 && (
            <>
              <DialogButton disabled={at === 0} onClick={() => turn(-1)}>
                {t("games.previous")}
              </DialogButton>
              <DialogButton disabled={at === pages - 1} onClick={() => turn(1)}>
                {t("games.next")}
              </DialogButton>
            </>
          )}
          {!selected && <DialogButton onClick={() => setSelected(new Set())}>{t("games.select")}</DialogButton>}
        </Focusable>
      </Field>
      {selected && (
        <Field label={t("games.selected", { count: selected.size })}>
          <Focusable style={{ display: "flex", gap: "8px" }}>
            <DialogButton onClick={() => setSelected(new Set(games.map((g) => g.shortcut.appid)))}>
              {t("games.select_all", { count: games.length })}
            </DialogButton>
            <DialogButton disabled={selected.size === 0} onClick={actions}>
              {t("games.actions")}
            </DialogButton>
            <DialogButton onClick={() => setSelected(undefined)}>{t("import.finish")}</DialogButton>
          </Focusable>
        </Field>
      )}
      {games.length === 0 && <Field focusable description={t("games.no_match")} />}
      <Focusable
        onButtonDown={bumpers}
        actionDescriptionMap={{
          [GamepadButton.BUMPER_LEFT]: t("games.previous"),
          [GamepadButton.BUMPER_RIGHT]: t("games.next"),
        }}
      >
        {shown.map((g) => {
          const { appid, name } = g.shortcut;
          const state = [
            ...(g.hidden ? [t("games.hidden")] : []),
            ...(hasOwn(g) ? [t("games.own")] : []),
            ...problemsOf(g).map((p) => errorText(p, names)),
          ];
          const description = lines([
            `${g.game ? nameOf("system", g.game.system) + " · " : ""}${base(g.shortcut.path)}`,
            ...(state.length ? [state.join(" · ")] : []),
          ]);
          if (selected) {
            return (
              <ToggleField
                key={appid}
                label={name}
                description={description}
                checked={selected.has(appid)}
                onChange={(on) => toggle(appid, on)}
              />
            );
          }
          return (
            <Field
              key={appid}
              focusable
              label={name}
              description={description}
              onActivate={() => Navigation.Navigate(gameRoute(appid))}
              onSecondaryButton={canHide() ? () => hide([g], !g.hidden) : undefined}
              onSecondaryActionDescription={canHide() ? t(g.hidden ? "games.show" : "games.hide") : undefined}
              onOptionsButton={() => setSelected(new Set([appid]))}
              onOptionsActionDescription={t("games.select")}
            />
          );
        })}
      </Focusable>
    </DialogControlsSection>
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
        strTitle={t("review.remove_all_title", { count: games.length })}
        strDescription={t("review.remove_text")}
        strOKButtonText={t("review.remove")}
        bDestructiveWarning
        onOK={() => {
          for (const g of games) SteamClient.Apps.RemoveShortcut(g.shortcut.appid);
          forgetLibrary();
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
