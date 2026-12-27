import {
  ConfirmModal,
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  Field,
  showModal,
  ToggleField,
} from "@decky/ui";
import { useEffect, useState } from "react";
import * as cli from "./cli";
import type { Device } from "./cli";
import { setPlatformCollections, syncCollections } from "./collectionsSync";
import { lines, Loading, useCli } from "./common";
import { ArmcadeMark } from "./icons";
import { errorText, t } from "./i18n";
import { forgetLibrary, setGroupDiscs } from "./library";
import type { PluginUpdate } from "./pluginUpdate";
import { canInstallPlugin, forgetPluginUpdate, installPluginUpdate, pluginUpdate, pluginUpdateFailed } from "./updates";
import { canCollect, removeArmcadeShortcuts } from "./steam";

export function SettingsPage() {
  return (
    <>
      <LibrarySection />
      <DeviceSection />
      <About />
      <Log />
      <RemoveArmcade />
    </>
  );
}

function LibrarySection() {
  const [on, setOn] = useState<boolean | undefined>();
  const [discs, setDiscs] = useState<boolean | undefined>();
  useEffect(() => {
    cli.loadSettings().then((s) => {
      setOn(s.platform_collections);
      setDiscs(s.group_discs);
    });
  }, []);
  const changeDiscs = async (value: boolean) => {
    setDiscs(value);
    await setGroupDiscs(value);
  };
  const change = async (value: boolean) => {
    setOn(value);
    await setPlatformCollections(value);
    forgetLibrary(); // read again: the collections are filled, or emptied, with it
  };
  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("library_settings.title")}</DialogControlsSectionHeader>
      {canCollect() && (
        <ToggleField
          label={t("library_settings.collections")}
          description={t("library_settings.collections_help")}
          checked={on ?? false}
          disabled={on === undefined}
          onChange={change}
        />
      )}
      <ToggleField
        label={t("library_settings.group_discs")}
        description={t("library_settings.group_discs_help")}
        checked={discs ?? false}
        disabled={discs === undefined}
        onChange={changeDiscs}
      />
    </DialogControlsSection>
  );
}

function DeviceSection() {
  const [device] = useCli(cli.deviceShow);
  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("device.title")}</DialogControlsSectionHeader>
      {device === undefined && <Loading />}
      {device && !device.ok && <Field focusable description={errorText(device.error)} />}
      {device?.ok && <DeviceFields device={device.data} />}
    </DialogControlsSection>
  );
}

function DeviceFields({ device }: { device: Device }) {
  return (
    <>
      <Field focusable label={t("device.arch")} description={device.arch} />
      <Field focusable label={t("device.vulkan")} description={device.vulkan.join(", ") || t("device.none")} />
      <Field
        focusable
        label={t("device.controllers")}
        description={device.controllers.length ? lines(device.controllers.map((c) => c.name)) : t("device.none")}
      />
      <Field
        focusable
        label={t("device.screens")}
        description={lines(device.screens.map((s) => `${s.name} · ${s.mode}`))}
      />
    </>
  );
}

function About() {
  const [version] = useCli(cli.version);
  const [plugin, setPlugin] = useState("");
  const [update, setUpdate] = useState<PluginUpdate | undefined>();
  const [checked, setChecked] = useState<"checking" | "current" | "failed" | undefined>();
  useEffect(() => {
    cli.pluginVersion().then(setPlugin);
    if (canInstallPlugin()) pluginUpdate().then(setUpdate);
  }, []);
  // Its update is looked for once per session; this asks again, and says so when there is none.
  const check = async () => {
    setChecked("checking");
    forgetPluginUpdate();
    const found = await pluginUpdate();
    setUpdate(found);
    setChecked(found ? undefined : pluginUpdateFailed() ? "failed" : "current");
  };
  const status = { current: t("about.up_to_date"), failed: t("updates.failed") };
  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("about.title")}</DialogControlsSectionHeader>
      <div style={{ display: "flex", alignItems: "center", gap: "20px", padding: "12px 0 16px" }}>
        <ArmcadeMark size={72} />
        <div>
          <div style={{ fontSize: "1.8em", fontWeight: "bold", lineHeight: 1.2 }}>Armcade</div>
          <div style={{ opacity: 0.7 }}>{t("about.tagline")}</div>
          <div style={{ opacity: 0.5, fontSize: "0.9em" }}>armcade.dev</div>
        </div>
      </div>
      {/* The two parts by their names, the same in every language: the plugin and the program it drives. */}
      <Field
        focusable={!canInstallPlugin()}
        label="Armcade Decky"
        description={checked === "current" || checked === "failed" ? `${plugin} · ${status[checked]}` : plugin}
      >
        {update ? (
          <DialogButton onClick={() => installPluginUpdate(update).then(() => setUpdate(undefined))}>
            {t("emulators.update_to", { latest: `v${update.version}` })}
          </DialogButton>
        ) : (
          canInstallPlugin() && (
            <DialogButton disabled={checked === "checking"} onClick={check}>
              {t(checked === "checking" ? "updates.checking" : "updates.check")}
            </DialogButton>
          )
        )}
      </Field>
      <Field focusable label="Armcade CLI">
        {version?.ok ? `${version.data.version} · ${version.data.arch}` : version && errorText(version.error)}
      </Field>
    </DialogControlsSection>
  );
}

// What Armcade did lately, newest first.
function Log() {
  const [log, reload] = useCli(cli.logs);
  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("log.title")}</DialogControlsSectionHeader>
      {log === undefined && <Loading />}
      {log && !log.ok && <Field focusable description={errorText(log.error)} />}
      {log?.ok && (
        <Field
          focusable
          description={log.data.lines.length ? lines(log.data.lines.slice(-50).reverse()) : t("log.empty")}
        />
      )}
      <DialogButton onClick={reload}>{t("status.refresh")}</DialogButton>
    </DialogControlsSection>
  );
}

function RemoveArmcade() {
  const [result, setResult] = useState<string | undefined>();
  const remove = async () => {
    const removed = await removeArmcadeShortcuts(await cli.cliPath());
    await syncCollections([]); // no games: their collections are emptied of them (another device may hold its own)
    const uninstall = await cli.selfUninstall();
    setResult(uninstall.ok ? t("remove.done", { count: removed }) : errorText(uninstall.error));
  };
  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("remove.title")}</DialogControlsSectionHeader>
      <Field description={result ?? t("remove.help")}>
        <DialogButton
          disabled={result !== undefined}
          onClick={() =>
            showModal(
              <ConfirmModal
                strTitle={t("remove.confirm")}
                strDescription={t("remove.help")}
                strOKButtonText={t("remove.title")}
                bDestructiveWarning
                onOK={remove}
              />,
            )
          }
        >
          {t("remove.title")}
        </DialogButton>
      </Field>
    </DialogControlsSection>
  );
}
