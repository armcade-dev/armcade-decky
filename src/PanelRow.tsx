import { Field, type FieldProps, PanelSectionRow, ProgressBar } from "@decky/ui";
import type { CSSProperties, ReactNode } from "react";
import { FaChevronRight } from "react-icons/fa";
import { tappable } from "./common";

const ICON = 24;

// For a line that must not wrap: a folder, a game's title.
export const oneLine: CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };

export interface RowProps extends Omit<FieldProps, "icon" | "label" | "description" | "title" | "children"> {
  icon: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  end?: ReactNode; // what it does at its right: a chevron, as most open a page
}

// The quick access panel's row. Steam's own puts the second line under the icon and the name after it, as wide as it
// is: here the icon has a box, and both lines start at the same column in every row.
export function RowField({ icon, title, detail, end = <FaChevronRight />, ...field }: RowProps) {
  return (
    <Field
      focusable
      bottomSeparator="none"
      {...tappable}
      {...field}
      description={
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div style={{ width: ICON, flexShrink: 0, display: "flex", justifyContent: "center", fontSize: "15px" }}>
            {icon}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: "16px", lineHeight: 1.3, color: "#fff" }}>{title}</div>
            {detail}
          </div>
          {end && <div style={{ flexShrink: 0, display: "flex", fontSize: "15px" }}>{end}</div>}
        </div>
      }
    />
  );
}

export const PanelRow = (props: RowProps) => (
  <PanelSectionRow>
    <RowField {...props} />
  </PanelSectionRow>
);

// How far a job is (0–1; 0 while it does not say).
export function Bar({ progress, percent = true }: { progress: number; percent?: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "6px" }}>
      <div style={{ flex: 1 }}>
        <ProgressBar nProgress={100 * progress} indeterminate={progress === 0} nTransitionSec={0.2} />
      </div>
      {percent && progress > 0 && <span style={{ fontFamily: "monospace" }}>{Math.round(100 * progress)}%</span>}
    </div>
  );
}
