# Armcade for Decky

[Decky](https://decky.xyz/) plugin for [Armcade](https://github.com/armcade-dev/armcade): retro games in the Steam
library of SteamOS-like ARM handhelds.

The plugin is the UI. All the work (scanning games, emulators, configs, launching) is done by the `armcade` CLI,
which the plugin bundles and calls.

> **Status: early design.** Nothing to install yet.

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

`push` asks for the device's password (or takes `ODIN_PASSWORD`) and never stores it. On load, the backend copies
the bundled `bin/armcade-linux-<arch>` to `~/.local/share/armcade/bin/armcade`, the path every shortcut runs.

## License

[GNU GPL v3 only](LICENSE) (SPDX: `GPL-3.0-only`), like [armcade](https://github.com/armcade-dev/armcade). Parts
derived from decky-plugin-template keep their BSD 3-Clause notice in
[LICENSE.decky-plugin-template](LICENSE.decky-plugin-template). The console icons are RetroArch's, CC BY 4.0
(see [assets/platforms](assets/platforms/README.md)).
