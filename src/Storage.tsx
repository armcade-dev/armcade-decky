import { DialogButton, DialogControlsSection, DialogControlsSectionHeader, Field } from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import * as cli from "./cli";
import { Loading } from "./common";
import type { CliError, Root, Volume } from "./cli";
import { errorText, t, tn } from "./i18n";
import { forgetLibrary, useLibrary } from "./library";
import { placeIcon } from "./Picker";
import { gamesIn, places } from "./places";
import type { Held } from "./places";
import { sizeText } from "./size";

// How often the disks are read again while the page is open: a card put in, a disk unplugged.
const EVERY_MS = 3000;

// A disk's space as a bar: what Armcade's games take, what everything else takes, what is free.
function UsageBar({ total, free, games }: { total: number; free: number; games: number }) {
  const share = (n: number) => `${total > 0 ? Math.min(100, (100 * n) / total) : 0}%`;
  const used = Math.max(0, total - free);
  return (
    <div
      style={{
        display: "flex",
        height: "6px",
        margin: "8px 0 6px",
        borderRadius: "3px",
        overflow: "hidden",
        background: "rgba(255, 255, 255, 0.1)",
      }}
    >
      <div style={{ width: share(Math.min(games, used)), background: "#1a9fff" }} />
      <div style={{ width: share(Math.max(0, used - games)), background: "rgba(255, 255, 255, 0.4)" }} />
    </div>
  );
}

// A mounted disk in the same words whichever it is: its bar, its free space, then Armcade's games on it.
function Usage(props: { total: number; free: number; held?: Held; notes?: string[] }) {
  const { total, free, held, notes = [] } = props;
  const space = t("storage.free_of", { free: sizeText(free), total: sizeText(total) });
  return (
    <>
      <UsageBar total={total} free={free} games={held?.size ?? 0} />
      <div>{[space, ...notes].join(" · ")}</div>
      {held && <div>{tn("storage.games", held.count, { size: sizeText(held.size) })}</div>}
    </>
  );
}

interface Disks {
  home?: Root;
  volumes: Volume[];
}

// The disks games live on or come from, and how much of each Armcade's games take. The system mounts a card by
// itself and no USB disk at all, so those are mounted here; unmounted, one is safe to unplug.
export function StoragePage() {
  const [disks, setDisks] = useState<Disks | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CliError | undefined>();
  const [ejected, setEjected] = useState(false);
  const library = useLibrary();
  const seen = useRef("");

  const load = async () => {
    const next: Disks = { home: (await cli.roots()).find((r) => !r.removable), volumes: await cli.volumes() };
    // Drawn again only when something changed: a list redrawn every few seconds would take the focus with it.
    const key = JSON.stringify(next);
    if (key === seen.current) return;
    // A disk that came or went takes its games with it: they are found, or missing, from now on.
    const mounted = (d: string) => JSON.stringify((JSON.parse(d) as Disks).volumes.map((v) => v.path));
    if (seen.current && mounted(seen.current) !== mounted(key)) forgetLibrary();
    seen.current = key;
    setDisks(next);
  };
  // No "check again": the page reads the disks by itself while it is open, except in the middle of an action.
  const idle = useRef(true);
  idle.current = !busy;
  useEffect(() => {
    load();
    const timer = setInterval(() => idle.current && load(), EVERY_MS);
    return () => clearInterval(timer);
  }, []);

  const act = async (call: () => Promise<cli.Envelope<unknown>>, eject: boolean) => {
    setBusy(true);
    setError(undefined);
    setEjected(false);
    const result = await call();
    if (!result.ok) setError(result.error);
    else setEjected(eject);
    await load();
    setBusy(false);
  };

  const { home, volumes } = disks ?? { volumes: [] };
  const games = library && !("code" in library) ? library.games : [];
  const held = gamesIn(
    games.flatMap((g) => (g.game ? [{ path: g.shortcut.path, size: g.game.size }] : [])),
    places(home, volumes),
  );

  return (
    <>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("import.internal")}</DialogControlsSectionHeader>
        {home ? (
          <Field
            focusable
            icon={placeIcon.internal}
            label={home.path}
            description={<Usage total={home.total} free={home.free} held={held.get(home.path)} />}
          />
        ) : (
          <Loading />
        )}
      </DialogControlsSection>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("storage.removable")}</DialogControlsSectionHeader>
        {disks === undefined && <Loading />}
        {disks && volumes.length === 0 && <Field focusable description={t("storage.none")} />}
        {volumes.map((v) => {
          const notes = [v.fstype, ...(v.writable ? [] : [t("storage.read_only")])];
          return (
            <Field
              key={v.device}
              icon={v.usb ? placeIcon.usb : placeIcon.card}
              label={v.name}
              description={
                v.path === null || v.free === null ? (
                  [t("storage.not_mounted"), sizeText(v.size), v.fstype].join(" · ")
                ) : (
                  <Usage total={v.size} free={v.free} held={held.get(v.path)} notes={notes} />
                )
              }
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
          );
        })}
        {error && <Field focusable description={errorText(error)} />}
        {ejected && <Field focusable description={t("storage.ejected")} />}
        <Field focusable description={t("storage.help")} />
      </DialogControlsSection>
    </>
  );
}
