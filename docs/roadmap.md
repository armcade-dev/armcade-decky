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
- [x] System files after the install: each platform that still needs one says which, with "Fix" to its page.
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
- [x] A platform a RetroArch core runs asks for that core's files; files required as one of a set (a Saturn BIOS of
  either region) say so, and stop being asked for once one is there (`set`, `missing`).
- [ ] CLI: `accepts` (file, dir) per system file, so the picker asks for the right one (firmware: a folder or a
  zip); the plugin asks for a file meanwhile.
- [ ] CLI: `emulators files scan <dir>`, to add BIOS, keys and firmware from one folder.
- [ ] CLI: switch to another installed version ("Use this version"); today `install --version` replaces it.

## 5. Emulator settings

- [x] Controls from `config specs` by `kind` (`enum` → Dropdown, `dir` → picker), values translated by key.
- [x] Per-system settings (Dolphin's GameCube and Wii language); where a setting also applies.
- [x] PS2: "PS2 BIOS" shortcut once ARMSX2 and a BIOS are in; "Console language" launches it (`run --bios ps2`).
- [ ] Steam's language and the player's name (the one friends see) to the CLI, for the emulators' defaults
  (console language, profile names). CLI: a way to receive them.

## 6. Review library (dropped)

Removed: the Games list marks the games something stops and gathers them under a "With problems" tab, where they
are removed several at once. Renaming a shortcut to the CLI's title went with it.

## 7. Game detail

- [x] System, problems, extras (`games show`); Play; Remove from library; Change artwork.
- [x] Game settings, each with where its value comes from and "Back to the emulator's value" (`config --game`).
- [x] Emulator for this game (`games use`).
- [x] Opened from the Games list and from the quick access panel while the game runs.
- [x] Hide in Steam.
- [x] "Armcade settings…" in Steam's own menu of the game, opening its page.

## 8. A game fails

- [x] On a game stopping, `run --last`; a dialog with that game's failed run, translated, offering to prepare the
  game, or to open its page when it has something to press for it.
- [ ] An emulator that starts and then crashes: the CLI records it as started, so nothing is said.
- [ ] CLI: goldens for `run --last` with a result (`started`, `failed`).

## 9. Settings and notices

- [x] Device (`device show`), log (`logs`), about (`version`), remove Armcade (shortcuts, then `self uninstall`).
- [x] Emulator updates in the quick access panel, checked once per Decky session (`emulators update --check`).
- [x] The plugin's own releases in the same place, installed through Decky with one tap (the bundled CLI with them).
- [ ] CLI: goldens for `emulators update --check` and `logs`.
- [x] RetroAchievements: sign in, status, sign out (`retroachievements`).
- [x] Library: a Steam collection per platform, kept as games come and go; a setting turns them off.

## 10. Management UI

The pages as [`ux.md`](ux.md) describes them: Platforms, Emulators, Games, RetroAchievements, Settings.

- [x] Games: the list with its filters, pages, hide, and actions on several games (`doctor` plus a streamed
  `games list` over the shortcuts' folders).
- [x] Platforms: the ones with games; a platform's emulator, installing another, its games.
- [x] Emulators: installed and available; an emulator's builds, system files and settings.
- [x] Emulators installed outside Armcade (by the system, as a Flatpak): marked as such, with no Update nor
  Uninstall; a Flatpak beside Armcade's build has a section of its own for its settings and system files.
- [x] RetroAchievements on its own page.
- [x] Bundle a CLI release that streams `games list` (v0.3.0).
- [x] Checked on the Odin: every page with the real library; hiding and showing a game from the list
  (`collectionStore.SetAppsAsHidden`, read back with `BIsHidden`).
- [ ] Check on the Odin, with the pad: L1/R1 turning pages, X and Y on a game's row; the list with a library of
  thousands.

## 11. RetroAchievements

- [x] Games list: each game's progress, unlocked of all (`retroachievements list`).
- [x] Game page: a summary card, the story and badges (`retroachievements show`).
- [x] The full list of a game's achievements, by tabs.
- [x] Steam's own page of the shortcut: a strip above the play bar, opening "Your Stuff" on the RetroAchievements
  section; that tab starts with them, as a Steam game's starts with its achievements. A stat in the play bar itself
  was dropped: Steam draws it in a class whose render cannot be patched past its first call.
- [ ] After an import, `ra hash` over the new games, so their hashes are cached before the Games list asks for them.

## 12. Problems fixed where they are told, and a page for each core

Why: a problem is told on several pages and fixed on another, reached by "Fix" and keyed by the platform, which
then works out again what is wrong from other calls (a core's missing BIOS had no row: fixed, but the cause stays);
which code is fixed how is in four hand-kept lists; and a frontend's core, a level of its own in the CLI, is a
dropdown with no address, so no link reaches its settings or files.

Rules:

1. A problem is drawn by one component, with its fix in place. The fix acts on the problem's own params (`emulator`,
   the build; `core`; `keys`), never on the page it is drawn on.
2. One pure function turns the problems of a platform or a game, as a set, into their fixes (an emulator and its
   core install as one; Prepare covers a missing emulator). It knows every code; one it cannot fix is text, never a
   link.
3. A page shows the problems the CLI gives for it (`doctor` for a platform, `games show` for a game) and derives
   none.
4. The problem says a file is needed; `files list` gives only its help, what it accepts and where it is.
5. Each level of settings has one home: the emulator's on its program's page, a core's on the core's page, a
   platform's on the platform's page, a game's on the game's page.
6. A page is what its route says: no selection a link cannot express. Links are for browsing; no fix needs one.

Routes: as today, and `/armcade/emulators/<adapter>/cores/<core>`. What runs a platform or a game, the build and
core the CLI gives, links to its program's or its core's page.

Before a release with these: a CLI with `build` in its problems (0.10.0 sends none, and a fix then takes `emulator`
for the build) and `emulators files list --system`: bump the pin.

Steps, each shipped on its own:

- [x] The function of rule 2, tested.
- [x] The component on a platform's page, fed by `doctor`: the rows that install an emulator or a core and add a
  file give way to it.
- [x] The same component on a game's page; "Fix" and its jump to the platform go. A game with its own emulator or
  core is fixed as itself. The failed run's dialog takes its offers from the function too.
- [x] A core's page: installing it, its settings, all its system files, its platforms. The cores installed are rows
  of the frontend's page, the others folded as builds are; the dropdown goes. A platform's and a game's page link to
  what runs them, and say how many optional files it lacks.
- [ ] A Flatpak RetroArch, with files of its own: a section per config on a core's page.
- [x] CLI: a file required by a core for one of its platforms (a Mega-CD BIOS, asked of no one today as its cores
  run other platforms), in `doctor` and `emulators files list --system`; there the optional ones too, so that a
  platform's page counts its own and not all its core's.
- [ ] CLI: each game's core and problems in `games list --long`, so the Games list and the import's result stop
  joining `doctor` and the listing themselves; the import's result by what is missing, with how many games it stops.
- [x] A platform's own settings (Wii's language, the PS2's menu) on its page.
- [ ] CLI: what a game needs of its own (the BIOS of its region, an arcade game's) among `games show`'s problems.
- [ ] `ux.md`: principle 6 and the screens, as each step lands.

To decide: whether the failed run's dialog and the game's page point at "Advanced", to choose another emulator, for
`game_unsupported`, `emulator_unsupported` and `build_unavailable` (today the dialog only closes for them when nothing
else can be fixed).

## Later

- An emulator's update that Steam's reload of the frontend cuts off from its row: the backend would have to say which
  jobs run, as it does for a preparation.
- `controller` in the emulator settings.
- Library settings: a collection for every Armcade game, the platform in a game's name.
