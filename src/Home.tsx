import {
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  Field,
  Navigation,
  SteamSpinner,
} from "@decky/ui";
import { useEffect, useState } from "react";
import { errorText, nameOf, t } from "./i18n";
import { systemRoute } from "./navigation";
import { loadStatus, Status } from "./status";

function lines(texts: string[]) {
  return texts.map((text, i) => <div key={i}>{text}</div>);
}

export function Home() {
  const [status, setStatus] = useState<Status | undefined>();
  const refresh = async () => {
    setStatus(undefined);
    setStatus(await loadStatus());
  };
  useEffect(() => {
    refresh();
  }, []);

  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("status.title")}</DialogControlsSectionHeader>
      {status === undefined && <SteamSpinner />}
      {status && !status.ok && <Field focusable description={errorText(status.error)} />}
      {status?.ok && (
        <>
          <Field
            focusable
            label={t("status.version", { version: status.version })}
            description={status.doctor.ok ? t("status.ready") : undefined}
          />
          {status.doctor.systems.map((s) => (
            <Field
              key={s.system}
              focusable
              label={nameOf("system", s.system)}
              onActivate={() => Navigation.Navigate(systemRoute(s.system))}
              description={
                s.problems.length === 0
                  ? `${status.emulators[s.emulator ?? ""] ?? s.emulator} · ${t("status.ready")}`
                  : lines(s.problems.map((p) => errorText(p, status.emulators)))
              }
            />
          ))}
          {status.doctor.device.length > 0 && (
            <Field
              focusable
              label={t("status.device")}
              description={lines(status.doctor.device.map((p) => errorText(p, status.emulators)))}
            />
          )}
        </>
      )}
      <DialogButton disabled={status === undefined} onClick={refresh}>
        {t("status.refresh")}
      </DialogButton>
    </DialogControlsSection>
  );
}
