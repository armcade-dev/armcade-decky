import { DialogButton, Field, Focusable, PanelSectionRow, ProgressBar } from "@decky/ui";
import type { ReactNode } from "react";
import { FaTimes } from "react-icons/fa";
import * as cli from "./cli";
import { tappable, useActions, useBuildsRunning } from "./common";
import { installJob } from "./fixes";
import { errorText, t } from "./i18n";
import { ArmcadeIcon, EmulatorIcon, ToneIcon, UPDATE_COLOR } from "./icons";
import { emulatorRoute, open } from "./navigation";
import type { PluginUpdate } from "./pluginUpdate";
import type { UpdateRow } from "./updateRows";
import { installPluginUpdate, updateEmulator } from "./updates";

// From one version to the next, in figures of one width. A nightly's name may fill the panel: the new one goes below
// then, and is cut at the panel's width.
function Versions({ from, to }: { from?: string; to: string }) {
  const cut = { overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" } as const;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", columnGap: "6px", fontFamily: "monospace", whiteSpace: "nowrap" }}>
      {from && <span style={{ ...cut, opacity: 0.7 }}>{from}</span>}
      <span style={{ ...cut, color: UPDATE_COLOR, fontWeight: "bold" }}>→ {to}</span>
    </div>
  );
}

function Bar({ progress }: { progress: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "6px" }}>
      <div style={{ flex: 1 }}>
        <ProgressBar nProgress={100 * progress} indeterminate={progress === 0} nTransitionSec={0.2} />
      </div>
      {progress > 0 && <span style={{ fontFamily: "monospace" }}>{Math.round(100 * progress)}%</span>}
    </div>
  );
}

// Armcade's own: Decky asks, shows the progress and replaces the plugin.
export function PluginUpdateRow({ update }: { update: PluginUpdate }) {
  return (
    <PanelSectionRow>
      <Field
        focusable
        icon={
          <div style={{ fontSize: "1.6em", display: "flex" }}>
            <ArmcadeIcon />
          </div>
        }
        label="Armcade"
        description={<Versions from={update.current} to={update.version} />}
        {...tappable}
        onActivate={() => installPluginUpdate(update)}
        onOKActionDescription={t("updates.update")}
      >
        <ToneIcon tone="update" />
      </Field>
    </PanelSectionRow>
  );
}

interface Props {
  row: UpdateRow;
  inUse: boolean; // a game or an emulator of Armcade's runs: the CLI does not check before replacing its files
  reading: boolean; // what was just installed is being read
  names: Record<string, string>;
}

// An emulator's update, taken in its row. The job is the one its page shows: it goes on with the panel closed.
export function EmulatorUpdateRow({ row: { update, build, done }, inUse, reading, names }: Props) {
  const actions = useActions(installJob({ build: build.id, buildMissing: true, cores: [] }));
  const held = useBuildsRunning([build.id]); // by that job, or by a file being added
  const { job, error } = actions;
  const ready = !done && !held && !reading && !inUse;
  const updating = t("system.updating", { emulator: build.name });
  const start = () => actions.runJob(updating, (j) => updateEmulator(j, build.id));

  let description: ReactNode = <Versions from={build.current?.version} to={update.latest} />;
  if (job)
    description = (
      <>
        {/* The bar says an update runs; a game being prepared with the build says so, as the button stops it. */}
        {job.text !== updating && job.text}
        <Bar progress={job.progress} />
      </>
    );
  else if (done) description = t("updates.done", { version: update.latest });
  else if (error) description = errorText(error, names);
  else if (inUse)
    description = (
      <>
        {description}
        {t("updates.in_use")}
      </>
    );

  return (
    <PanelSectionRow>
      {/* The gap: a focused row's highlight runs 16px past it. */}
      <Focusable flow-children="row" style={{ display: "flex", alignItems: "center", gap: "24px" }}>
        {/* The row stays while it updates, so that it keeps the focus: a second press must not cancel. */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <Field
            focusable
            icon={<EmulatorIcon name={build.name} icon={build.current?.icon} />}
            label={build.name}
            description={description}
            {...tappable}
            onActivate={ready ? start : undefined}
            onOKActionDescription={ready ? t("updates.update") : undefined}
            onOptionsButton={() => open(emulatorRoute(update.adapter))}
            onOptionsActionDescription={t("emulators.details")}
          >
            {!job && <ToneIcon tone={done ? "ok" : error ? "warn" : "update"} />}
          </Field>
        </div>
        {job && (
          <DialogButton
            style={{ width: "40px", minWidth: 0, padding: "10px 0", flexShrink: 0 }}
            onClick={() => cli.jobCancel(job.id)}
            onOKActionDescription={t("import.cancel")}
          >
            <FaTimes />
          </DialogButton>
        )}
      </Focusable>
    </PanelSectionRow>
  );
}
