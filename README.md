# Armcade for Decky

[Decky](https://decky.xyz/) plugin for [Armcade](https://github.com/armcade-dev/armcade): retro games in the Steam
library of SteamOS-like ARM handhelds.

The plugin is the UI. All the work (scanning games, emulators, configs, launching) is done by the `armcade` CLI,
which the plugin bundles and calls.

> **Status: early design.** Nothing to install yet.

Based on [decky-plugin-template](https://github.com/SteamDeckHomebrew/decky-plugin-template) (`90d0780`); see its
README for the build and development workflow.

## License

[GNU GPL v3 only](LICENSE) (SPDX: `GPL-3.0-only`), like [armcade](https://github.com/armcade-dev/armcade). Parts
derived from decky-plugin-template keep their BSD 3-Clause notice in
[LICENSE.decky-plugin-template](LICENSE.decky-plugin-template).
