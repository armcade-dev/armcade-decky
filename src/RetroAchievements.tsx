import { DialogButton, DialogControlsSection, DialogControlsSectionHeader, Field, TextField } from "@decky/ui";
import { useState } from "react";
import type { CSSProperties } from "react";
import { FaTrophy } from "react-icons/fa";
import * as cli from "./cli";
import type { CliError, Envelope, RaStatus } from "./cli";
import { Loading, useCli } from "./common";
import { EmulatorIcon, State } from "./icons";
import { PasswordField } from "./PasswordField";
import { errorText, language, t } from "./i18n";
import { forgetRa } from "./library";
import { forgetRaShows } from "./RaGame";

// One account for every emulator that supports achievements: sign in, see it, sign out.
export function RetroAchievementsPage() {
  const [status, reload] = useCli(cli.raStatus);
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CliError | undefined>();

  const act = async (call: () => Promise<Envelope<unknown>>) => {
    setBusy(true);
    setError(undefined);
    const result = await call();
    // The Games list's marks and the games' pages follow the account.
    if (result.ok) {
      forgetRa();
      forgetRaShows();
    } else setError(result.error);
    setPassword("");
    await reload();
    setBusy(false);
  };

  if (status === undefined) return <Loading />;
  if (!status.ok) return <Field focusable description={errorText(status.error)} />;
  if (status.data.signed_in) {
    return (
      <>
        <SignedIn status={status.data} />
        {error && <Field focusable description={errorText(error)} />}
        <Field label={t("ra.logout")} description={t("ra.logout_help")}>
          <DialogButton disabled={busy} onClick={() => act(cli.raLogout)}>
            {t("ra.logout")}
          </DialogButton>
        </Field>
      </>
    );
  }
  return (
    <>
      <div style={{ display: "flex", gap: "20px", alignItems: "center", marginBottom: "16px" }}>
        <div style={{ ...badge, fontSize: "2.4em" }}>
          <FaTrophy />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: "1.2em", fontWeight: "bold" }}>{t("ra.intro")}</div>
          <div style={{ opacity: 0.7 }}>{t("ra.help")}</div>
        </div>
      </div>
      <TextField label={t("ra.user")} value={user} onChange={(e) => setUser(e.currentTarget.value)} />
      <PasswordField label={t("ra.password")} value={password} onChange={(e) => setPassword(e.currentTarget.value)} />
      {error && <Field focusable description={errorText(error)} />}
      <DialogButton
        style={{ marginTop: "8px" }}
        disabled={busy || !user || !password}
        onClick={() => act(() => cli.raLogin(user, password))}
      >
        {t("ra.login")}
      </DialogButton>
    </>
  );
}

// The square an avatar fills, and what stands in for it.
const AVATAR = 112;
const badge: CSSProperties = {
  flexShrink: 0,
  width: `${AVATAR}px`,
  height: `${AVATAR}px`,
  borderRadius: "6px",
  background: "rgba(255, 255, 255, 0.06)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  color: "#ffc82c",
};

// RetroAchievements serves every account's picture at an address made of its name.
const avatarUrl = (user: string) => `https://media.retroachievements.org/UserPic/${encodeURIComponent(user)}.png`;

function Avatar({ user }: { user: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div style={{ ...badge, fontSize: "2.4em" }}>
        <FaTrophy />
      </div>
    );
  }
  return (
    <img
      src={avatarUrl(user)}
      alt=""
      onError={() => setFailed(true)}
      style={{ ...badge, objectFit: "cover", boxShadow: "0 4px 16px rgba(0, 0, 0, 0.5)" }}
    />
  );
}

// A figure with what it counts under it.
function Figure({ value, label }: { value: string; label: string }) {
  return (
    <div style={{ padding: "8px 16px", borderRadius: "4px", background: "rgba(255, 255, 255, 0.06)" }}>
      <div style={{ fontSize: "1.5em", fontWeight: "bold", lineHeight: 1.2 }}>{value}</div>
      <div style={{ fontSize: "0.75em", opacity: 0.7 }}>{label}</div>
    </div>
  );
}

function SignedIn({ status }: { status: RaStatus }) {
  const [list] = useCli(cli.emulatorsList);
  const emulators = list?.ok ? list.data.emulators : [];
  const user = status.user ?? "";
  const points = (n: number) => n.toLocaleString(language());
  return (
    <>
      <div style={{ display: "flex", gap: "20px", alignItems: "center", marginBottom: "16px" }}>
        <Avatar user={user} />
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "8px" }}>
          <div style={{ fontSize: "1.5em", fontWeight: "bold", lineHeight: 1.2 }}>{user}</div>
          <div style={{ fontSize: "0.85em", opacity: 0.7 }}>retroachievements.org/user/{user}</div>
          {status.score === undefined ? (
            <div style={{ opacity: 0.7 }}>{t("ra.offline")}</div>
          ) : (
            <div style={{ display: "flex", gap: "8px" }}>
              <Figure value={points(status.score)} label={t("ra.points_hardcore")} />
              <Figure value={points(status.softcore_score ?? 0)} label={t("ra.points_softcore")} />
            </div>
          )}
        </div>
      </div>
      <DialogControlsSection>
        <DialogControlsSectionHeader>{t("ra.emulators")}</DialogControlsSectionHeader>
        {status.emulators.map((e) => {
          const emulator = emulators.find((known) => known.id === e.emulator);
          const name = emulator?.name ?? e.emulator;
          return (
            <Field
              key={e.emulator}
              focusable
              icon={<EmulatorIcon name={name} icon={emulator?.current?.icon} />}
              label={name}
              description={t(e.hardcore ? "ra.mode_hardcore" : "ra.mode_softcore")}
            >
              <State tone={e.signed_in ? "ok" : "warn"}>{t(e.signed_in ? "ra.emulator_in" : "ra.emulator_out")}</State>
            </Field>
          );
        })}
        <Field focusable description={t("ra.modes_help")} />
      </DialogControlsSection>
    </>
  );
}
