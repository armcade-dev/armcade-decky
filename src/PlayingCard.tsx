import { Field, PanelSectionRow } from "@decky/ui";
import type { CSSProperties } from "react";
import { FaGamepad } from "react-icons/fa";
import type { RaAchievement } from "./cli";
import { tappable } from "./common";
import { Cover } from "./icons";
import { t } from "./i18n";
import { achievementsRoute, gameRoute, open } from "./navigation";
import { Bar } from "./PanelRow";
import { bright, caps, dim, StoryBar, useRaShow } from "./RaGame";
import { standing } from "./raView";
import type { Shortcut } from "./steam";
import { BLUE } from "./styles";

const COVER = 60;

const clamped = (rows: number): CSSProperties => ({
  display: "-webkit-box",
  WebkitBoxOrient: "vertical",
  WebkitLineClamp: rows,
  overflow: "hidden",
});

// The game running: its cover, how far its story is and the achievement that comes next, in one card that opens its
// page (Y, its achievements). Signed out, or for a game with none, the cover and the name.
export function PlayingCard({ game }: { game: Shortcut }) {
  const show = useRaShow(game.path);
  const known = show && !("code" in show) ? show : undefined;
  const at = known && standing(known);
  const story = at?.next && known?.story;
  return (
    <PanelSectionRow>
      <Field
        focusable
        bottomSeparator="none"
        {...tappable}
        onActivate={() => open(gameRoute(game.appid))}
        onOKActionDescription={t("emulators.details")}
        onOptionsButton={at && (() => open(achievementsRoute(game.appid)))}
        onOptionsActionDescription={at && t("ra.achievements")}
        description={
          <div style={{ fontSize: "13px", lineHeight: 1.35 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
              <div style={{ width: COVER, flexShrink: 0, display: "flex", justifyContent: "center", fontSize: "28px" }}>
                <Cover appid={game.appid} width={COVER} fallback={<FaGamepad />} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ ...bright, ...clamped(2), fontSize: "18px", lineHeight: 1.2, fontWeight: "bold" }}>
                  {game.name}
                </div>
                {at ? (
                  <>
                    <div style={{ display: "flex", justifyContent: "space-between", margin: "8px 0 6px" }}>
                      <span style={dim}>{t(story ? "ra.story" : "ra.achievements")}</span>
                      <span style={bright}>{t("ra.story_count", { unlocked: at.unlocked, total: at.total })}</span>
                    </div>
                    {story ? (
                      <StoryBar story={story} achievements={known?.achievements} />
                    ) : (
                      <Bar progress={at.unlocked / at.total} percent={false} />
                    )}
                  </>
                ) : (
                  <div style={{ ...dim, marginTop: "4px" }}>{t("game.details")}</div>
                )}
              </div>
            </div>
            {at?.next && <Next achievement={at.next} />}
          </div>
        }
      />
    </PanelSectionRow>
  );
}

const Next = ({ achievement: a }: { achievement: RaAchievement }) => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      gap: "14px",
      marginTop: "12px",
      paddingTop: "12px",
      borderTop: "1px solid rgba(255, 255, 255, 0.1)",
    }}
  >
    <div style={{ width: COVER, flexShrink: 0, display: "flex", justifyContent: "center" }}>
      <img src={a.badge_locked} alt="" style={{ width: "44px", height: "44px", borderRadius: "4px" }} />
    </div>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ ...caps, color: BLUE }}>{t("ra.next")}</div>
      <div style={{ ...bright, ...clamped(2), fontSize: "15px", fontWeight: "bold" }}>{a.title}</div>
      <div style={{ ...dim, ...clamped(3) }}>{a.description}</div>
    </div>
  </div>
);
