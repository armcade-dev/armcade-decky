import {
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  Field,
  SteamSpinner,
  TextField,
} from "@decky/ui";
import { useState } from "react";
import * as cli from "./cli";
import type { CliError, Envelope, RaStatus } from "./cli";
import { useCli } from "./common";
import { namesOf } from "./emulators";
import { State } from "./icons";
import { errorText, t } from "./i18n";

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
  const names = list?.ok ? namesOf(list.data.emulators) : {};
  const score =
    status.score === undefined
      ? t("ra.offline")
      : t("ra.score", { score: status.score, softcore: status.softcore_score ?? 0 });
  return (
    <>
      <Field focusable label={status.user} description={score}>
        <State tone="ok" />
      </Field>
      {status.emulators.map((e) => (
        <Field
          key={e.emulator}
          focusable
          label={names[e.emulator] ?? e.emulator}
          description={t(!e.signed_in ? "ra.emulator_out" : e.hardcore ? "ra.emulator_hardcore" : "ra.emulator_in")}
        >
          {e.signed_in && <State tone="ok" />}
        </Field>
      ))}
    </>
  );
}
