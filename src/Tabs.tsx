import { GamepadButton, GamepadEvent } from "@decky/ui";
import { useEffect, useRef } from "react";
import type { CSSProperties, ReactNode } from "react";

export interface Tab {
  id?: string; // nothing: the tab of everything
  label: ReactNode;
  count: number;
}

const glyph: CSSProperties = {
  flexShrink: 0,
  padding: "2px 7px",
  borderRadius: "4px",
  background: "#fff",
  color: "#0e141b",
  fontSize: "0.8em",
  fontWeight: "bold",
};

// Tabs as Steam's library shows its own: moved between with L1 and R1 wherever the focus is on the page, or by
// touch. Steam's own component takes the bumpers only while the focus is inside it, so the page hands them over
// with stepTab.
export function Tabs(props: { tabs: Tab[]; active?: string; onChange: (id?: string) => void }) {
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

// The tab a bumper press moves to from `active`; none for any other button, or past either end.
export function stepTab(tabs: Tab[], active: string | undefined, e: GamepadEvent): Tab | undefined {
  const by = { [GamepadButton.BUMPER_LEFT]: -1, [GamepadButton.BUMPER_RIGHT]: 1 }[e.detail.button as number];
  return by ? tabs[tabs.findIndex((tab) => tab.id === active) + by] : undefined;
}
