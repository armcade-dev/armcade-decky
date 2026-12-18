import { DialogControlsSection, DialogControlsSectionHeader, Field, ProgressBarWithInfo } from "@decky/ui";
import { useEffect, useState } from "react";
import * as cli from "./cli";
import type { CliError, RaAchievement, RaShow } from "./cli";
import { Loading, SubPage } from "./common";
import { errorText, language, t, tn } from "./i18n";
import { noteText, progressText, RaNotices, useKnownRaShow, useRaShow } from "./RaGame";
import { achievementGroups, achievementNotes, progressPercent, raSection } from "./raView";
import { armcadeGame } from "./steam";

const badge = { width: "48px", height: "48px", borderRadius: "4px", flexShrink: 0 };

// A game's achievements, as Steam's achievements page: the unlocked ones, then the locked ones.
export function AchievementsPage({ appid }: { appid: number }) {
  const [path, setPath] = useState<string | CliError | undefined>();
  useEffect(() => {
    (async () => {
      const shortcut = await armcadeGame(await cli.cliPath(), appid);
      setPath(
        shortcut?.path ?? { code: "not_found", params: { id: String(appid) }, message: `no Armcade game ${appid}` },
      );
    })().catch((e) => {
      // The backend failed: say so, rather than loading for ever.
      console.warn("Armcade: the shortcut of", appid, e);
      setPath({ code: "internal", message: String(e) });
    });
  }, [appid]);
  return (
    <SubPage title={t("ra.achievements")}>
      {path === undefined && <Loading />}
      {typeof path === "object" && <Field focusable description={errorText(path)} />}
      {typeof path === "string" && <Known path={path} />}
    </SubPage>
  );
}

// What the game's page read is shown at once; opened directly, or after a failed reading, it is read here.
function Known({ path }: { path: string }) {
  const known = useKnownRaShow(path);
  return known && !("code" in known) ? <List show={known} /> : <Reading path={path} stale={known} />;
}

// stale: the failed answer read before, not shown again while this reading goes on.
function Reading({ path, stale }: { path: string; stale?: CliError }) {
  const show = useRaShow(path);
  return show && show !== stale ? <List show={show} /> : <Loading />;
}

function List({ show }: { show: RaShow | CliError }) {
  if ("code" in show) return <Field focusable description={errorText(show)} />;
  const section = raSection(show);
  if (section.kind !== "game") {
    const error = section.kind === "note" ? section.error : show.problems[0];
    return error ? <Field focusable description={noteText(error)} /> : null;
  }
  const { game, progress } = section;
  const { unlocked, locked } = achievementGroups(show.achievements ?? []);
  return (
    <>
      <Field
        focusable
        icon={<img src={game.icon} alt="" style={badge} />}
        label={game.title}
        description={tn("ra.points", game.points)}
      />
      {progress && (
        <ProgressBarWithInfo
          focusable
          nProgress={progressPercent(game, progress)}
          label={progressText(game, progress)}
        />
      )}
      <RaNotices section={section} />
      <Group title={t("ra.unlocked")} list={unlocked} />
      <Group title={t("ra.locked")} list={locked} />
    </>
  );
}

function Group({ title, list }: { title: string; list: RaAchievement[] }) {
  if (list.length === 0) return null;
  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{title}</DialogControlsSectionHeader>
      {list.map((a) => (
        <Row key={a.id} achievement={a} />
      ))}
    </DialogControlsSection>
  );
}

function Row({ achievement: a }: { achievement: RaAchievement }) {
  const { rarity, hardcore, type } = achievementNotes(a);
  const notes = [
    t("ra.rarity", { percent: rarity.toLocaleString(language(), { maximumFractionDigits: 1 }) }),
    ...(hardcore ? [t("ra.hardcore")] : []),
    ...(type ? [t(type)] : []),
  ];
  return (
    <Field
      focusable
      icon={<img src={a.unlocked ? a.badge : a.badge_locked} alt="" style={badge} />}
      label={a.title}
      description={
        <>
          <div>{a.description}</div>
          <div style={{ fontSize: "0.85em", opacity: 0.7 }}>{notes.join(" · ")}</div>
        </>
      }
    >
      {tn("ra.points", a.points)}
    </Field>
  );
}
