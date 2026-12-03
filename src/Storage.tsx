import { DialogButton, DialogControlsSection, DialogControlsSectionHeader, Field } from "@decky/ui";
import { useEffect, useState } from "react";
import * as cli from "./cli";
import { Loading } from "./common";
import type { CliError, Root, Volume } from "./cli";
import { errorText, t } from "./i18n";
import { forgetLibrary } from "./library";
import { placeIcon } from "./Picker";
import { sizeText } from "./size";

// A volume in one line: its file system and size, then its free space when mounted.
function volumeText(v: Volume): string {
  const state =
    v.path === null
      ? t("storage.not_mounted")
      : [v.free !== null && t("import.free", { size: sizeText(v.free) }), !v.writable && t("storage.read_only")]
          .filter(Boolean)
          .join(" · ");
  return [v.fstype, sizeText(v.size), state].filter(Boolean).join(" · ");
}

// The disks games live on or come from. The system mounts a card by itself and no USB disk at all, so those are
// mounted here; unmounted, one is safe to unplug.
export function StoragePage() {
  const [home, setHome] = useState<Root | undefined>();
  const [volumes, setVolumes] = useState<Volume[] | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CliError | undefined>();
  const [ejected, setEjected] = useState(false);

  const load = async () => {
    setHome((await cli.roots()).find((r) => !r.removable));
    setVolumes(await cli.volumes());
  };
  useEffect(() => {
    load();
  }, []);

  const act = async (call: () => Promise<cli.Envelope<unknown>>, eject: boolean) => {
    setBusy(true);
    setError(undefined);
    setEjected(false);
    const result = await call();
    if (!result.ok) setError(result.error);
    else setEjected(eject);
    forgetLibrary(); // its games are found, or missing, from now on
    await load();
    setBusy(false);
  };

  return (
    <>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("import.internal")}</DialogControlsSectionHeader>
        {home ? (
          <Field
            focusable
            icon={placeIcon.internal}
            label={home.path}
            description={t("storage.free_of", { free: sizeText(home.free), total: sizeText(home.total) })}
          />
        ) : (
          <Loading />
        )}
      </DialogControlsSection>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("storage.removable")}</DialogControlsSectionHeader>
        {volumes === undefined && <Loading />}
        {volumes?.length === 0 && <Field focusable description={t("storage.none")} />}
        {volumes?.map((v) => (
          <Field
            key={v.device}
            icon={v.usb ? placeIcon.usb : placeIcon.card}
            label={v.name}
            description={volumeText(v)}
          >
            {v.path === null ? (
              <DialogButton disabled={busy} onClick={() => act(() => cli.volumeMount(v.device), false)}>
                {t("storage.mount")}
              </DialogButton>
            ) : (
              <DialogButton disabled={busy} onClick={() => act(() => cli.volumeUnmount(v.device), true)}>
                {t("storage.eject")}
              </DialogButton>
            )}
          </Field>
        ))}
        {error && <Field focusable description={errorText(error)} />}
        {ejected && <Field focusable description={t("storage.ejected")} />}
        <Field description={t("storage.help")}>
          <DialogButton disabled={busy} onClick={load}>
            {t("status.refresh")}
          </DialogButton>
        </Field>
      </DialogControlsSection>
    </>
  );
}
