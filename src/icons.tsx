import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { IconType } from "react-icons";
import { FaArrowCircleDown, FaCheckCircle, FaExclamationTriangle, FaGamepad } from "react-icons/fa";
import { artworkChanges } from "./artwork";
import { emulatorIcon } from "./cli";
import { platformIcons } from "./platformIcons";
import { coverUrls } from "./steam";
import { useStore } from "./useStore";

// The consoles drawn with another's icon: the set has none of their own.
const ICON_OF: Record<string, string> = { switch2: "switch" };

// A console's icon from RetroArch's XMB monochrome set, in the text's colour; a pad for one the set lacks.
export function PlatformIcon({ system }: { system: string }) {
  const icon = platformIcons[ICON_OF[system] ?? system];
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

// Icons read once per file: they change only with the emulator's version, which changes the path.
const loaded = new Map<string, Promise<string | null>>();

// An emulator's own icon, read from what is installed (the CLI names the file); until it loads, or for one that
// is not installed or carries none, its initial on a colour of its own. Armcade ships nobody's logo.
export function EmulatorIcon({ name, icon }: { name: string; icon?: string }) {
  const [image, setImage] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    setImage(null);
    if (icon) {
      if (!loaded.has(icon)) loaded.set(icon, emulatorIcon(icon));
      loaded.get(icon)!.then((data) => current && setImage(data));
    }
    return () => {
      current = false;
    };
  }, [icon]);
  if (image) return <img src={image} alt="" style={{ width: "1.6em", height: "1.6em", objectFit: "contain" }} />;
  let hue = 0;
  for (const c of name) hue = (hue * 31 + c.charCodeAt(0)) % 360;
  const style = {
    width: "1.6em",
    height: "1.6em",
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

// Steam's blue, for what is new or next.
export const UPDATE_COLOR = "#1a9fff";

export type Tone = "ok" | "warn" | "update";

const TONES: Record<Tone, [IconType, string]> = {
  ok: [FaCheckCircle, "#59bf40"],
  warn: [FaExclamationTriangle, "#ffc82c"],
  update: [FaArrowCircleDown, UPDATE_COLOR],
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

// Armcade's mark in the text's colour and size: the brand's small variant (site/brand), made for icon sizes.
export function ArmcadeIcon() {
  return (
    <svg viewBox="0 0 64 64" width="1em" height="1em" role="img" aria-label="Armcade">
      <path
        d="M8 56 L32 10 L56 56"
        fill="none"
        stroke="currentColor"
        strokeWidth="11"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <polygon
        points="26,38 26,56 42,47"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// Armcade's full mark (site/brand, armcade-mark-mono-white.svg) in the text's colour, `size` pixels wide: the one
// with the horizon lines, for where it is shown large.
export function ArmcadeMark({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} role="img" aria-label="Armcade">
      <defs>
        <mask id="armcade-horizon" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
          <rect width="64" height="64" fill="#fff" />
          <g fill="none" stroke="#000">
            <path d="M-2 31.1 Q32 38.6 66 31.1" strokeWidth="1.2" />
            <path d="M-2 37.3 Q32 44.8 66 37.3" strokeWidth="1.6" />
            <path d="M-2 43.5 Q32 51 66 43.5" strokeWidth="2.1" />
            <path d="M-2 49.8 Q32 57.3 66 49.8" strokeWidth="2.6" />
            <path d="M-2 55.6 Q32 63.1 66 55.6" strokeWidth="3" />
          </g>
        </mask>
      </defs>
      <path
        d="M8 56 L32 10 L56 56"
        fill="none"
        stroke="currentColor"
        strokeWidth="11"
        strokeLinecap="round"
        strokeLinejoin="round"
        mask="url(#armcade-horizon)"
      />
      <polygon
        points="26,38 26,56 42,47"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// A game's cover as Steam has it, `width` wide; `fallback` when it has none or it cannot be loaded.
export function Cover({ appid, fallback, width = 44 }: { appid: number; fallback: ReactNode; width?: number }) {
  useStore(artworkChanges); // artwork arrives in the background, after the game is listed
  const urls = coverUrls(appid);
  const [failed, setFailed] = useState(0);
  if (failed >= urls.length) return <>{fallback}</>;
  return (
    <img
      src={urls[failed]}
      loading="lazy"
      alt=""
      onError={() => setFailed(failed + 1)}
      style={{
        width: `${width}px`,
        height: `${1.5 * width}px`, // Steam's portrait covers are 600x900
        objectFit: "cover",
        borderRadius: "3px",
        display: "block",
      }}
    />
  );
}
