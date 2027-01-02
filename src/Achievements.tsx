import { DialogControlsSection, Field, Focusable, GamepadEvent } from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { FaCheck } from "react-icons/fa";
import * as cli from "./cli";
import type { CliError, RaAchievement, RaShow } from "./cli";
import { Loading, SubPage } from "./common";
import { errorText, t, tn } from "./i18n";
import type { UiKey } from "./i18n/en";
import { bright, dim, noteText, RaHeader, useKnownRaShow, useRaShow } from "./RaGame";
import { BLUE } from "./styles";
import { achievementNotes, achievementTabs, inTab, raSection, rarityText } from "./raView";
import type { AchievementTab } from "./raView";
import { armcadeGame } from "./steam";
import { stepTab, Tabs } from "./Tabs";
import type { Tab } from "./Tabs";

// A game's achievements, laid out as Blip does: the summary and the story, then the list by tabs (L1, R1).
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
  // The game's own name once it is known.
  const known = useKnownRaShow(typeof path === "string" ? path : "");
  const title = (known && !("code" in known) && known.game?.title) || t("ra.achievements");
  return (
    <SubPage title={title}>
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

const TAB_LABELS: Record<AchievementTab, UiKey> = {
  all: "ra.all",
  pending: "ra.pending",
  earned: "ra.earned",
  story: "ra.story",
  missable: "ra.missables",
};

function List({ show }: { show: RaShow | CliError }) {
  const [tab, setTab] = useState<AchievementTab>("all");
  // The row in focus goes away with its tab, and Steam would send the focus off to the sidebar: after a move with
  // the bumpers the new tab's first row takes it.
  const rows = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    rows.current?.querySelector<HTMLElement>("[tabindex]")?.focus();
  }, [tab]);
  if ("code" in show) return <Field focusable description={errorText(show)} />;
  const section = raSection(show);
  if (section.kind !== "game") {
    const error = section.kind === "note" ? section.error : show.problems[0];
    return error ? <Field focusable description={noteText(error)} /> : null;
  }
  const list = show.achievements ?? [];
  const tabs: Tab[] = achievementTabs(list).map(({ id, count }) => ({
    id,
    label: t(TAB_LABELS[id]),
    count,
  }));
  const active = tabs.some((x) => x.id === tab) ? tab : "all";
  const bumpers = (e: GamepadEvent) => {
    const next = stepTab(tabs, active, e);
    if (!next || next.id === tab) return;
    refocus.current = !!rows.current?.contains(rows.current.ownerDocument.activeElement);
    setTab(next.id as AchievementTab);
  };
  return (
    <Focusable onButtonDown={bumpers}>
      <DialogControlsSection>
        <RaHeader section={section} achievements={list.length ? list : undefined} />
        {list.length > 0 && <Tabs tabs={tabs} active={active} onChange={(id) => setTab(id as AchievementTab)} />}
        <div ref={rows}>
          {inTab(list, active).map((a) => (
            <Row key={a.id} achievement={a} />
          ))}
        </div>
      </DialogControlsSection>
    </Focusable>
  );
}

const chip: CSSProperties = { fontSize: "0.7em", fontWeight: "bold", letterSpacing: "0.06em" };

// Blip's row: the badge, the title with its marks over the description, and the points at the end.
function Row({ achievement: a }: { achievement: RaAchievement }) {
  const { rarity, hardcore, type } = achievementNotes(a);
  return (
    <Field
      focusable
      description={
        <div style={{ display: "flex", alignItems: "center", gap: "16px", fontSize: "16px", lineHeight: 1.4 }}>
          <img
            src={a.unlocked ? a.badge : a.badge_locked}
            alt=""
            style={{ width: "64px", height: "64px", borderRadius: "4px", flexShrink: 0 }}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "baseline", flexWrap: "wrap", columnGap: "10px" }}>
              <span style={{ ...bright, fontWeight: "bold" }}>{a.title}</span>
              {hardcore && <span style={{ ...chip, color: BLUE }}>{t("ra.hardcore")}</span>}
              {type && <span style={{ ...chip, ...dim, textTransform: "uppercase" }}>{t(type)}</span>}
            </div>
            <div style={dim}>{a.description}</div>
          </div>
          <div style={{ flexShrink: 0, textAlign: "right" }}>
            {a.unlocked && <FaCheck style={{ color: BLUE }} />}
            <div style={bright}>{tn("ra.points", a.points)}</div>
            <div style={{ ...dim, fontSize: "0.85em" }}>{t("ra.rarity", { percent: rarityText(rarity) })}</div>
          </div>
        </div>
      }
    />
  );
}
