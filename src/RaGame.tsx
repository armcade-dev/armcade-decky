import { DialogControlsSection, DialogControlsSectionHeader, Field, Navigation, ProgressBarWithInfo } from "@decky/ui";
import { useEffect, useState } from "react";
import * as cli from "./cli";
import type { CliError, RaGame, RaProgress, RaShow } from "./cli";
import { Loading, tappable } from "./common";
import { errorText, t, tn } from "./i18n";
import { forgetRaIfChanged } from "./library";
import { achievementsRoute, RETROACHIEVEMENTS } from "./routes";
import { progressPercent, raSection } from "./raView";
import type { RaSection as Section } from "./raView";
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

// "20 of 89 achievements · 18 in hardcore"
export const progressText = (game: RaGame, progress: RaProgress) =>
  [
    tn("ra.progress", game.achievements, { unlocked: progress.unlocked }),
    ...(progress.unlocked_hardcore > 0 ? [t("ra.in_hardcore", { count: progress.unlocked_hardcore })] : []),
  ].join(" · ");

// What stands beside a game's known achievements: a way to sign in, or why they may be out of date.
export function RaNotices({ section }: { section: Extract<Section, { kind: "game" }> }) {
  return (
    <>
      {!section.signedIn && <Field label={t("ra.sign_in_progress")} {...signIn} />}
      {section.notice?.code === "auth_failed" && <Field label={t("ra.sign_in_again")} {...signIn} />}
      {section.notice?.code === "download_failed" && <Field focusable description={t("ra.offline_progress")} />}
    </>
  );
}

// A game's RetroAchievements on its page: progress signed in, the set signed out, or why there are none.
export function RaSection({ appid, path }: { appid: number; path: string }) {
  const show = useRaShow(path, appid);
  if (show && "code" in show) return null; // the page's overview says why the file cannot be read
  const section = show && raSection(show);
  if (section?.kind === "none") return null;
  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>RetroAchievements</DialogControlsSectionHeader>
      {section === undefined && <Loading />}
      {section?.kind === "note" && <Field focusable description={noteText(section.error)} />}
      {section?.kind === "game" && (
        <>
          {section.progress ? (
            <ProgressBarWithInfo
              focusable
              nProgress={progressPercent(section.game, section.progress)}
              label={progressText(section.game, section.progress)}
            />
          ) : (
            <Field focusable description={tn("ra.set", section.game.achievements, { points: section.game.points })} />
          )}
          {section.story && (
            <Field
              focusable
              description={
                section.story.beaten_hardcore
                  ? t("ra.beaten_hardcore")
                  : section.story.beaten
                    ? t("ra.beaten")
                    : [
                        t("ra.story", { unlocked: section.story.unlocked, total: section.story.total }),
                        ...(section.next ? [t("ra.next", { title: section.next.title })] : []),
                      ].join(" · ")
              }
            />
          )}
          {!!section.progress?.missable_locked && (
            <Field focusable description={tn("ra.missable", section.progress.missable_locked)} />
          )}
          {!!show?.achievements?.length && (
            <Field
              label={t("ra.view_all")}
              focusable
              {...tappable}
              onActivate={() => Navigation.Navigate(achievementsRoute(appid))}
            />
          )}
          <RaNotices section={section} />
        </>
      )}
    </DialogControlsSection>
  );
}
