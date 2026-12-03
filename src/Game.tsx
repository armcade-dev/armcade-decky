import {
  ConfirmModal,
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  DropdownItem,
  Field,
  Focusable,
  ModalRoot,
  ProgressBarWithInfo,
  SidebarNavigation,
  SidebarNavigationPage,
  Navigation,
  showModal,
  SteamSpinner,
  ToggleField,
  useParams,
} from "@decky/ui";
import { useEffect, useState } from "react";
import { FaGamepad, FaSlidersH } from "react-icons/fa";
import { applyArtwork, Match, searchArtwork } from "./artwork";
import * as cli from "./cli";
import type { CliError, Emulator, GameDetail, Root } from "./cli";
import { EmulatorSettings } from "./EmulatorSettings";
import { errorText, language, nameOf, t } from "./i18n";
import { installDir, rootOf } from "./install";
import { withProgress } from "./jobs";
import { deleteGame, forgetLibrary, removeGames } from "./library";
import { sizeText } from "./size";
import { createStore } from "./store";
import { useStore } from "./useStore";
import { platformRoute } from "./navigation";
import { armcadeGame, canHide, isHidden, launch, repoint, setHidden, Shortcut } from "./steam";

// The game being moved, kept outside the page so its progress and cancel are found again on coming back.
const moveInProgress = createStore<{ appid: number; root: string; progress: number; job: string } | undefined>(
  undefined,
);
// How the last move ended, kept until the game's page shows it: the page may have been left, or opened again, while
// the files moved.
const moveResult = createStore<{ appid: number; path?: string; error?: CliError; extrasStay: boolean } | undefined>(
  undefined,
);

interface State {
  shortcut: Shortcut;
  game: GameDetail | CliError; // an error: the CLI cannot read the game (gone, unknown)
  emulators: Emulator[];
}

// path: where the game is now, when Steam may not tell yet (its launch options were just set, and its details lag).
async function load(appid: number, path?: string): Promise<State | CliError> {
  const found = await armcadeGame(await cli.cliPath(), appid);
  const shortcut = found && path ? { ...found, path } : found;
  if (!shortcut) return { code: "not_found", params: { id: String(appid) }, message: `no Armcade game ${appid}` };
  const game = await cli.gamesShow(shortcut.path);
  const list = await cli.emulatorsList();
  if (!list.ok) return list.error;
  return { shortcut, game: game.ok ? game.data : game.error, emulators: list.data.emulators };
}

function base(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

// One game: what it runs with, what stops it, its own settings. Opened from the Games list and the quick access
// panel while it runs.
export function GamePage() {
  const appid = Number(useParams<{ appid: string }>().appid);
  const [state, setState] = useState<State | CliError | undefined>();
  const [error, setError] = useState<CliError | undefined>();
  const refresh = async (path?: string) => setState(await load(appid, path));
  useEffect(() => {
    refresh();
  }, [appid]);

  // Laid out as the main page, so margins and scrolling are Steam's own.
  let pages: SidebarNavigationPage[];
  if (state === undefined || "code" in state) {
    const content = state === undefined ? <SteamSpinner /> : <Field focusable description={errorText(state)} />;
    pages = [{ title: t("game.title"), content }];
  } else {
    const props = { state, error, setError, refresh };
    pages = [
      { title: t("game.title"), icon: <FaGamepad />, content: <Overview {...props} /> },
      { title: t("game.settings"), icon: <FaSlidersH />, content: <GameSettings {...props} /> },
    ];
  }
  const title = state && !("code" in state) ? state.shortcut.name : "Armcade";
  return (
    <div style={{ marginTop: "40px", height: "calc(100% - 40px)" }}>
      <SidebarNavigation title={title} showTitle pages={pages} />
    </div>
  );
}

interface DetailProps {
  state: State;
  error?: CliError;
  setError: (e?: CliError) => void;
  refresh: (path?: string) => Promise<void>;
}

function Overview({ state, error, setError, refresh }: DetailProps) {
  const { shortcut, game, emulators } = state;
  const names = Object.fromEntries(emulators.map((e) => [e.id, e.name]));
  const readable = !("code" in game);
  const [hidden, setHiddenNow] = useState(isHidden(shortcut.appid));
  const hide = (on: boolean) => {
    setHidden([shortcut.appid], on);
    setHiddenNow(on);
    forgetLibrary();
  };

  const remove = () =>
    showModal(
      <ConfirmModal
        strTitle={t("review.remove_title", { name: shortcut.name })}
        strDescription={t("review.remove_text")}
        strOKButtonText={t("review.remove")}
        bDestructiveWarning
        onOK={() => {
          removeGames([shortcut.appid]);
          Navigation.NavigateBack();
        }}
      />,
    );

  const [unplugged, setUnplugged] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [extrasStay, setExtrasStay] = useState(false);

  // Moving: to another root's folder for the game's system, its shortcut following.
  const [roots, setRoots] = useState<Root[]>([]);
  const inProgress = useStore(moveInProgress);
  const moving = inProgress?.appid === shortcut.appid ? inProgress : undefined;
  const setMoving = (m?: { root: string; progress: number; job: string }) =>
    moveInProgress.set(m && { appid: shortcut.appid, ...m });
  useEffect(() => {
    cli.roots().then(setRoots);
  }, []);
  const result = useStore(moveResult);
  useEffect(() => {
    if (result?.appid !== shortcut.appid) return;
    moveResult.set(undefined);
    setError(result.error);
    setExtrasStay(!result.error && result.extrasStay);
    if (!result.error) refresh(result.path); // the game is at its new path, which Steam's details may not show yet
  }, [result]);
  // While its files are being moved or deleted the game is not played, removed or deleted again.
  const busy = moving !== undefined || erasing;
  const rootName = (r: Root) => r.name || t("import.internal");
  const here = rootOf(shortcut.path, roots);
  const elsewhere = roots.filter((r) => r !== here);
  const move = async (dest: Root) => {
    if ("code" in game) return;
    let running = "";
    const moved = await withProgress(
      (job) => {
        running = job;
        setMoving({ root: rootName(dest), progress: 0, job });
        return cli.gamesMove(job, shortcut.path, installDir(dest.path, game.system));
      },
      (progress) => setMoving({ root: rootName(dest), progress, job: running }),
    );
    // Whether this page is still shown or not: the shortcut follows the game, and the result waits for its page.
    if (moved.ok) {
      await repoint(shortcut.appid, moved.data.path);
      forgetLibrary();
    }
    setMoving(undefined);
    moveResult.set({
      appid: shortcut.appid,
      path: moved.ok ? moved.data.path : undefined,
      error: moved.ok ? undefined : moved.error,
      extrasStay: game.extras.length > 0,
    });
  };

  const erase = () =>
    showModal(
      <ConfirmModal
        strTitle={t("game.delete_title", { name: shortcut.name })}
        strDescription={[
          t("game.delete_text", { size: readable ? sizeText(game.size) : "?" }),
          ...(readable && game.extras.length > 0 ? [t("game.extras_stay")] : []),
        ].join(" ")}
        strOKButtonText={t("game.delete")}
        bDestructiveWarning
        onOK={async () => {
          setErasing(true);
          const failed = await deleteGame(shortcut);
          if (failed === undefined) return Navigation.NavigateBack();
          setErasing(false);
          setUnplugged(failed === "unplugged");
          setError(failed === "unplugged" ? undefined : failed);
        }}
      />,
    );

  return (
    <>
      <DialogControlsSection>
        <Field
          focusable
          label={readable ? nameOf("system", game.system) : undefined}
          description={[
            <div key="path">{shortcut.path}</div>,
            ...(readable ? game.extras.map((x) => <div key={x}>{t("game.extra", { file: base(x) })}</div>) : []),
          ]}
        />
        {(readable ? game.problems : [game]).map((p) => (
          <Field
            key={p.code}
            focusable
            description={errorText(p, names)}
            onActivate={readable ? () => Navigation.Navigate(platformRoute(game.system)) : undefined}
          />
        ))}
        {error && <Field focusable description={errorText(error, names)} />}
        {unplugged && <Field focusable description={t("game.delete_unplugged")} />}
        {extrasStay && <Field focusable description={t("game.extras_stay")} />}
        {moving && (
          <>
            <ProgressBarWithInfo
              focusable
              nProgress={100 * moving.progress}
              indeterminate={moving.progress === 0}
              sOperationText={t("game.moving", { root: moving.root })}
            />
            <DialogButton onClick={() => cli.jobCancel(moving.job)}>{t("import.cancel")}</DialogButton>
          </>
        )}
        {readable && inProgress && !moving && elsewhere.length > 0 && (
          <Field focusable label={t("game.move")} description={t("game.move_busy")} />
        )}
        {readable && !inProgress && !erasing && elsewhere.length > 0 && (
          <DropdownItem
            label={t("game.move")}
            description={here && t("game.move_here", { root: rootName(here) })}
            rgOptions={elsewhere.map((r) => ({
              data: r.path,
              label: `${rootName(r)} · ${t("import.free", { size: sizeText(r.free) })}`,
            }))}
            selectedOption={null}
            onChange={(option) => move(elsewhere.find((r) => r.path === option.data)!)}
          />
        )}
        <Focusable style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <DialogButton disabled={busy} onClick={() => launch(shortcut.appid)}>
            {t("game.play")}
          </DialogButton>
          <DialogButton onClick={() => showModal(<ArtworkModal shortcut={shortcut} />)}>
            {t("game.artwork")}
          </DialogButton>
          <DialogButton disabled={busy} onClick={remove}>
            {t("game.remove")}
          </DialogButton>
          {readable && (
            <DialogButton disabled={busy} onClick={erase}>
              {t("game.delete")}
            </DialogButton>
          )}
        </Focusable>
        {canHide() && (
          <ToggleField label={t("games.hide")} description={t("games.hide_help")} checked={hidden} onChange={hide} />
        )}
      </DialogControlsSection>
    </>
  );
}

function GameSettings({ state, error, setError, refresh }: DetailProps) {
  const { game, emulators } = state;
  if ("code" in game) return <Field focusable description={errorText(game)} />;
  const names = Object.fromEntries(emulators.map((e) => [e.id, e.name]));
  return (
    <>
      {error && <Field focusable description={errorText(error, names)} />}
      <EmulatorChoice game={game} emulators={emulators} setError={setError} refresh={refresh} />
      {emulatorOf(game, emulators)?.installed && (
        <EmulatorSettings
          emulator={emulatorOf(game, emulators)!}
          system={game.system}
          emulators={emulators}
          game={game.path}
        />
      )}
    </>
  );
}

function emulatorOf(game: GameDetail, emulators: Emulator[]): Emulator | undefined {
  return emulators.find((e) => e.id === game.emulator);
}

interface ChoiceProps {
  game: GameDetail;
  emulators: Emulator[];
  setError: (e?: CliError) => void;
  refresh: () => Promise<void>;
}

// Advanced: this game on another emulator than its system's (e.g. one game on the GCC build).
function EmulatorChoice({ game, emulators, setError, refresh }: ChoiceProps) {
  const choices = emulators.filter((e) => e.systems.includes(game.system));
  if (choices.length < 2) return null;
  const use = async (emulator: string | null) => {
    setError(undefined);
    const result = await cli.gamesUse(game.path, emulator);
    if (!result.ok) setError(result.error);
    await refresh();
  };
  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("game.emulator")}</DialogControlsSectionHeader>
      <DropdownItem
        label={t("system.emulator")}
        description={t("game.emulator_help")}
        rgOptions={[
          { data: null, label: t("game.system_emulator") },
          ...choices.map((e) => ({
            data: e.id,
            label: e.installed ? e.name : `${e.name} · ${t("system.not_installed")}`,
          })),
        ]}
        selectedOption={game.emulator_choice === "game" ? game.emulator : null}
        onChange={(o) => use(o.data)}
      />
    </DialogControlsSection>
  );
}

// Another SteamGridDB match for the game's artwork, for when the first one was the wrong game.
function ArtworkModal({ shortcut, closeModal }: { shortcut: Shortcut; closeModal?: () => void }) {
  const [matches, setMatches] = useState<Match[] | undefined>();
  const [applying, setApplying] = useState(false);
  useEffect(() => {
    searchArtwork(shortcut.name).then(setMatches, () => setMatches([]));
  }, []);
  const apply = async (match: Match) => {
    setApplying(true);
    await applyArtwork(shortcut.appid, shortcut.name, language(), match.id).catch((e) =>
      console.warn("Armcade: artwork for", shortcut.name, e),
    );
    closeModal?.();
  };
  return (
    <ModalRoot closeModal={closeModal}>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("game.artwork")}</DialogControlsSectionHeader>
        {(matches === undefined || applying) && <SteamSpinner />}
        {matches?.length === 0 && <Field focusable description={t("game.artwork_none")} />}
        {!applying &&
          matches?.map((m) => (
            <DialogButton key={m.id} style={{ marginBottom: "4px" }} onClick={() => apply(m)}>
              {m.name}
            </DialogButton>
          ))}
      </DialogControlsSection>
    </ModalRoot>
  );
}
