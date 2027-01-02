import { DialogButton, Focusable, PanelSectionRow } from "@decky/ui";
import { type ReactNode, useEffect, useRef } from "react";
import { FaTimes } from "react-icons/fa";
import * as cli from "./cli";
import { useActions, useBuildsRunning } from "./common";
import { installJob } from "./fixes";
import { errorText, t } from "./i18n";
import { ArmcadeIcon, EmulatorIcon, ToneIcon } from "./icons";
import { emulatorRoute, open } from "./navigation";
import { Bar, PanelRow, RowField } from "./PanelRow";
import type { PluginUpdate } from "./pluginUpdate";
import { BLUE, oneLine } from "./styles";
import type { UpdateRow } from "./updateRows";
import { installPluginUpdate, updateEmulator } from "./updates";

// From one version to the next, in figures of one width. A nightly's name may fill the panel: the new one goes below
// then, and is cut at the panel's width.
function Versions({ from, to }: { from?: string; to: string }) {
  const cut = { ...oneLine, maxWidth: "100%" };
  return (
    <div style={{ display: "flex", flexWrap: "wrap", columnGap: "6px", fontFamily: "monospace" }}>
      {from && <span style={{ ...cut, opacity: 0.7 }}>{from}</span>}
      <span style={{ ...cut, color: BLUE, fontWeight: "bold" }}>→ {to}</span>
    </div>
  );
}

// Armcade's own: Decky asks, shows the progress and replaces the plugin.
export const PluginUpdateRow = ({ update }: { update: PluginUpdate }) => (
  <PanelRow
    icon={<ArmcadeMarkIcon />}
    title="Armcade"
    detail={<Versions from={update.current} to={update.version} />}
    end={<ToneIcon tone="update" />}
    onActivate={() => installPluginUpdate(update)}
    onOKActionDescription={t("updates.update")}
  />
);

// Armcade's mark, as large as the emulators' icons.
export const ArmcadeMarkIcon = () => (
  <div style={{ fontSize: "22px", display: "flex" }}>
    <ArmcadeIcon />
  </div>
);

interface Props {
  row: UpdateRow;
  waiting: boolean; // a game is being prepared with it
  reading: boolean; // what was just installed is being read
  names: Record<string, string>;
}

// An emulator's update, taken in its row. The job is the one its page shows: it goes on with the panel closed.
export function EmulatorUpdateRow({ row: { update, build, done }, waiting, reading, names }: Props) {
  const actions = useActions(installJob({ build: build.id, buildMissing: true, cores: [] }));
  const held = useBuildsRunning([build.id]); // by that job, or by a file being added
  const job = waiting ? undefined : actions.job; // a preparation's: its own row shows it
  const { error } = actions;
  const ready = !done && !held && !reading;
  const start = () =>
    actions.runJob(t("system.updating", { emulator: build.name }), (j) => updateEmulator(j, build.id));

  // The cancel button goes with the job: the focus it had goes back to the row, or the pad would be nowhere. Seen while
  // drawing, as the button is still there: once it is gone Steam has moved the focus.
  const row = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLDivElement>(null);
  const focusLost = useRef(false);
  if (!job && cancel.current?.contains(cancel.current.ownerDocument.activeElement)) focusLost.current = true;
  useEffect(() => {
    if (job || !focusLost.current) return;
    focusLost.current = false;
    row.current?.querySelector<HTMLElement>("[tabindex]")?.focus();
  });

  let detail: ReactNode = <Versions from={build.current?.version} to={update.latest} />;
  if (job) detail = <Bar progress={job.progress} />;
  else if (done) detail = t("updates.done", { version: build.current?.version ?? update.latest });
  else if (error) detail = errorText(error, names);
  else if (waiting) detail = t("updates.waiting");

  return (
    <PanelSectionRow>
      {/* The gap: a focused row's highlight runs 16px past it. */}
      <Focusable flow-children="row" style={{ display: "flex", alignItems: "center", gap: "24px" }}>
        {/* The row stays while it updates, so that it keeps the focus: a second press must not cancel. */}
        <div ref={row} style={{ flex: 1, minWidth: 0 }}>
          <RowField
            icon={<EmulatorIcon name={build.name} icon={build.current?.icon} />}
            title={build.name}
            detail={detail}
            end={!job && !waiting && <ToneIcon tone={done ? "ok" : error ? "warn" : "update"} />}
            onActivate={ready ? start : undefined}
            onOKActionDescription={ready ? t("updates.update") : undefined}
            onOptionsButton={() => open(emulatorRoute(update.adapter))}
            onOptionsActionDescription={t("emulators.details")}
          />
        </div>
        {job && (
          <div ref={cancel} style={{ flexShrink: 0 }}>
            <DialogButton
              style={{ width: "40px", minWidth: 0, padding: "10px 0" }}
              onClick={() => cli.jobCancel(job.id)}
              onOKActionDescription={t("import.cancel")}
            >
              <FaTimes />
            </DialogButton>
          </div>
        )}
      </Focusable>
    </PanelSectionRow>
  );
}
