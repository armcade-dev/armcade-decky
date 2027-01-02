import { DialogButton, Focusable, PanelSectionRow } from "@decky/ui";
import type { ReactNode } from "react";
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
import { installPluginUpdate, updateEmulator, usePluginHeld } from "./updates";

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
export function PluginUpdateRow({ update }: { update: PluginUpdate }) {
  const held = usePluginHeld();
  return (
    <PanelRow
      icon={<ArmcadeMarkIcon />}
      title="Armcade"
      detail={held ? t("updates.held") : <Versions from={update.current} to={update.version} />}
      end={!held && <ToneIcon tone="update" />}
      onActivate={held ? undefined : () => installPluginUpdate(update)}
      onOKActionDescription={held ? undefined : t("updates.update")}
    />
  );
}

// Armcade's mark, as large as the emulators' icons.
export const ArmcadeMarkIcon = () => (
  <div style={{ fontSize: "22px", display: "flex" }}>
    <ArmcadeIcon />
  </div>
);

// The job its page shows: an update goes on with the panel closed.
export const updateJob = (build: string) => installJob({ build, buildMissing: true, cores: [] });

interface Props {
  row: UpdateRow;
  prepared: boolean; // a game is being prepared with it
  playing: boolean; // a game or an emulator of Armcade's runs: it is for later
  reading: boolean; // what was just installed is being read
  names: Record<string, string>;
}

// An emulator's update, taken in its row. The panel keeps its focus as the cancel button comes and goes.
export function EmulatorUpdateRow({ row: { update, build, done }, prepared, playing, reading, names }: Props) {
  const actions = useActions(updateJob(build.id));
  const busy = useBuildsRunning([build.id]); // by that job, or by a file being added
  const job = prepared ? undefined : actions.job; // a preparation's: its own row shows it
  const { error } = actions;
  const ready = !done && !busy && !reading && !playing;
  const start = () =>
    actions.runJob(t("system.updating", { emulator: build.name }), (j) => updateEmulator(j, build.id));

  let detail: ReactNode = <Versions from={build.current?.version} to={update.latest} />;
  if (job) detail = <Bar progress={job.progress} />;
  else if (done) detail = t("updates.done", { version: build.current?.version ?? update.latest });
  else if (prepared) detail = t("updates.waiting");
  else if (error)
    // Maybe of days ago: what there is to take is still said.
    detail = (
      <>
        {detail}
        {errorText(error, names)}
      </>
    );

  return (
    <PanelSectionRow>
      {/* The gap: a focused row's highlight runs 16px past it. */}
      <Focusable
        flow-children="horizontal"
        data-row={build.id}
        style={{ display: "flex", alignItems: "center", gap: "24px" }}
      >
        {/* The row stays while it updates, so that it keeps the focus: a second press must not cancel. */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <RowField
            icon={<EmulatorIcon name={build.name} icon={build.current?.icon} />}
            title={build.name}
            detail={detail}
            end={!job && !prepared && <ToneIcon tone={done ? "ok" : error ? "warn" : "update"} />}
            onActivate={ready ? start : undefined}
            onOKActionDescription={ready ? t("updates.update") : undefined}
            onOptionsButton={() => open(emulatorRoute(update.adapter))}
            onOptionsActionDescription={t("emulators.details")}
          />
        </div>
        {job && (
          <div style={{ flexShrink: 0 }}>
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
