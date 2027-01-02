import {
  ConfirmModal,
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  DropdownItem,
  Field,
  Focusable,
  ProgressBarWithInfo,
  Navigation,
  showModal,
  ToggleField,
} from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { FaGamepad } from "react-icons/fa";
import * as cli from "./cli";
import type { CliError, Emulator, GameDetail, Root } from "./cli";
import { fitted, Loading, SubPage, tappable, useRunning } from "./common";
import { CoreChoice } from "./Cores";
import { EmulatorSettings } from "./EmulatorSettings";
import { choicesFor, configBuildIn } from "./emulators";
import { fixesFor, jobsOf } from "./fixes";
import type { ProblemFix } from "./fixes";
import { Cover, PlatformIcon, State } from "./icons";
import { errorText, nameOf, t, tn } from "./i18n";
import { freed, generatedSize, hasAnotherCopy } from "./deletion";
import { type FileGroup, fileGroups, totalSize } from "./gameFiles";
import { installDir, kept, rootOf } from "./install";
import { trail } from "./places";
import { withProgress } from "./jobs";
import { cancelPreparation, PrepareStatus, usePreparation } from "./PrepareStatus";
import { type Preparation, preparing } from "./prepare";
import { Problems, problemsLoaded } from "./Problems";
import { RaSection, useKnownRaShow } from "./RaGame";
import { countOptionalFiles, RunnerRow } from "./RunnerRow";
import { deleteGame, forgetLibrary, readLibrary, removeGames } from "./library";
import { sizeText } from "./size";
import { createStore } from "./store";
import { oneLine } from "./styles";
import { type OptionalCount, optionalFor } from "./systemFiles";
import { useKeptFocus } from "./useKeptFocus";
import { useLoaded } from "./useLoaded";
import { usePageReads } from "./usePageReads";
import { usePending } from "./usePending";
import { useStore } from "./useStore";
import { artworkRoute } from "./navigation";
import { armcadeGame, canHide, isHidden, launch, repoint, setHidden, Shortcut } from "./steam";

// The cover's width on the game's page.
const COVER = 150;

const SMALL: CSSProperties = { fontSize: "0.85em", opacity: 0.7 };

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
  const [game, list] = await Promise.all([cli.gamesShow(shortcut.path), cli.emulatorsList()]);
  if (!list.ok) return list.error;
  return { shortcut, game: game.ok ? game.data : game.error, emulators: list.data.emulators };
}

const GROUP_LABEL = {
  game: "game.files_game",
  extras: "game.extras",
  generated: "game.files_generated",
} as const satisfies Record<FileGroup["kind"], string>;

// text with a size after it, or alone when the size is not known.
const withSize = (text: string, size: number | undefined): string =>
  size === undefined ? text : `${text} · ${sizeText(size)}`;

// What a group takes and its files. One of many names the first ones until it is pressed; then each file is a row
// of its own, as a pad scrolls from one focus to the next, until it is pressed again. The pressed row stays, and the
// focus with it.
function FileGroupField({
  group,
  identity,
  whole,
  onToggle,
}: {
  group: FileGroup;
  identity?: string; // the game's, shown with its own files
  whole: boolean;
  onToggle: () => void;
}) {
  const names = group.files.map((f) => withSize(f.name, f.size));
  return (
    <>
      <Field
        focusable
        label={withSize(t(GROUP_LABEL[group.kind]), group.size)}
        description={
          !whole && (
            <>
              {names.map((name, i) => (
                <div key={i}>{name}</div>
              ))}
              {group.more > 0 && <div>+{group.more}</div>}
              {identity && <div>{identity}</div>}
            </>
          )
        }
        {...(whole || group.more > 0 ? { ...tappable, onActivate: onToggle } : {})}
      />
      {whole && names.map((name, i) => <Field key={i} focusable label={<span style={SMALL}>{name}</span>} />)}
    </>
  );
}

// Asks before deleting a game from disk: what goes with it, and whether its updates and DLC go too. They stay
// unless asked: they are the user's files.
function DeleteModal({
  title,
  text,
  extras,
  extrasSize,
  onOK,
  closeModal,
}: {
  title: string;
  text: string;
  extras: number;
  extrasSize?: number; // their bytes, when the CLI gives them
  onOK: (extras: boolean) => void;
  closeModal?: () => void;
}) {
  const [withExtras, setWithExtras] = useState(false);
  return (
    <ConfirmModal
      strTitle={title}
      strOKButtonText={t("game.delete")}
      bDestructiveWarning
      closeModal={closeModal}
      onOK={() => onOK(withExtras)}
    >
      <div style={{ marginBottom: extras > 0 ? "12px" : 0 }}>{text}</div>
      {extras > 0 && (
        <ToggleField
          label={withSize(tn("game.delete_extras", extras), extrasSize)}
          description={withExtras ? undefined : t("game.extras_stay")}
          checked={withExtras}
          onChange={setWithExtras}
        />
      )}
    </ConfirmModal>
  );
}

// One game: what it runs with, what stops it, its own settings. Opened from the Games list and the quick access
// panel while it runs. returnTo: the page just come back from.
export function GamePage({ appid, returnTo }: { appid: number; returnTo?: string }) {
  const [state, setState] = useState<State | CliError | undefined>();
  const [back] = useState(returnTo);
  const [counted, setCounted] = useState<OptionalCount>(); // read apart: what ran the game then may not now
  const [error, setError] = useState<CliError | undefined>();
  // Its problems are its own, not its platform's: it may run with another emulator or core.
  const opened = state && !("code" in state) ? state : undefined;
  const problems = opened ? problemsOf(opened.game) : [];
  const emulators = opened?.emulators ?? [];
  const fixes = fixesFor(problems, emulators);
  const { own: preparation } = usePreparation(opened && !("code" in opened.game) ? opened.game.path : undefined);
  const running = useRunning(fixes.flatMap(({ fix }) => jobsOf(fix, configBuildIn(emulators))));
  const fixing = running || preparing(preparation);
  const movedTo = useRef<string>(undefined); // where the game was moved to from here, which Steam may not tell yet
  const { reading, refresh: read } = usePageReads(async (take) => {
    const loaded = await load(appid, movedTo.current);
    take(() => setState(loaded));
    if ("code" in loaded || "code" in loaded.game) return;
    // Apart: the page is not kept waiting for a note on one of its rows.
    const { emulator, core, system } = loaded.game;
    void countOptionalFiles(system, emulator, core, loaded.emulators).then((count) =>
      take(() => setCounted({ emulator, core, system, count })),
    );
  }, fixing);
  const refresh = (path?: string) => {
    movedTo.current = path ?? movedTo.current;
    return read();
  };
  // Another emulator or core has other problems: the ones shown are not fixed meanwhile.
  const { pending: choosing, track } = usePending();

  const { onLoaded, isLoaded } = useLoaded();
  // RetroAchievements' answer is kept from the last visit, but for a page left before it came.
  const ra = useKnownRaShow(opened?.shortcut.path ?? "");
  const settled = !!ra && isLoaded(ROOTS) && problemsLoaded(fixes, isLoaded);
  const title = state && !("code" in state) ? state.shortcut.name : t("game.title");
  const props = { error, setError, refresh, fixing };
  return (
    <SubPage title={title} returnTo={state && back} settled={settled}>
      {state === undefined && <Loading />}
      {state && "code" in state && <Field focusable description={errorText(state)} />}
      {state && !("code" in state) && (
        <>
          <Overview
            state={state}
            {...props}
            problems={problems}
            fixes={fixes}
            stale={reading || choosing}
            preparation={preparation}
            onLoaded={onLoaded}
          />
          <GameSettings state={state} {...props} counted={counted} choose={track} />
        </>
      )}
    </SubPage>
  );
}

interface DetailProps {
  state: State;
  error?: CliError;
  setError: (e?: CliError) => void;
  refresh: (path?: string) => Promise<void>;
  fixing: boolean; // what it lacks is being installed or added, or the game prepared, from this page or another
}

// The disks a game can be moved to, read by Overview, in useLoaded.
const ROOTS = "roots";

// What stops the game; one that cannot be read, why.
const problemsOf = (game: GameDetail | CliError): CliError[] => ("code" in game ? [game] : game.problems);

interface OverviewProps extends DetailProps {
  problems: CliError[];
  fixes: ProblemFix[]; // of these problems
  stale: boolean; // the problems are being read again, or are about to
  preparation?: Preparation; // the game's
  onLoaded: (name: string) => void;
}

function Overview(props: OverviewProps) {
  const { state, error, setError, refresh, fixing, problems, fixes, stale, preparation, onLoaded } = props;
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
        strTitle={t("library.remove_title", { name: shortcut.name })}
        strDescription={t("library.remove_text")}
        strOKButtonText={t("library.remove")}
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
  const [wholeGroup, setWholeGroup] = useState<FileGroup["kind"]>(); // the file group shown with every file

  // Moving: to another root's folder for the game's system, its shortcut following.
  const [roots, setRoots] = useState<Root[]>([]);
  const [rootsKnown, setRootsKnown] = useState(false);
  const inProgress = useStore(moveInProgress);
  const moving = inProgress?.appid === shortcut.appid ? inProgress : undefined;
  const setMoving = (m?: { root: string; progress: number; job: string }) =>
    moveInProgress.set(m && { appid: shortcut.appid, ...m });
  useEffect(() => {
    cli.roots().then((found) => {
      setRoots(found);
      setRootsKnown(true);
      onLoaded(ROOTS);
    });
  }, []);
  const result = useStore(moveResult);
  useEffect(() => {
    if (result?.appid !== shortcut.appid) return;
    moveResult.set(undefined);
    setError(result.error);
    setExtrasStay(!result.error && result.extrasStay);
    if (!result.error) refresh(result.path); // the game is at its new path, which Steam's details may not show yet
  }, [result]);
  const beingPrepared = preparing(preparation);
  // Cancel goes away as it is pressed, or as the game is ready: Prepare or Play takes the focus.
  const focus = useKeptFocus();
  // While its files are being moved, deleted or prepared, or what it needs installed, the game is not played,
  // moved, removed or deleted again.
  const busy = moving !== undefined || erasing || fixing;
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

  const erase = async () => {
    // What emulators made from the game goes with it, and its updates and DLC when asked, unless another file of the
    // same game is in the library: that one uses them too.
    const library = readable && (game.generated || game.extras.length > 0) ? await readLibrary() : undefined;
    const anotherCopy =
      readable &&
      !!library &&
      !("code" in library) &&
      hasAnotherCopy(
        game,
        library.games.map((g) => g.game),
      );
    const made = readable ? generatedSize(game) : undefined;
    showModal(
      <DeleteModal
        title={t("game.delete_title", { name: shortcut.name })}
        text={[
          // A multi-disc game: every disc goes.
          readable && game.discs
            ? t("game.delete_text_discs", { count: game.discs.length, size: sizeText(game.size) })
            : t("game.delete_text", { size: readable ? sizeText(game.size) : "?" }),
          ...(readable && game.extras.length > 0 && anotherCopy ? [t("game.extras_stay")] : []),
          ...(readable && game.generated && anotherCopy ? [t("game.generated_stays")] : []),
          ...(readable && game.generated && !anotherCopy
            ? [
                made === undefined
                  ? t("game.delete_generated")
                  : t("game.delete_generated_size", { size: sizeText(made) }),
              ]
            : []),
        ].join(" ")}
        extras={readable && !anotherCopy ? game.extras.length : 0}
        extrasSize={readable ? game.extras_size : undefined}
        onOK={async (extras) => {
          setErasing(true);
          const failed = await deleteGame(shortcut, { extras, keepGenerated: anotherCopy });
          if (failed === undefined) return Navigation.NavigateBack();
          setErasing(false);
          setUnplugged(failed === "unplugged");
          setError(failed === "unplugged" ? undefined : failed);
        }}
      />,
    );
  };

  // Taking a game out of the library without deleting it is for the games that cannot be deleted, or that no
  // search for new games would bring back: one whose file cannot be read (gone, its disk unplugged) or that is
  // outside the ROMs folders. A game kept there is hidden or deleted: removed, it would come back as a new one.
  const removable = !readable || (rootsKnown && !kept(shortcut.path, roots));
  const emulator = readable ? emulators.find((e) => e.id === game.emulator) : undefined;
  const facts = readable
    ? [nameOf("system", game.system), sizeText(game.size), ...(emulator ? [emulator.name] : [])].join(" · ")
    : undefined;
  // Where the game is, from its disk down: its whole path says little more, and does not fit.
  const where = trail(
    shortcut.path,
    roots.map((r) => ({ kind: "internal" as const, name: r.name, path: r.path })),
    t("import.internal"),
  );
  const groups = readable ? fileGroups(game, wholeGroup) : [];
  // A game without a cover gets a tile of the same size, with its platform's icon.
  const tile = (
    <div
      style={{
        width: `${COVER}px`,
        height: `${1.5 * COVER}px`,
        borderRadius: "3px",
        background: "rgba(255, 255, 255, 0.06)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: "3em",
        opacity: 0.6,
      }}
    >
      {readable ? <PlatformIcon system={game.system} /> : <FaGamepad />}
    </div>
  );

  return (
    <>
      <div style={{ display: "flex", gap: "24px", alignItems: "flex-start", marginBottom: "16px" }}>
        <div style={{ flexShrink: 0, boxShadow: "0 4px 16px rgba(0, 0, 0, 0.5)" }}>
          <Cover appid={shortcut.appid} width={COVER} fallback={tile} />
        </div>
        <div {...focus.props} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "6px" }}>
          {facts && <div style={{ fontSize: "1.15em" }}>{facts}</div>}
          <div style={{ ...SMALL, ...oneLine }}>{where}</div>
          <div style={{ margin: "6px 0" }}>
            {problems.length === 0 && <State tone="ok">{t("import.ready")}</State>}
            {/* Kept with nothing to fix: it hands the focus of the last fix on to Play. */}
            <Problems
              fixes={fixes}
              system={readable ? game.system : undefined}
              emulators={emulators}
              busy={busy || stale}
              onLoaded={onLoaded}
            />
          </div>
          <Focusable flow-children="horizontal" style={{ display: "flex", gap: "8px", marginTop: "auto" }}>
            {/* Not played while something stops it: what it needs comes first. */}
            {(beingPrepared || problems.length === 0) && (
              <div data-row="play" style={{ flex: 1 }}>
                {beingPrepared ? (
                  <DialogButton onClick={cancelPreparation}>{t("import.cancel")}</DialogButton>
                ) : (
                  <DialogButton disabled={busy} onClick={() => launch(shortcut.appid)}>
                    {t("game.play")}
                  </DialogButton>
                )}
              </div>
            )}
            <DialogButton style={fitted} onClick={() => Navigation.Navigate(artworkRoute(shortcut.appid))}>
              {t("game.artwork")}
            </DialogButton>
          </Focusable>
        </div>
      </div>
      {/* Beside its fix, unless the game has another problem now (what preparing it found): then here. */}
      {!fixes.some(({ fix }) => fix.kind === "prepare") && <PrepareStatus own={preparation} names={names} />}
      {error && <Field focusable description={errorText(error, names)} />}
      {unplugged && <Field focusable description={t("game.delete_unplugged")} />}
      {extrasStay && <Field focusable description={t("game.extras_stay")} />}
      {/* Loads on its own: the page does not wait for RetroAchievements. */}
      {readable && <RaSection appid={shortcut.appid} path={shortcut.path} />}
      <DialogControlsSection>
        <DialogControlsSectionHeader>{withSize(t("game.files"), totalSize(groups))}</DialogControlsSectionHeader>
        {groups.map((group) => (
          <FileGroupField
            key={group.kind}
            group={group}
            identity={readable && group.kind === "game" ? game.identity : undefined}
            whole={group.kind === wholeGroup}
            onToggle={() => setWholeGroup(group.kind === wholeGroup ? undefined : group.kind)}
          />
        ))}
        {moving && (
          <>
            <ProgressBarWithInfo
              focusable
              nProgress={100 * moving.progress}
              indeterminate={moving.progress === 0}
              label={t("game.moving", { root: moving.root })}
            />
            <DialogButton onClick={() => cli.jobCancel(moving.job)}>{t("import.cancel")}</DialogButton>
          </>
        )}
        {readable && inProgress && !moving && elsewhere.length > 0 && (
          <Field focusable label={t("game.move")} description={t("game.move_busy")} />
        )}
        {/* One other disk, the usual case, is a button that says where to; several are chosen from a list. */}
        {readable && !inProgress && !erasing && !beingPrepared && elsewhere.length === 1 && (
          <Field
            label={t("game.move")}
            description={[
              ...(here ? [t("game.move_here", { root: rootName(here) })] : []),
              `${rootName(elsewhere[0])}: ${t("import.free", { size: sizeText(elsewhere[0].free) })}`,
            ].join(" · ")}
          >
            <DialogButton onClick={() => move(elsewhere[0])}>
              {t("game.move_to", { root: rootName(elsewhere[0]) })}
            </DialogButton>
          </Field>
        )}
        {readable && !inProgress && !erasing && !beingPrepared && elsewhere.length > 1 && (
          <DropdownItem
            label={t("game.move")}
            menuLabel={t("game.move")}
            description={here && t("game.move_here", { root: rootName(here) })}
            strDefaultLabel={t("game.move_choose")}
            rgOptions={elsewhere.map((r) => ({
              data: r.path,
              label: `${rootName(r)} · ${t("import.free", { size: sizeText(r.free) })}`,
            }))}
            selectedOption={null}
            onChange={(option) => move(elsewhere.find((r) => r.path === option.data)!)}
          />
        )}
        {readable && (
          <Field label={t("game.delete")} description={t("game.delete_help", { size: sizeText(freed(game, false)) })}>
            <DialogButton disabled={busy} onClick={erase}>
              {t("game.delete")}
            </DialogButton>
          </Field>
        )}
      </DialogControlsSection>
      {(canHide() || removable) && (
        <DialogControlsSection>
          <DialogControlsSectionHeader>{t("game.library")}</DialogControlsSectionHeader>
          {canHide() && (
            <ToggleField label={t("games.hide")} description={t("games.hide_help")} checked={hidden} onChange={hide} />
          )}
          {removable && (
            <Field label={t("game.remove")} description={t("game.remove_help")}>
              <DialogButton disabled={busy} onClick={remove}>
                {t("game.remove")}
              </DialogButton>
            </Field>
          )}
        </DialogControlsSection>
      )}
    </>
  );
}

interface GameSettingsProps extends DetailProps {
  counted?: OptionalCount;
  choose: ChoiceProps["choose"];
}

function GameSettings({ state, counted, setError, refresh, fixing, choose }: GameSettingsProps) {
  const { game, emulators } = state;
  if ("code" in game) return null; // the page says above why it cannot be read
  return (
    <>
      <EmulatorChoice
        game={game}
        emulators={emulators}
        optionalFiles={optionalFor(counted, game.system, game.emulator, game.core)}
        setError={setError}
        refresh={refresh}
        fixing={fixing}
        choose={choose}
      />
      {emulatorOf(game, emulators)?.installed && (
        <EmulatorSettings
          key={`${game.emulator}:${game.core ?? ""}`} // another emulator or core, other settings and values
          emulator={emulatorOf(game, emulators)!}
          emulators={emulators}
          system={game.system}
          core={emulatorOf(game, emulators)!.cores?.find((c) => c.id === game.core)}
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
  optionalFiles: number;
  setError: (e?: CliError) => void;
  refresh: () => Promise<void>;
  fixing: boolean;
  choose: <T>(change: Promise<T>) => Promise<T>; // tells the page that another emulator or core is being set
}

// Advanced: this game on another emulator than its system's (e.g. one game on the GCC build), and with another core
// than its platform's when a frontend (RetroArch) runs it; then the way to the page of what runs it.
function EmulatorChoice(props: ChoiceProps) {
  const { game, emulators, optionalFiles, setError, refresh, fixing, choose } = props;
  const choices = choicesFor(game, emulators);
  const passedOver = emulators.find((e) => e.id === game.unsupported_by);
  const choosesCore = !!emulatorOf(game, emulators)?.cores && !!game.core;
  const chooses = choices.length > 1 || choosesCore;
  if (!chooses && !emulatorOf(game, emulators)) return null;
  const change = async (emulator: string | null, core?: string) => {
    setError(undefined);
    const result = await cli.gamesUse(game.path, emulator, core);
    if (!result.ok) setError(result.error);
    await refresh();
  };
  const use = (emulator: string | null, core?: string) => choose(change(emulator, core));
  // The platform's core keeps the game's own emulator, when it has one.
  const useCore = (core: string | null) =>
    use(core || game.emulator_choice === "game" ? game.emulator! : null, core ?? undefined);
  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t(chooses ? "game.emulator" : "system.emulator")}</DialogControlsSectionHeader>
      {choices.length > 1 && (
        <DropdownItem
          label={t("system.emulator")}
          menuLabel={t("system.emulator")}
          description={passedOver ? t("game.unsupported_by", { emulator: passedOver.name }) : t("game.emulator_help")}
          disabled={fixing}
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
      )}
      {choosesCore && (
        <CoreChoice
          emulator={emulatorOf(game, emulators)!}
          system={game.system}
          selected={game.core_choice === "game" ? (game.core ?? null) : null}
          inherit={t("game.system_core")}
          busy={fixing}
          onChange={useCore}
        />
      )}
      <RunnerRow build={game.emulator} core={game.core} emulators={emulators} optionalFiles={optionalFiles} />
    </DialogControlsSection>
  );
}
