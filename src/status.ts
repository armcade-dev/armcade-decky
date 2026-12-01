import * as cli from "./cli";
import type { CliError, Doctor } from "./cli";

export type Status =
  | { ok: true; version: string; doctor: Doctor; emulators: Record<string, string> }
  | { ok: false; error: CliError };

// Asks the CLI, one command after another, for what the quick access panel shows.
export async function loadStatus(): Promise<Status> {
  const version = await cli.version();
  if (!version.ok) return version;
  if (version.data.api !== cli.API_VERSION) {
    return {
      ok: false,
      error: {
        code: "api_mismatch",
        params: { api: version.data.api, expected: cli.API_VERSION },
        message: `armcade speaks api ${version.data.api}, the plugin needs ${cli.API_VERSION}`,
      },
    };
  }
  const doctor = await cli.doctor();
  if (!doctor.ok) return doctor;
  const list = await cli.emulatorsList();
  if (!list.ok) return list;
  const emulators = Object.fromEntries(list.data.emulators.map((e) => [e.id, e.name]));
  return { ok: true, version: version.data.version, doctor: doctor.data, emulators };
}
