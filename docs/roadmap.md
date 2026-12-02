# Roadmap

What is left for the plugin, in order, from the design in [`ux.md`](ux.md). A step shows only what the bundled CLI
can do (ux principle 7); a step waiting on the CLI says what it needs. The CLI's own roadmap:
[`armcade/docs/roadmap.md`](../../armcade/docs/roadmap.md).

## 1. Status

- [x] Quick access panel: CLI version, each system's emulator and problems, device problems (`doctor`).
- [x] The backend puts the bundled CLI in place and runs it with a clean environment.

## 2. Import

- [x] Pick a folder, `games list`, games already in Steam unselected.
- [x] One shortcut per selected game, named after its `title`.
- [x] Artwork from PlayMatch, in the background, with a toast when done.
- [x] Install the missing emulators, with progress.
- [ ] System files step after the install (with 4).
- [ ] Check on the Odin: a path with an apostrophe; closing the picker without a folder.
- [x] CLI: resolve symlinks in game paths (`/run/media/SANDISK` → `/run/media/armada/SANDISK`).

## 3. Full page

- [x] `/armcade` route with `SidebarNavigation`: Home, Games, a page per system; Import inside Games.
- [x] Layout: margins and scrolling as Steam's own pages.
- [x] Home: each system's problems, opening its page; "Ready to play" when all is well.
- [x] Quick access panel: status summary that opens Home, "Import games", "Open Armcade".

## 4. Systems

- [x] Emulator per system and the alternatives (`systems list|use`); "Install" when not installed.
- [x] Install, update and remove, with progress (`emulators install|update|remove`).
- [x] System files: needed, present, add with the picker (`emulators files list|add`).
- [ ] CLI: `accepts` (file, dir) per system file, so the picker asks for the right one (firmware: a folder or a
  zip); the plugin asks for a file meanwhile.
- [ ] CLI: `emulators files scan <dir>`, to add BIOS, keys and firmware from one folder.
- [ ] CLI: switch to another installed version ("Use this version"); today `install --version` replaces it.

## 5. Emulator settings

- [x] Controls from `config specs` by `kind` (`enum` → Dropdown, `dir` → picker), values translated by key.
- [x] Per-system settings (Dolphin's GameCube and Wii language); where a setting also applies.
- [x] PS2: "PS2 BIOS" shortcut once ARMSX2 and a BIOS are in; "Console language" launches it (`run --bios ps2`).

## 6. Review library

- [x] Go through Armcade's shortcuts: gone files ("Remove"), better titles ("Rename to X"), games with problems.
- [x] Absent mount point grouped as "SANDISK not connected (N games)", never offered for removal.
- [ ] Quick access panel: inline progress and a one-line summary (today it opens Games and runs there).
- [ ] Review with one `games show` for every path (the Games list already does; Review still asks per game).

## 7. Game detail

- [x] System, problems, extras (`games show`); Play; Remove from library; Change artwork.
- [x] Game settings, each with where its value comes from and "Back to the emulator's value" (`config --game`).
- [x] Emulator for this game (`games use`).
- [x] Opened from Review library's problems and from the quick access panel while the game runs.
- [x] Hide in Steam.

## 8. A game fails (on hold)

- [ ] On a game stopping, `run --last`; a translated toast for that game's failed run, opening the page that fixes
  it.
- [ ] CLI: goldens for `run --last` with a result (`started`, `failed`).

## 9. Settings and notices

- [x] Device (`device show`), log (`logs`), about (`version`), remove Armcade (shortcuts, then `self uninstall`).
- [x] Emulator updates in the quick access panel, checked once per Decky session (`emulators update --check`).
- [ ] CLI: goldens for `emulators update --check` and `logs`.
- [x] RetroAchievements: sign in, status, sign out (`retroachievements`).

## 10. Management UI

The pages as [`ux.md`](ux.md) describes them: Platforms, Emulators, Games, RetroAchievements, Settings.

- [x] Games: the list with its filters, pages, hide, and actions on several games (`games show` with every path).
- [x] Platforms: the ones with games; a platform's emulator, installing another, its games.
- [x] Emulators: installed and available; an emulator's builds, system files and settings.
- [x] RetroAchievements on its own page.
- [ ] Bundle a CLI release that has `games show` with several paths.
- [x] Checked on the Odin: every page with the real library; hiding and showing a game from the list
  (`collectionStore.SetAppsAsHidden`, read back with `BIsHidden`).
- [ ] Check on the Odin, with the pad: L1/R1 turning pages, X and Y on a game's row; the list with a library of
  thousands.

## Later

- "Armcade" entry on a library game's Steam page.
- `controller` in the emulator settings.
- Library settings: Steam collections per platform, one for every Armcade game, the platform in a game's name.
