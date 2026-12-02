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
import { deleteGame, forgetLibrary } from "./library";
import { sizeText } from "./size";
import { platformRoute } from "./navigation";
import { armcadeGame, canHide, isHidden, launch, repoint, setHidden, Shortcut } from "./steam";

interface State {
  shortcut: Shortcut;
  game: GameDetail | CliError; // an error: the CLI cannot read the game (gone, unknown)
  emulators: Emulator[];
}

async function load(appid: number): Promise<State | CliError> {
  const shortcut = await armcadeGame(await cli.cliPath(), appid);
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
  const refresh = async () => setState(await load(appid));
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
  refresh: () => Promise<void>;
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
          SteamClient.Apps.RemoveShortcut(shortcut.appid);
          forgetLibrary();
          Navigation.NavigateBack();
        }}
      />,
    );

  const [unplugged, setUnplugged] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [extrasStay, setExtrasStay] = useState(false);

  // Moving: to another root's folder for the game's system, its shortcut following.
  const [roots, setRoots] = useState<Root[]>([]);
  const [moving, setMoving] = useState<{ root: string; progress: number; job: string } | undefined>();
  useEffect(() => {
    cli.roots().then(setRoots);
  }, []);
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
    setMoving(undefined);
    if (!moved.ok) return setError(moved.error);
    setError(undefined);
    setExtrasStay(game.extras.length > 0);
    await repoint(shortcut.appid, moved.data.path);
    forgetLibrary();
    await refresh();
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
        {readable && !moving && !erasing && elsewhere.length > 0 && (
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
