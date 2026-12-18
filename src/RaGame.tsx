import { DialogControlsSection, DialogControlsSectionHeader, Field, Navigation, ProgressBar } from "@decky/ui";
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import * as cli from "./cli";
import type { CliError, RaAchievement, RaShow, RaStory } from "./cli";
import { Loading, tappable } from "./common";
import { errorText, t, tn } from "./i18n";
import { forgetRaIfChanged } from "./library";
import { achievementsRoute, RETROACHIEVEMENTS } from "./routes";
import { earnedPoints, progressPercent, raSection, shownPercent, storySegments } from "./raView";
import type { RaSection as Section, StorySegment } from "./raView";
import { createStore } from "./store";
import { useStore } from "./useStore";

// The last `ra show` answer for each file, kept when the game's page is left: shown at once on coming back while the
// next one loads, and read by the game's achievements page without asking again.
const shows = createStore<ReadonlyMap<string, RaShow | CliError>>(new Map());

export function useKnownRaShow(path: string): RaShow | CliError | undefined {
  return useStore(shows).get(path);
}

// After a sign in or out the answers are another account's: they go, and the pages open read again.
const account = createStore(0);
export function forgetRaShows() {
  shows.set(new Map());
  account.set(account.get() + 1);
}

// A file's achievements, read again on each visit to its page and, with its appid, each time the game stops: the
// page stays open while it runs.
export function useRaShow(path: string, appid?: number): RaShow | CliError | undefined {
  const [played, setPlayed] = useState(0);
  const signedInAs = useStore(account);
  useEffect(() => {
    if (appid === undefined) return;
    const registration = SteamClient.GameSessions.RegisterForAppLifetimeNotifications((n) => {
      if (n.unAppID === appid && !n.bRunning) setPlayed((p) => p + 1);
    });
    return () => registration.unregister();
  }, [appid]);
  useEffect(() => {
    const keep = (answer: RaShow | CliError) => shows.set(new Map(shows.get()).set(path, answer));
    cli
      .raShow(path)
      .then((answer) => {
        keep(answer.ok ? answer.data : answer.error);
        // A game played since may have unlocked some: the Games list's marks follow.
        if (answer.ok) forgetRaIfChanged(path, answer.data.progress);
      })
      .catch((e) => {
        // The backend failed: the section goes, rather than loading for ever.
        console.warn("Armcade: RetroAchievements of", path, e);
        keep({ code: "internal", message: String(e) });
      });
  }, [path, played, signedInAs]);
  return useKnownRaShow(path);
}

const signIn = { focusable: true, ...tappable, onActivate: () => Navigation.Navigate(RETROACHIEVEMENTS) };

// Why a file has no achievements to show. Offline with nothing known: not the download's address, which says
// nothing to the user.
export const noteText = (error: CliError) =>
  error.code === "download_failed" ? t("ra.offline_unreachable") : errorText(error);

type GameSection = Extract<Section, { kind: "game" }>;

// Steam's look: its blue, its dimmed grey, on its panels. Blip's layout (docs/ux.md, principle 5).
export const BLUE = "#1a9fff";
const GOLD = "#d4a017";
export const bright: CSSProperties = { color: "#fff" };
export const dim: CSSProperties = { color: "#8b929a" };
const caps: CSSProperties = { fontSize: "0.75em", letterSpacing: "0.12em", textTransform: "uppercase" };
const oneLine: CSSProperties = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
const block: CSSProperties = { fontSize: "16px", lineHeight: 1.4 };

// What stands beside a game's known achievements: a way to sign in, or why they may be out of date.
function RaNotices({ section }: { section: GameSection }) {
  return (
    <>
      {!section.signedIn && <Field label={t("ra.sign_in_progress")} {...signIn} />}
      {section.notice?.code === "auth_failed" && <Field label={t("ra.sign_in_again")} {...signIn} />}
      {section.notice?.code === "download_failed" && <Field focusable description={t("ra.offline_progress")} />}
    </>
  );
}

// The head of a game's achievements, on its page and on the full list: the summary card, what may be out of date,
// and the story. onOpen: A on the card opens the full list.
export function RaHeader(props: { section: GameSection; achievements?: RaAchievement[]; onOpen?: () => void }) {
  const { section } = props;
  return (
    <>
      <Field
        focusable
        {...(props.onOpen ? { ...tappable, onActivate: props.onOpen } : {})}
        description={<Summary section={section} achievements={props.achievements} />}
      />
      <RaNotices section={section} />
      {section.story && (
        <Field
          focusable
          description={<Story section={section} story={section.story} achievements={props.achievements} />}
        />
      )}
    </>
  );
}

// "20 / 89", "22 % · 90 / 713 pts", the bar, "20 in hardcore · 4 missable left". Signed out: the set's size.
function Summary({ section, achievements }: { section: GameSection; achievements?: RaAchievement[] }) {
  const { game, progress } = section;
  if (!progress) {
    return <div style={{ ...block, ...bright }}>{tn("ra.set", game.achievements, { points: game.points })}</div>;
  }
  const percent = progressPercent(game, progress);
  const points = achievements
    ? t("ra.earned_points", { earned: earnedPoints(achievements), points: game.points })
    : tn("ra.points", game.points);
  const notes = [
    ...(progress.unlocked_hardcore > 0 ? [t("ra.in_hardcore", { count: progress.unlocked_hardcore })] : []),
    ...(progress.missable_locked ? [tn("ra.missable", progress.missable_locked)] : []),
  ];
  return (
    <div style={block}>
      <div style={{ display: "flex", alignItems: "baseline", gap: "8px", marginBottom: "8px" }}>
        <span style={{ ...bright, fontSize: "2.4em", fontWeight: "bold", lineHeight: 1 }}>{progress.unlocked}</span>
        <span style={{ ...dim, fontSize: "1.2em" }}>/ {game.achievements}</span>
        <span style={{ ...dim, marginLeft: "auto" }}>
          {t("ra.percent", { percent: shownPercent(game, progress) })} · {points}
        </span>
      </div>
      <ProgressBar nProgress={percent} />
      {notes.length > 0 && <div style={{ ...dim, marginTop: "8px" }}>{notes.join(" · ")}</div>}
    </div>
  );
}

const SEGMENT: Record<StorySegment, string> = {
  earned: BLUE,
  locked: "rgba(255, 255, 255, 0.15)",
  win: "rgba(255, 255, 255, 0.15)",
  win_earned: GOLD,
};

// STORY 1 of 2 and the next milestone, or Beaten, over a bar of its steps as wide as the row.
function Story(props: { section: GameSection; story: RaStory; achievements?: RaAchievement[] }) {
  const { section, story } = props;
  const beaten = story.beaten_hardcore ? t("ra.beaten_hardcore") : story.beaten ? t("ra.beaten") : undefined;
  return (
    <div style={block}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: "16px", marginBottom: "8px" }}>
        <div style={{ flexShrink: 0 }}>
          <div style={{ ...dim, ...caps }}>{t("ra.story")}</div>
          <span style={{ ...bright, fontWeight: "bold" }}>
            {t("ra.story_count", { unlocked: story.unlocked, total: story.total })}
          </span>
          {story.unlocked_hardcore !== story.unlocked && (
            <span style={dim}>
              {" · "}
              {t("ra.story_hardcore", { unlocked: story.unlocked_hardcore, total: story.total })}
            </span>
          )}
        </div>
        <div style={{ marginLeft: "auto", minWidth: 0, textAlign: "right" }}>
          {beaten ? (
            <div style={{ ...bright, fontWeight: "bold" }}>{beaten}</div>
          ) : (
            section.next && (
              <>
                <div style={{ ...caps, color: BLUE }}>{t("ra.next")}</div>
                <div style={{ ...bright, ...oneLine, fontWeight: "bold" }}>{section.next.title}</div>
              </>
            )
          )}
        </div>
      </div>
      <div style={{ display: "flex", gap: "3px" }}>
        {storySegments(story, props.achievements).map((segment, i) => (
          <div key={i} style={{ flex: 1, height: "8px", borderRadius: "2px", background: SEGMENT[segment] }} />
        ))}
      </div>
    </div>
  );
}

// Up to six unlocked badges, then the way to the full list.
function Preview({ achievements, onOpen }: { achievements: RaAchievement[]; onOpen: () => void }) {
  const badges = achievements.filter((a) => a.unlocked).slice(0, 6);
  return (
    <Field
      focusable
      {...tappable}
      onActivate={onOpen}
      description={
        <div style={{ ...block, display: "flex", alignItems: "center", gap: "8px" }}>
          {badges.map((a) => (
            <img key={a.id} src={a.badge} alt="" style={{ width: "48px", height: "48px", borderRadius: "4px" }} />
          ))}
          <span style={{ ...bright, marginLeft: badges.length ? "8px" : 0 }}>{t("ra.view_all")}</span>
        </div>
      }
    />
  );
}

// A game's RetroAchievements on its page: progress signed in, the set signed out, or why there are none.
export function RaSection({ appid, path }: { appid: number; path: string }) {
  const show = useRaShow(path, appid);
  if (show && "code" in show) return null; // the page's overview says why the file cannot be read
  const section = show && raSection(show);
  if (section?.kind === "none") return null;
  const achievements = show?.achievements?.length ? show.achievements : undefined;
  const open = achievements && (() => Navigation.Navigate(achievementsRoute(appid)));
  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>RetroAchievements</DialogControlsSectionHeader>
      {section === undefined && <Loading />}
      {section?.kind === "note" && <Field focusable description={noteText(section.error)} />}
      {section?.kind === "game" && (
        <>
          <RaHeader section={section} achievements={achievements} onOpen={open} />
          {achievements && open && <Preview achievements={achievements} onOpen={open} />}
        </>
      )}
    </DialogControlsSection>
  );
}
