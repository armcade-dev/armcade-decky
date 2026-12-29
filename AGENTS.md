# AGENTS.md

Rules for anyone, person or agent, changing this repository. The README says what the plugin is; this file says how
to work on it.

## What this is

The [Decky](https://decky.xyz/) plugin of [Armcade](https://armcade.dev): the UI, and everything Steam (shortcuts,
collections, artwork). The work itself (recognising games, emulators, settings, launching) is done by the
[`armcade` CLI](https://github.com/armcade-dev/armcade), which the plugin bundles and calls.

Read before changing anything: [`docs/ux.md`](docs/ux.md) (principles and navigation),
[`docs/roadmap.md`](docs/roadmap.md), and the CLI's
[`architecture.md`](https://github.com/armcade-dev/armcade/blob/main/docs/architecture.md) and
[`cli.md`](https://github.com/armcade-dev/armcade/blob/main/docs/cli.md).

## The split

- The plugin never decides what a file is, how a game starts or what a setting means: it asks the CLI and renders
  what comes back. The CLI never calls Steam.
- Armcade keeps no game list: Steam's shortcuts are the library.
- A shortcut runs `~/.local/share/armcade/bin/armcade run <path>` (or `run --bios ps2`, `emulators open dolphin`),
  so games keep launching without the plugin. Never point a shortcut into the plugin's folder.
- When the CLI lacks a command or a field, add it there, with its contract golden, rather than working around it
  here.
- Show only what the bundled CLI can do.

## Talking to the CLI

- Call `armcade <cmd> --json`: one envelope `{"ok": true, "data": {…}}` or `{"ok": false, "error": {code, params,
  message}}`; jobs print JSON-lines progress first. Check `api` from `armcade version --json` against
  `API_VERSION` in [`src/cli.ts`](src/cli.ts).
- Translate `code` and `params`; `message` is an English fallback only.
- A job's progress reaches the frontend as `progress` events with the job ID the frontend gave. Decky promises
  neither their delivery nor their order: the backend numbers them (`seq`, from 1) and keeps each running job's last
  one, for a page that opens mid-job to start from; a preparation's page drops an event older than one it has shown.
- A job that outlives its page (`games prepare`, minutes, during which Steam may load the frontend again) keeps its
  state in the backend, one preparation at a time: a page asks `games_prepare_state` as it opens (the one running,
  with its build and its last event, or how the last one ended, until `games_prepare_told` says it was shown) and
  takes up a running one with `games_prepare_wait`.
- Settings screens come from `config specs --emulator <e> [--system <s>] [--game <path>]`. Never hardcode a
  setting's options: each emulator offers its own.
- Run the CLI with an explicit environment: no Decky `LD_LIBRARY_PATH`, `XDG_RUNTIME_DIR=/run/user/<uid>`.
- On load, the backend copies the bundled `bin/armcade-linux-<arch>` to the stable path.

## Steam

- Shortcuts go through `SteamClient.Apps`. `AddShortcut` ignores the name and quotes paths: fix them with
  `SetShortcutName`, `SetShortcutExe`, `SetShortcutStartDir` and `SetAppLaunchOptions`, unquoted.
- Never edit `shortcuts.vdf`: Steam rewrites it from memory on exit.
- Hide a shortcut with `collectionStore.SetAppsAsHidden([appid], hidden)`; read it with
  `collectionStore.BIsHidden(appid)`.
- Collections: `collectionStore.NewUnsavedCollection(name, undefined, overviews)`, then `Save()`; fetch it again with
  `GetCollection(id)`. `AddOrRemoveApp` throws on an appid without an overview.
- Some systems prefix every shortcut's launch options (ArmadaOS: `armada-game-launch %command%`): match shortcuts by
  exe and the `run …` part.
- Only what Steam launches is shown by gamescope: anything the user must see, such as a console's menu, needs a
  shortcut.
- Games see only Steam's virtual pad (Xbox 360, `28de:11ff`).
- After a game stops: `SteamClient.GameSessions.RegisterForAppLifetimeNotifications`, then `armcade run --last
  --json` for the dialog.

## UI and text

- `@decky/ui` components only; it should look like Steam. Controller first: every action reachable with the pad.
- Every problem comes with its fix; nothing destructive without a confirmation.
- Copy says what each thing does, in Steam's words. Every string is in all the files in [`src/i18n/`](src/i18n)
  (the type-check enforces the keys).

## Checks

What CI runs, and what every commit must pass:

```sh
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

`pnpm push [user@host]` builds the CLI and the plugin and installs them on a device. Ask the user for the device's
address and password; never store them in a file. Ask before restarting Steam, and only with no game running.

## Git

- [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): subject`, imperative, ≤ 72 chars.
  Types: `feat`, `fix`, `docs`, `refactor`, `test`, `perf`, `build`, `ci`, `chore`. Body only when the why is not
  obvious. One logical change per commit, each passing the checks.
- Branches `feat/<topic>` or `fix/<topic>`, merged into `main` with `git merge --no-ff` once CI is green. Never
  commit on `main` or rewrite it.
- A fix to a commit not merged yet goes into that commit (`git commit --fixup`, then `rebase -i --autosquash`); a
  fix to something on `main` is a new `fix:` commit on its own branch.
- Push only when asked.
- A user-visible change adds its line under `## [Unreleased]` in [`CHANGELOG.md`](CHANGELOG.md) in the same commit.
- Releases: see "Release" in the README. The tag's workflow bundles the CLI release pinned in `ARMCADE_CLI`.
- Docs are minimal, lines ≤ 120 characters, the why over the what, updated in the same commit as the code.
- Never commit or print secrets: the SteamGridDB API key, RetroAchievements tokens, passwords.
