# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Peanuts Native (experimental, on ARM): another way to play Switch games, chosen on a game's page. It prepares each game
  once, from the same file Eden runs, and says which version of the game it needs when yours is another. Updates and DLC
  added for Eden serve it too.
- Peanuts Native's settings include asynchronous shaders and a fix for games whose picture flashes.

### Changed

- A game your platform's emulator does not run now plays with the next one that does, and its page says so.
- A game being prepared shows what it does and its progress in one row, with Cancel where Play will be.
- The quick access menu opens Armcade and adds games in two rows, and shows the rest only when there is some: the
  game running with its next RetroAchievements milestone, the one being prepared, what stops games and updates.
- Emulators update from the quick access menu: each one's row shows its icon, both versions and the progress, with a
  button to cancel.
- Updates are looked for once a day, also on a device that is only ever suspended.

### Fixed

- An emulator is no longer updated on its page while a game runs, which would replace its files under it.
- Updating Armcade waits for what is in progress, a download or a game's preparation, rather than cutting it short.
- Armcade's update is no longer offered again once installed, when the quick access menu is reopened on its panel.
- An emulator's update is no longer offered again once installed, when updates were looked for while it downloaded.
- A Switch remake gets its own artwork, not that of the older game it shares its name with.
- Games to add that must be prepared first are no longer said to be ready to play.

## [0.10.1] - 2026-12-31

- Bundles armcade 0.11.1: on ARM, Xbox 360 games run with Xendroid+ unless you chose another emulator. It is downloaded
  the first time; saves are shared with Xenia Edge, settings are not. To go back, pick Xenia Edge on the Xbox 360's
  page or on a game's.

## [0.10.0] - 2026-12-31

- Bundles armcade 0.11.0: Sega Saturn, Xendroid+ for Xbox 360 games on ARM, and Xbox 360 games that no longer hang the
  GPU of Adreno 8xx handhelds.

### Added

- Sega Saturn: its BIOS files by name, and a missing one told as "one of" the two: either region's BIOS is enough.
- VSync, on the page of each emulator that has it.
- Accurate rounding, antialiasing and anisotropic filtering, on the pages of Xenia Edge and Xendroid+ and of their
  games; frame rate, 60 instead of 30, on the page of a game Xendroid+ can run so (Blur).
- A page for each RetroArch core: installing it, its system files (the optional ones too, each with its
  platforms when not for all), its settings and its platforms. RetroArch's page lists the installed ones above its
  settings and the others, folded, at the end.
- A game's page links to the settings of the emulator or core that runs it. There and on a platform's page, the link
  says how many optional system files for that platform have not been added.

### Changed

- A core's page no longer calls a system file optional when it is for some of the core's platforms only (the
  Mega-CD BIOS on Genesis Plus GX's); the Mega-CD BIOS rows name their file and size; a system file's single button
  stays beside its text on a narrow page.
- What is set for one platform alone (the Wii's and the GameCube's language, the Wii Remote, Banana Native's console
  mode) and the PS2's "Console language" are on that platform's page, no longer on the emulator's.
- A platform run by RetroArch links to its core's settings, not to RetroArch's.
- Back returns to the row a page was opened from, on the Platforms and Emulators lists and on the page of a platform, a
  game, an emulator or a core, as it did on the Games list.
- A platform's page shows an install's or a file's progress, "Cancel" and error next to the button pressed, and any
  other page that needs the same shows it too: another platform's, the emulator's, a game's.
- A game's page fixes each of its problems in place, system files included; "Fix" and "Set up its platform", which led
  to the platform's page, are gone.
- The dialog of a game that failed to start offers its page only when there is something to press there: also for a
  missing emulator or core, no longer for a full disk or a game the emulator cannot run. After an import, "Fix" is
  likewise shown only for a platform with something to press.
- "Update to X" is no longer on a platform's page: an update stops no game. It stays on the emulator's page and in the
  quick access panel.

### Fixed

- A game with an emulator or a core of its own is fixed as such: before, "Fix" led to its platform, which showed the
  state of another emulator.
- An emulator is no longer installed twice at once from two pages, an import or a game being prepared, which broke the
  first download.
- The emulator a game is being prepared with can no longer be updated or uninstalled until that ends.
- A platform's page shows every problem that stops its games, each with its fix: PlayStation 3 without RPCS3 nor its
  firmware said only that RPCS3 was missing. The files can be added once the emulator is installed.
- A platform run by a RetroArch core shows the system files that core lacks, with "Add": before, a missing BIOS
  (SwanStation's, a Saturn core's) stopped the games and the platform's page said nothing.
- A system file just added to a RetroArch core no longer shows as missing for a moment.

## [0.9.0] - 2026-12-29

### Added

- RetroArch's general settings (aspect ratio, whole-number scaling, smoothing, menu language, screen filter), which
  each core and each game can change, and more settings of its cores, also per game: resolution, steady 3D, handheld
  colors, Game Boy colors, less flicker.
- A setting says which level it follows: the emulator, the platform or the core. What Dolphin and Banana Native keep
  per platform has its own section.
- Screen filter for RetroArch: the shader preset the picture is drawn with, chosen from the installed ones, the
  recommended first.

### Changed

- Bundles armcade 0.10.0: setting levels, RetroArch's settings and screen filters, and cartridge and DS games in a
  `.7z`.
- An emulator of more than two platforms gives how many instead of naming them all, in the list and in its settings.

### Fixed

- The buttons of an emulator to install no longer run off a narrow screen: they shorten to "…" and an icon. Those of a
  system file go below its name, and a setting shows the whole value it follows.
- Choosing another RetroArch core no longer leaves the previous one's settings or error under its name.

## [0.8.0] - 2026-12-27

### Added

- PCSX2 for PS2 games on x86_64 devices, with the CLI that adds it: its BIOS's help is translated.
- An emulator opened from Armcade lists the library's games: Dolphin, ARMSX2, DuckStation, Eden, Azahar and PPSSPP,
  each with its systems' folders on internal storage and the cards, after the user's own.

### Changed

- Bundles armcade 0.9.0: PCSX2 for PS2 on x86_64, ARMSX2's settings per game (widescreen included), PS2 games as
  CSO, and the library's games in an opened emulator.

### Fixed

- Returning from a game's page keeps your place in the Games list, the game in focus. While scrolling the Games
  list, the add-games list or the file picker, the next rows load before you reach the end, so the list no longer
  appears to end early.

## [0.7.0] - 2026-12-26

### Added

- Games just added show among the recent games of Steam's home for a week, tagged as new, as a purchase does: the
  last five.

### Fixed

- Armcade's entry in Steam's game menu and the RetroAchievements section in "Your Stuff" are back on Steam's beta
  with Decky 4.
- A game just added joins its platform's collection on that Steam too.

## [0.6.0] - 2026-12-25

### Added

- Banana Native settings: language, console mode and a frame rate limit, for every game or for one.
- A game's page lists what it takes on disk under Files: the game, its updates and DLC, and the files prepared
  for it, with their sizes where the CLI gives them and the total. A group of many files opens and
  closes to show them all.
- A game that fails to start says why: a dialog with the reason once it stops, offering to prepare the game or to
  open its page in Armcade, instead of only going back to the library.
- Deleting a game from disk also deletes what its emulator prepared for it (a Switch 2 game's pack, gigabytes),
  and says how much; it stays when another copy of the same game is in the library. A switch in the confirmation
  deletes the game's updates and DLC too, unless another copy of the game uses them.
- Nintendo Switch 2 as a platform, with the Switch's icon, and its games (`.nup`), which Banana Native runs.
- A game's page: "Prepare", for a game its emulator must prepare once before it runs (a Switch 2 game for Banana
  Native; it rewrites the game's code and translates its shaders, for minutes). It installs the emulator when
  missing, shows each step with a bar and can be cancelled. One game is prepared at a time, and it goes on with the
  page closed: the page finds it again, and a toast says when the game is ready or could not be prepared.
- PSP DLC: found by Import and on the PSP's page like Switch updates and DLC, and copied
  to PPSSPP's updates folder (`ROMs/psp_updates` when it has none). Import offers each platform's in turn.
- 3DS updates and DLC: their CIAs are found by Import and on the 3DS's page like Switch
  updates and DLC, an update shown by its version ("Update 2.4.0"), and copied to Azahar's updates folder
  (`ROMs/n3ds_updates` when it has none), which the CLI unpacks them into. An encrypted one is shown with its
  problem and cannot be ticked.
- A PSP DLC not copied because another pack of its game has the same folder name is reported.

### Changed

- Bundles armcade 0.8.0: Banana Native, Nintendo Switch 2 games, PSP DLC, and 3DS updates and DLC.
- A game counts on the emulator that runs it, which may not be its platform's (its own choice, or a format only one
  emulator reads): the Games list and the import review show that emulator's problems, the import installs it, and a
  game's page offers only the emulators that can run it.
- Updates and DLC are offered only to the games whose emulator reads the folder they are copied to.
- An emulator that shows nothing a controller can drive when opened with no game (Banana Native) has no "Open".

### Fixed

- The games list kept what it read when Decky started: a game prepared, or an emulator updated, outside the
  plugin still showed its old warning. It is read again each time Armcade's page opens.
- Updating Armcade from its quick access panel or Settings › About: the button stayed after the update until the
  panel was opened again, inviting a second install.
- An emulator that does not run a system, or does not run on the device, was reported as "No emulator runs…" or
  in the CLI's English: it now has a text of its own.

## [0.5.0] - 2026-12-20

### Added

- Multi-disc games as one game (GameCube, PlayStation, Dreamcast, Sega CD): the discs of a game show as one entry,
  which runs them as a playlist so the emulator changes discs. Games already in the library keep their first disc's
  playtime and artwork; the other discs' entries are removed after asking. "Multi-disc games as one" in Settings
  turns it off.

### Changed

- Bundles armcade 0.7.0: multi-disc games, 3DS screens side by side on Azahar's first install, and Azahar's
  screen layout, region and graphics API settings take effect.

### Fixed

- Collections per platform with Armcade on more than one device of a Steam account: each device made its own, and
  Steam keeps one collection by a name, so each replaced the other's and they showed empty. A platform now reuses the
  collection with its name (from another device, or your own) and holds each device's games in it; Armcade only adds
  or removes its own games, and no longer deletes a collection: turning the setting off or removing Armcade leaves
  its collections empty, to delete in Steam if you want.
- Artwork for a title with "&", "+", "#" or "%" (Mario & Luigi): the search was cut or changed there and could set
  another game's pictures (Mario Party 5).

## [0.4.0] - 2026-12-19

### Added

- Games: a trophy at the end of each row with the game's RetroAchievements, unlocked of all (`20/89`), or all of
  them when signed out. Games RetroAchievements does not have show none. Needs the CLI's `retroachievements list`.
- A game's page: a RetroAchievements card with your progress (unlocked of all, points, hardcore, the missable ones
  left), the story's steps and next milestone or "Beaten", and your unlocked badges; signed out, the set's size and a
  way to sign in. A refused sign-in, being offline or a dump RetroAchievements does not know is said in one line.
  Needs the CLI's `retroachievements show`. The card opens the game's full list: the same card and story, then tabs
  (L1/R1) for all, pending, earned, story and missable, each row with its badge, points, rarity, hardcore mark and
  type.
- Steam's own page of an Armcade game: a quiet RetroAchievements line above the play bar, with the story's steps (or
  the achievements' bar without a story) and unlocked of all and points earned, read again when the game stops; A or
  a tap opens the "Your Stuff" tab on the game's RetroAchievements. Signed out, the set's size.
- Steam's "Your Stuff" tab of an Armcade game starts with its RetroAchievements, as a Steam game's starts with its
  achievements: the game page's card, story and badges.
- RetroAchievements cards: with a story, one card with the story on the left (its steps, count and next milestone)
  and the achievements as numbers on the right.

### Changed

- Bundles armcade 0.6.0: 3DS games run with Azahar RF by default, the Adreno-tuned build, keeping Azahar's settings
  and saves.

### Fixed

- A game's RetroAchievements no longer fail to load when it has many achievements (Mario Kart Wii's 202): the
  backend now reads the CLI's longer answers.
- Games: the page no longer stays loading for ever after a game is removed. Steam still lists a shortcut just removed,
  with no details, and reading its exe failed; a reading that fails now shows as an error and the next one tries again.

## [0.3.0] - 2026-12-15

### Added

- Emulators: one installed outside Armcade, by the system or as a Flatpak, says so and has no Update nor Uninstall,
  which are done where it was installed. A Flatpak keeps its own settings and system files: with one installed
  beside Armcade's build, the emulator's page has a section of each for both, named after the build. Needs the CLI's
  Flatpak support.
- Names for Dolphin's Wii Remote layout (`wii_controller`) in every language: with a Nunchuk, alone, with a
  relative pointer, sideways or as a Classic Controller, per emulator or per game.
- Xbox games show the console's icon, from RetroArch's XMB monochrome set, instead of the generic pad. The Xbox
  360, Wii U and PlayStation Vita have theirs too, for when the CLI recognises their games.
- Xbox 360: the names of Xenia Edge's upscaling setting (bilinear, AMD CAS, AMD FSR), in every language.
- Emulators: an installed emulator has an Open button, which starts it with no game, on its own interface, for what
  Armcade offers no setting for. It says "Opening…" until Steam has started it. Needs the CLI's `emulators open`.
- Emulators: a build's buttons take the width of their text and go below its name when they do not fit, instead of
  running over each other with a long version to update to.

### Fixed

- An error whose text names a value it does not carry (a download that fails its checksum is an invalid file with
  no `{path}` nor `{key}`) shows the CLI's message instead of the text with its placeholders.

## [0.2.0] - 2026-12-06

### Added

- Add games: a folder with more than 30 files has a search field at the top of the file picker, which narrows its
  list by name.
- Add games: games and folders are ticked alike in the file picker, with X or the box at their right, to add
  several folders and games at once.
- Switch: find updates and DLC in a folder (a USB drive included) and copy the ones for your games next to them,
  in a folder Eden reads.
- Add games: the updates and DLC found with the games, for them or for games already in your library, are offered
  once the games are added, by game, with the newest update and the DLC you lack ticked; "Skip" leaves them. Picking
  only updates or DLC goes straight to them.
- Each release lists its zip's checksum in `SHA256SUMS`.
- A system file added (a BIOS, keys) says so in a notification.
- Add games: when it is done, each platform that still needs something (a BIOS, keys, firmware) says what, with
  "Fix" to its page; what an emulator installed just then needs shows too.
- Armcade updates itself: a new release shows under Updates in the quick access panel and in Settings → About,
  and Decky installs it after asking.
- Armcade's CLI updates itself to its newest release each time the plugin loads, without waiting for a plugin
  release; the one the plugin bundles is the oldest it keeps.

### Changed

- Add games: while a folder is searched, the games found so far show by platform, and "Stop and choose" offers
  them without waiting for the rest; the folder being searched shows too, so a long search does not look stuck.
- Add games: games are chosen by platform, a row each with how many are ticked, their size and what the platform
  still needs; A ticks a whole platform, and its arrow (or the Menu button) opens its games to untick some. Big
  folders stay quick to move through.
- Games loads faster: it lists the games' folders and asks each platform what it needs, instead of reading every
  game file each time the library changes. Add games reads each game once, not twice.
- Add games: a folder with thousands of files opens at once in the file picker, which draws its rows as you scroll;
  going up a folder puts the focus back on the folder you left.

### Fixed

- Games: a problem fixed (a BIOS added, an emulator installed) leaves the list at once; its warning stayed until
  Armcade was reloaded.

## [0.1.0] - 2026-12-05

### Added

- French, German, Brazilian Portuguese, Russian, Simplified Chinese and Japanese, picked from Steam's language.
- The page that receives games over Wi-Fi speaks the browser's language.
- Every setting and system file has its name and help in each language, the 3DS screen settings and RetroArch's
  BIOS files included; a system file two emulators share a name for (firmware, BIOS) gets the help for the right one.
- Releases: a zip for Decky's "Install plugin from zip", with the CLI for aarch64 and x86_64.
- "Armcade settings…" in Steam's menu of an Armcade game (its page's options button, or the game in the
  library) opens the game's page in Armcade.
- RetroArch's core: a platform, or a game, that RetroArch runs picks its core from the ones that run it, best
  first; one not installed is installed from there.
- RetroArch's page: its general settings, then one core at a time, the installed ones first: an installed core
  shows its own settings, its system files and its platforms; another, the way to install it.
- Icons for the classic platforms RetroArch runs (NES to Dreamcast, Atari, PC Engine, Neo Geo Pocket, WonderSwan),
  and the names of the Mega-CD and the 32X.
- Steam collections per platform: each platform with games gets a collection in Steam's library, named after it
  and kept as games come and go. Settings → Library turns them off.
- Receive games over the network: Games → "Receive games over the network" shows an address and its QR code; a phone
  or a PC opens it and drops games (files, or a PS3 game's folder), which go to the chosen disk's ROMs folder with
  a Steam shortcut each. Plain HTTP, alive only while the screen is open.
- Quick access panel: status, add games, open Armcade, emulator updates and, while one runs,
  the current game.
- Full page: Platforms, Emulators, Games, RetroAchievements, Settings.
- RetroAchievements: the account with its picture and points, and for each emulator whether it is signed in and
  in hardcore or softcore.
- A game's, a platform's and an emulator's page and adding games keep the full page's
  sidebar, with their section chosen, under a title with a way back.
- Add games: one page for every way games come in (scan the ROMs folders, choose a folder or a disk, receive over
  the network), opened from Games and from the quick access panel; Games is the library alone, and shows an import
  under way.
- Add games: the games found are reviewed by platform, ticked as in the picker (Y ticks all or none); the ones the
  library already has are counted, not listed.
- Games: every Armcade game, with a tab per platform and one for the games with problems (L1 and R1 move between
  them), search, an icon on the games hidden in Steam or with problems, and actions on one or several: hide in
  Steam, remove, choose emulator. A game has its own menu on the Menu button or a long press. What is shown is kept
  when coming back from a game's page.
- Games: each game shows the cover Steam has for it; its platform's icon when it has none.
- Platforms: the emulator that runs each and what stops them, installing another.
- Platforms are listed by maker, kind and year everywhere (Platforms, the Games tabs): the makers by name, each
  with its home consoles, then its handhelds, oldest first. The Platforms page has a section per maker.
- Import: pick a folder, choose games (each with its size), one Steam shortcut each, artwork from PlayMatch in the
  background, missing emulators installed. It follows the CLI's `games list --long`, then `games show`.
- Import: copy the chosen games to internal storage or a disk (`<root>/ROMs/<system>`) before adding them, with
  progress and cancel, found again after leaving the page; needs the CLI's `games copy`.
- Import: look for new games in the `ROMs` folder of internal storage and of every disk, without picking a
  folder; files are listed by name and only the new ones are read.
- Game page: delete a game's files from disk along with its Steam entry; needs the CLI's `games remove`.
- PlayStation 3: its name and icon among the platforms; installing its firmware shows that it is under way.
- Emulators, Platforms: an install, an update or a system file being added can be cancelled.
- Game page: move a game to internal storage or another disk; its Steam entry follows, keeping playtime and
  artwork. Needs the CLI's `games move`.
- Storage: internal storage, cards and USB disks with their free space. A USB disk, which the system does not mount
  by itself, is mounted here, read-only; unmounted, a disk is safe to unplug. No root: `udisksctl` runs in the
  user's own systemd.
- A folder and file picker of Armcade's own, which fits the screen and starts from the disks, mounting the one
  chosen when it is not. Importing, a folder shows its games, to tick some or take them all.
- Emulators: installed and available; builds to install, update and remove, system files, settings, the PS2's
  BIOS menu.
- Game page: the game's cover with its platform, size, emulator, where it is and whether it is ready to play; play,
  change artwork, move, delete, hide in Steam, emulator and settings of its own. Removing it from the library
  without deleting it is offered for the games that cannot be deleted or are outside the ROMs folders.
- RetroAchievements: one sign-in for every emulator.
- Settings: device, about, log, remove Armcade.
- Icons and states on rows: the console (RetroArch's XMB monochrome icons), the emulator (its own icon, read from
  what is installed), ready, to fix, update available.
- English and Spanish, following Steam's language.

### Changed

- Clearer texts in English and Spanish: they say what each option does, in Steam's own words (library, uninstall,
  SD card, USB drive), and every error says what to do next.
- A game's page offers "Play" only when nothing stops the game: what it lacks and Armcade installs (its emulator,
  RetroArch's core) is installed from there, anything else is fixed from its platform's page.
- Add games: the review says what will happen in plain words ("4.2 GB will be copied to SANDISK", "Do not copy:
  leave them where they are"), with the places to keep the games first and the size of what is ticked.
- Add games: copying, adding and installing what the games need show in a window of their own, with a bar for
  the whole of it, how much is copied and about how long is left. "Hide" lets it go on behind.
- Add games: copying several games shows one progress for all of them, by their size, not one bar per game.
- Add games: the picker's button says what it does, "Add all" for a folder and "Add 3 games" for the ticked ones.
- Add games is a section of its own, the first of the sidebar, and comes right under the status in the quick
  access panel; with no games yet, Platforms offers it too.
- Add games: one way in for games on the device or a disk, "Choose games"; the games copied by hand into a ROMs
  folder are offered on the same page when there are some, with no scan to ask for. The review asks where to keep
  them: where they are, internal storage or a card. Games on a USB disk are copied by default, to the disk with
  most room; kept where they are, the page says they play only while that disk is connected. X adds the ticked
  games from any row.
- Sizes read as Steam writes them: GB and MB.
- Quick access panel: the status says where the problems are ("1 problem on PlayStation 3") and opens that
  platform; a platform without games no longer counts. Counts read as "4 games".
- Platforms: the ones without games are listed too, in a last section, with no state. A platform's page shows the
  emulator that runs it, a dropdown to change it, and only what it needs (install, update, a problem to fix); its
  games come with their size.
- Storage: every disk reads the same ("130 GB free of 442 GB") under a bar that tells Armcade's games from the
  rest, with how many games it holds and what they take; the page follows disks that come and go by itself, so
  "Check again" is gone.
- About: Armcade's mark, and the versions of Armcade Decky and Armcade CLI by those names.
- Game page: moving a game is a button naming the other disk ("Move to SANDISK"); with several disks, a list that
  says "Choose a disk" in place of an empty box.
- Game page: "Change artwork" opens a picker: search by name, the games found with the game's platform first, and
  every cover, header, background and logo of the one picked, to choose each or apply the best of all.
- An emulator's page shows the builds that are installed, or its main one to install; the rest unfold.

### Fixed

- Settings changed in the emulator's own menu to a value the plugin does not offer show as "Custom (value)" instead
  of as the default.
- RetroAchievements: the sign-in help no longer names two emulators; the page lists the ones the CLI signs in.
- RetroAchievements: the password is hidden as it is typed, in Steam's own password field, with its eye to see it.
- Emulators: an install shows its progress under the emulator being installed, not after the last one.
- Platform page: an install or update shows its progress under its button, not after the emulator's other rows.
- A system file an emulator lacks (a BIOS) is added from the platform's page, with "Add" on its warning, which
  only led to the emulator's page. There, an emulator lacking one no longer shows as fine, and its system files
  come right under its builds.
- A game just added goes into its platform's collection: the first of a platform left its new collection empty.
- Nintendo DS and Nintendo 3DS show their name and icon, and stand among Nintendo's platforms; the platforms
  Armcade learns next (Game Boy, Nintendo 64, Dreamcast…) will show their name at once.
- Games added where they are (not copied) all show in Games at once: the last ones were missing until Armcade was
  reloaded.
- A dropdown's menu is titled after its setting, not after the option chosen.
- Touch: the first tap on a row of a page scrolled down opens it; it only moved the page, and a second was needed.
