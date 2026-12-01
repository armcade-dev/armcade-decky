import {
  ConfirmModal,
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  Field,
  showModal,
  SteamSpinner,
  TextField,
} from "@decky/ui";
import { useEffect, useState } from "react";
import * as cli from "./cli";
import type { CliError, Device, Envelope, RaStatus } from "./cli";
import { errorText, t } from "./i18n";
import { removeArmcadeShortcuts } from "./steam";

// Loads one CLI result for a section: undefined while loading.
function useCli<T>(call: () => Promise<Envelope<T>>): [Envelope<T> | undefined, () => Promise<void>] {
  const [result, setResult] = useState<Envelope<T> | undefined>();
  const load = async () => setResult(await call());
  useEffect(() => {
    load();
  }, []);
  return [result, load];
}

function lines(texts: string[]) {
  return texts.map((text, i) => <div key={i}>{text}</div>);
}

export function SettingsPage() {
  return (
    <>
      <RetroAchievements />
      <DeviceSection />
      <About />
      <Log />
      <RemoveArmcade />
    </>
  );
}

function RetroAchievements() {
  const [status, reload] = useCli(cli.raStatus);
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CliError | undefined>();

  const act = async (call: () => Promise<Envelope<unknown>>) => {
    setBusy(true);
    setError(undefined);
    const result = await call();
    if (!result.ok) setError(result.error);
    setPassword("");
    await reload();
    setBusy(false);
  };

  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>RetroAchievements</DialogControlsSectionHeader>
      {status === undefined && <SteamSpinner />}
      {status && !status.ok && <Field focusable description={errorText(status.error)} />}
      {status?.ok && status.data.signed_in && <SignedIn status={status.data} />}
      {status?.ok && !status.data.signed_in && (
        <>
          <Field focusable description={t("ra.help")} />
          <TextField label={t("ra.user")} value={user} onChange={(e) => setUser(e.currentTarget.value)} />
          <TextField
            label={t("ra.password")}
            bIsPassword
            value={password}
            onChange={(e) => setPassword(e.currentTarget.value)}
          />
        </>
      )}
      {error && <Field focusable description={errorText(error)} />}
      {status?.ok &&
        (status.data.signed_in ? (
          <DialogButton disabled={busy} onClick={() => act(cli.raLogout)}>
            {t("ra.logout")}
          </DialogButton>
        ) : (
          <DialogButton disabled={busy || !user || !password} onClick={() => act(() => cli.raLogin(user, password))}>
            {t("ra.login")}
          </DialogButton>
        ))}
    </DialogControlsSection>
  );
}

function SignedIn({ status }: { status: RaStatus }) {
  const [list] = useCli(cli.emulatorsList);
  const names = Object.fromEntries(list?.ok ? list.data.emulators.map((e) => [e.id, e.name]) : []);
  const score =
    status.score === undefined
      ? t("ra.offline")
      : t("ra.score", { score: status.score, softcore: status.softcore_score ?? 0 });
  return (
    <>
      <Field focusable label={status.user} description={score} />
      {status.emulators.map((e) => (
        <Field
          key={e.emulator}
          focusable
          label={names[e.emulator] ?? e.emulator}
          description={t(!e.signed_in ? "ra.emulator_out" : e.hardcore ? "ra.emulator_hardcore" : "ra.emulator_in")}
        />
      ))}
    </>
  );
}

function DeviceSection() {
  const [device] = useCli(cli.deviceShow);
  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("device.title")}</DialogControlsSectionHeader>
      {device === undefined && <SteamSpinner />}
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
  useEffect(() => {
    cli.pluginVersion().then(setPlugin);
  }, []);
  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("about.title")}</DialogControlsSectionHeader>
      <Field focusable label={t("about.plugin")} description={plugin} />
      <Field
        focusable
        label={t("about.cli")}
        description={version?.ok ? version.data.version : version && errorText(version.error)}
      />
    </DialogControlsSection>
  );
}

// What Armcade did lately, newest first.
function Log() {
  const [log, reload] = useCli(cli.logs);
  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("log.title")}</DialogControlsSectionHeader>
      {log === undefined && <SteamSpinner />}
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
