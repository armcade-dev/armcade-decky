import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import { FaArrowCircleUp, FaCheckCircle, FaExclamationTriangle, FaGamepad } from "react-icons/fa";
import { platformIcons } from "./platformIcons";

// A console's icon from RetroArch's XMB monochrome set, in the text's colour; a pad for one the set lacks.
export function PlatformIcon({ system }: { system: string }) {
  const icon = platformIcons[system];
  if (!icon) return <FaGamepad />;
  return (
    <svg
      viewBox={icon.viewBox}
      width="1.6em"
      height="1.6em"
      fill="currentColor"
      dangerouslySetInnerHTML={{ __html: icon.body }}
    />
  );
}

// Emulators' logos are their projects' own: each gets its initial on a colour of its own instead.
export function EmulatorIcon({ name }: { name: string }) {
  let hue = 0;
  for (const c of name) hue = (hue * 31 + c.charCodeAt(0)) % 360;
  const style = {
    width: "1.5em",
    height: "1.5em",
    borderRadius: "4px",
    background: `hsl(${hue} 45% 38%)`,
    color: "#fff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 700,
  };
  return <div style={style}>{name.charAt(0).toLocaleUpperCase()}</div>;
}

export type Tone = "ok" | "warn" | "update";

const TONES: Record<Tone, [IconType, string]> = {
  ok: [FaCheckCircle, "#59bf40"],
  warn: [FaExclamationTriangle, "#ffc82c"],
  update: [FaArrowCircleUp, "#1a9fff"],
};

export function ToneIcon({ tone }: { tone: Tone }) {
  const [Icon, color] = TONES[tone];
  return <Icon color={color} />;
}

// A row's state at its right: all well, something to fix, an update to take.
export function State({ tone, children }: { tone: Tone; children?: ReactNode }) {
  return (
    <span style={{ display: "flex", alignItems: "center", gap: "8px", whiteSpace: "nowrap" }}>
      <ToneIcon tone={tone} />
      {children}
    </span>
  );
}
