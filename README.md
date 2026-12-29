# Armcade for Decky

[Decky](https://decky.xyz/) plugin for [Armcade](https://github.com/armcade-dev/armcade): retro games in the Steam
library of SteamOS-like ARM handhelds.

The plugin is the UI. All the work (scanning games, emulators, configs, launching) is done by the `armcade` CLI,
which the plugin bundles and calls.

[armcade.dev](https://armcade.dev) · [CLI reference](https://armcade.dev/cli) ·
[Discord](https://discord.gg/xChZfWQVYz)

## What it does

- Adds your games to Steam's library, each with its artwork from [SteamGridDB](https://www.steamgriddb.com/), in a
  collection per platform. A multi-disc game is one entry.
- Receives games from a phone or PC on the same network: in "Add games", "Receive from a phone or PC" shows a page
  to drop them on.
- Shows each game's RetroAchievements: on its row, its page and Steam's own page.
- Settings per emulator, per platform or RetroArch core, and per game, with RetroArch's screen filters to choose from;
  emulator updates and what each system still needs. All in Armcade's full page; the quick access panel sums up the
  status.
- Opens an emulator on its own menus, for what Armcade has no setting for, with your games in its list.

## Install

On the handheld, in desktop mode or over SSH:

```sh
curl -fsS https://armcade.dev | sh
```

It installs the latest release, checked against its `SHA256SUMS`, and restarts Decky. If Steam has no Decky Loader,
it offers to install it first, with Decky's own installer. [Read the script](https://armcade.dev/install) first if you
like.

By hand: download `armcade-decky-vX.Y.Z.zip` from the
[latest release](https://github.com/armcade-dev/armcade-decky/releases/latest) and, in Decky's settings, turn on
developer mode and use "Install plugin from zip". The zip carries the CLI for aarch64 and x86_64.

Once installed, Armcade offers its new releases in the quick access panel and in Settings → About, and Decky
installs one after asking (the zip and its sha256 from GitHub, through the route Decky's store uses).

The UI follows Steam's language: English, Spanish, French, German, Brazilian Portuguese, Russian, Simplified Chinese
and Japanese; any other shows English.

Based on [decky-plugin-template](https://github.com/SteamDeckHomebrew/decky-plugin-template) (`90d0780`).

## Development

Needs pnpm, Python 3 and, to bundle the CLI, a checkout of [armcade](https://github.com/armcade-dev/armcade) next to
this one (with `zig`, see its Makefile).

```sh
pnpm install
pnpm lint && pnpm typecheck && pnpm test   # Prettier; TypeScript types; backend (unittest) and frontend tests
pnpm format                                # apply Prettier
pnpm push [user@host]           # build the CLI and the plugin, install on the device, restart Decky
```

CI runs the same checks and the build on every pushed branch.

`push` asks for the device's password (or takes `ODIN_PASSWORD`) and never stores it.

On load, the backend puts the bundled `bin/armcade-linux-<arch>` at `~/.local/share/armcade/bin/armcade`, the path
every shortcut runs, unless the one there is as new; then it runs `armcade self update`, so the CLI's releases reach
the device without a plugin release. A development build bundled by `push` always goes in and is never updated.

## Translations

Each language is one file in [`src/i18n/`](src/i18n), with the same keys as `en.ts` (the type-check enforces it for
`ui` and `errors`). [`language.ts`](src/i18n/language.ts) maps Steam's language names to them. The CLI sends codes and
ids, never text: its errors, settings, options and system files are translated here by code or id, and an id missing
from `names` falls back to English, then to what the CLI sent. Help for a system file is looked up by program first
(`help.rpcs3.firmware`), as two programs may share a key. The receive page (`py_modules/receive_page.py`) carries its
own few strings per language.

## Release

Bump `version` in `package.json`, set `ARMCADE_CLI` in [`release.yml`](.github/workflows/release.yml) to the armcade
release to bundle, turn `## [Unreleased]` in `CHANGELOG.md` into the version and date, merge to `main` and push an
annotated tag `vX.Y.Z`. The workflow runs the checks, bundles that release (checked against its SHA256SUMS and
`API_VERSION`) and publishes the zip.

## License

[GNU GPL v3 only](LICENSE) (SPDX: `GPL-3.0-only`), like [armcade](https://github.com/armcade-dev/armcade). Parts
derived from decky-plugin-template keep their BSD 3-Clause notice in
[LICENSE.decky-plugin-template](LICENSE.decky-plugin-template). The console icons are RetroArch's, CC BY 4.0
(see [assets/platforms](assets/platforms/README.md)).
