# Plugin UX

What the Decky plugin offers and how it is navigated, before designing screens. It builds on
[`architecture.md`](../../armcade/docs/architecture.md) (Plugin UI, Flows) and [`cli.md`](../../armcade/docs/cli.md);
where it departs from them it says so in [Changes to the architecture](#changes-to-the-architecture).

Status: agreed with the CLI side (2026-12-01); design artifact in progress.

## Principles

1. From first boot to the first game without a terminal: a first-run wizard, then one button.
2. Every problem comes with its fix, where it is told: "Firmware missing" carries "Add firmware", not a link to
   another page. One with nothing to press is text.
3. Controller first: footer legends (A, B, X, Y), visible focus, no text to type except the RetroAchievements login.
4. Nothing destructive without a preview and a confirmation.
5. Looks like Steam: `@decky/ui` components only, no custom styling beyond a row's icon and state: a console's
   icon (RetroArch's XMB monochrome set), an emulator's own icon, read from what is installed (the CLI names the
   file; its initial otherwise, as Armcade ships nobody's logo), a green tick when all is well, a warning when
   something is to fix, an arrow when there is an update, and versions in the quick access panel in monospace, the
   new one in blue. The one exception is RetroAchievements' blocks (summary card, story, achievement rows), laid out as
   Blip does at the user's request, in Steam's panels, blue and fonts: plain rows left the numbers small and the right
   half empty.
6. Each thing is fixed where it is told, and lives on its owner's page. A **platform** (Switch, GameCube…) says which
   emulator runs its games and what stops them, and holds what is set for it alone (Wii's language); an **emulator** owns
   its other settings and its system files, whichever platforms it runs, and so does each **core** of a frontend
   (RetroArch); a **game** has its own problems, as it may run with another emulator or core than its platform. A
   platform's and a game's page link to what runs them: to browse, never to fix. A platform is never set up: the ones
   without games wait in a last section, with no state to look at.
7. The plugin offers only what the bundled CLI can do: a feature whose command does not exist yet is not shown.
8. Games are playable with the pad as installed: the CLI binds player 1 to Steam's virtual pad (`controller steam`)
   on each emulator build's first install, so the user never sets it.
9. Playing and browsing art stay in Steam's library. The plugin's game list is for managing: filter, open a
   game's page, hide, remove, several at once.
10. Stateless: Steam's shortcuts are the library and the plugin keeps no list of folders or games. Importing a folder
    is a one-off action; changing that folder afterwards changes nothing until it is imported again.

## Navigation

```text
Quick access panel
├── Playing now: a card with the game and its next milestone → its page (Y: its achievements)
├── In progress: the game being prepared → its page
├── Open Armcade, with how many games → the full page
├── Add games → its section on the full page; not while playing, first while there are no games
└── Pending: what stops games → its platform; updates, each taken in its row

Full page (SidebarNavigation)
├── Add games          the first section: everything else starts from it (see Import)
├── Platforms          the platforms that have games → a platform: its emulator, its own settings, its games
│                      → what runs it
├── Emulators          installed and available → an emulator: builds, system files, settings
│                      → a core of RetroArch: system files, settings, platforms
├── Games              the list of games to manage, and a button to Add games
├── RetroAchievements  one account for every emulator
└── Settings           library, device, log, about, remove Armcade

Game detail     opened from the Games lists and from the optional entry on the game's Steam page

First-run wizard (full page route, shown until finished or skipped)
Import (pick a folder, games, artwork, install what is needed) → System files
```

The quick access panel is narrow: anything with lists or forms opens the full page.

Every page has an address (`src/routes.ts`) and shows what it says: nothing on it is chosen first. Back returns to the
page left, whatever its section, and to the row that opened the other: as soon as that row is drawn, and never once the
user has moved.

## Screens

Source: **CLI** (existing command), **plugin** (Steam, PlayMatch or plugin state), **CLI gap** (see
[CLI gaps](#cli-gaps)).

### Quick access panel

| Feature | Source |
|---|---|
| Open Armcade, with the number of games, and Add games, with what an import is doing; that one not while playing, unless one is under way. The rest only while there is some, so what asks for something stands out | plugin, CLI `doctor` |
| The Armcade game running, in one card: its cover, how far its story is and the next achievement (after the story, how many are unlocked; signed out or with none, the cover and the name). What stops other games is not told then, and updates are counted, "when you quit" | Steam, CLI `retroachievements show` |
| The game being prepared, with its step and progress. Cancelled on its page: an emulator's update never offers to cancel it | CLI `games prepare` |
| What stops games: the problem itself when it is one, else how many and where | CLI `doctor` |
| Emulator updates, looked for once a day: the emulator's icon and both versions. A updates in the row, with its progress and a button to cancel, and goes on with the panel closed; Y opens the emulator's page; done, the row says so until the panel closes. None while a game or an emulator of Armcade's runs, here or on the emulator's page, as the CLI does not check before replacing its files; one cancelled or failed then keeps its row | CLI `emulators update --check`, `update` |
| Armcade update: the newest release, installed by Decky after its own prompt (also in Settings → About). Not while a job runs: replacing the plugin stops them all | GitHub releases, Decky's `utilities/install_plugin` |

### Games

| Feature | Source |
|---|---|
| Import (see [Import](#import)) | plugin, CLI `games list` |
| The list, drawn a window at a time as it scrolls (a library may hold thousands): every Armcade game with its platform, file and state (own settings, problems); an icon at the row's end when it is hidden in Steam or something stops it | Steam shortcuts, CLI `doctor` and `games list --long` over the shortcuts' folders |
| A trophy at the row's end with the game's achievements, unlocked of all (`20/89`) or all when signed out (`89`); none for a game RetroAchievements does not have, nor until the list is read | CLI `retroachievements list` over the shortcuts' folders |
| A tab per platform and, while there are some, one for the games with problems (L1/R1); search | plugin |
| A game: A opens its page, X hides or shows it in Steam, Y starts selecting; back from its page, it has the focus again | plugin |
| Several games: select all the filtered ones; hide or show, remove from the library, choose their emulator | plugin, CLI `games use` |

### Platforms

| Feature | Source |
|---|---|
| The platforms with games: how many, the emulator that runs them, what stops them; the device's problems | Steam shortcuts, CLI `doctor` |
| The platforms without games, in a last section: the emulator that would run them, no state | CLI `doctor` |
| A platform: the emulator that runs it, changed with a dropdown when there are several; under it, every problem `doctor` gives for it, each with its fix in place: "Install" (an emulator and its core at once), "Add" per missing system file (once its emulator is installed), else its text. A fix's progress, "Cancel" and error show in its row, on every platform's page that offers it; an install's, on the emulator's page too. Done, the focus goes to the next. An update stops nothing: it is on the emulator's page and in the notices | CLI `doctor`, `systems list`, `systems use`, `emulators install`, `files list`, `files add` |
| "Flycast settings": the page of what runs it, its core's or its emulator's, for settings and system files. How many optional files it could be given for this platform, in words and with no warning | CLI `emulators files list --system`, plugin |
| What is set for the platform alone (Wii: language, Wii Remote), under "Wii settings · Dolphin"; no section when there is nothing. Another installed emulator that keeps some for it has its own section, after that of the one that runs it, as a game may run with it: "Only for games that run with Banana Native" | CLI `config specs --system` |
| PS2: "Console language" opens the PS2's own menu (see [PS2 language](#ps2-language)) | CLI `run --bios ps2`, plugin |
| Its games: how many and their size, opening the list filtered; "Remove these games from the library" | plugin |

### Emulators

Builds of one program (Eden, Eden nightly, the GCC ones) are one entry (the CLI's `adapter`) and share its settings
and system files. A Flatpak of it keeps its own (`~/.var/app`), so with one installed beside Armcade's build the page
has a settings and a system files section for each, named after the build.

| Feature | Source |
|---|---|
| Installed: platforms, installed builds and versions, updates available, problems | CLI `emulators list`, `update --check` |
| Available: "Install" (its main build) and "Details", shortened to an icon and "…" where they do not fit | CLI `emulators install` |
| An emulator: its installed builds (the main one when none is) with install and remove, and "Update to X" only when there is one, with a progress bar; the other builds unfold from "3 more builds" | CLI `emulators install`, `update`, `remove` |
| A build installed outside Armcade (`install`: `system`, `flatpak`): no update nor uninstall, which are done where it was installed; it says how it was installed | CLI `emulators list` |
| An installed build: "Open" starts it with no game, on its own interface, from a shortcut removed when it closes: for what Armcade offers no setting for. Its game list shows the library's games (its platforms' folders on internal storage and the cards). Not offered for a build the CLI says is not `openable`: alone, it shows nothing a controller can drive | CLI `emulators open <build>`, `emulators list`, plugin |
| "Check for updates": asks again (they are looked for once a day) and says when there are none | CLI `emulators update --check` |
| System files: which are needed, which are there, add with the file picker; its progress and error under the file, on every page that asks for it | CLI `emulators files list`, `files add` |
| The platforms it runs, each opening its page; when it keeps settings for one alone, a line says they are there | CLI `systems list`, `config specs --system` |
| Settings from `config specs`: the emulator's own level. What it keeps for one platform alone is on that platform's page | CLI `config` |
| RetroArch: its installed cores, above its settings, with every platform each runs; the others last on the page, folded into "73 cores", each once under its main platform. Each opens its page | CLI `emulators list` |

A core (`/armcade/emulators/<adapter>/cores/<core>`), in this order:

| Feature | Source |
|---|---|
| Not installed: "Install", RetroArch with it when missing; its progress, "Cancel" and error in its row. When RetroArch was installed outside Armcade, it says so: its cores are installed there | CLI `emulators install --core` |
| Every system file it reads, needed or optional, first as they are few and what a link comes for; one not for every platform it runs says for which | CLI `emulators files list --core`, `files add` |
| Its settings, once installed: each its own or "Same as RetroArch" | CLI `config specs --core` |
| The platforms it runs, each opening its page; then RetroArch's page | CLI `emulators list`, plugin |

`controller` appears with the other emulator settings in a later phase, from `config specs` like the rest.

### RetroAchievements

| Feature | Source |
|---|---|
| Sign in with user and password (Steam's keyboard) | CLI `retroachievements login` |
| Signed in: user, score, each emulator's state; sign out | CLI `retroachievements status`, `logout` |

### Game detail

| Feature | Source |
|---|---|
| Artwork, system, emulator | CLI `games show` |
| What stops it: every problem `games show` gives, with its own emulator and core, each with its fix in place as on a platform's page. "Play" takes their place once there is none, and the focus with it | CLI `games show`, `emulators install`, `files list`, `files add` |
| Files: the game, its extras (Switch updates and DLC, PSP DLC, 3DS updates and DLC) and what was prepared for it (`generated`), each with its size when the CLI gives one (`size`, `extras_size`, `generated.size`) | CLI `games show` |
| Play | plugin (`SteamClient.Apps.RunGame`) |
| Prepare, the fix of a game its emulator must prepare once (`game_not_prepared`): it takes minutes and installs the emulator too, so it waits for an install of it started elsewhere, and until it ends that emulator is neither updated nor uninstalled, and its page names the game being prepared. Its step in words, a bar (moving alone until the step sends a progress), "keep the device awake", in its row, and "Cancel" where "Play" will be; one game at a time, another's page says so. It goes on with the page closed: the page finds it again, and a toast that opens the page says the game is ready, or that it failed when its page, which says why, is not open | CLI `games prepare` |
| Remove from library: removes the Steam shortcut | plugin |
| Change artwork: a page of its own (see [Artwork](#artwork)) | plugin |
| RetroAchievements: a summary card (unlocked of all, percent, points earned of all, a bar, hardcore and missable left; signed out, the set's achievements and points and a way to sign in), the story (a bar of its steps, the win condition gold once earned, its count and in hardcore when it differs, the next milestone or "Beaten"; with progress, one card: the story on the left and the achievements as numbers on the right, the story's bar replacing the achievements' one), up to six unlocked badges; a refused sign-in, offline or no set for the dump said in one line | CLI `retroachievements show` |
| Signed in, view all achievements (A on the card or the badges; signed out the CLI gives no list to open): a page of its own titled with the game, the same card and story, then tabs (L1/R1: all, pending, earned, story, missable, each only with achievements in it) of rows in RetroAchievements' order: badge, title with hardcore and type marks, description, points and rarity | CLI `retroachievements show` |
| Game settings: each shows whether it is the game's own, or whose it follows | CLI `config specs --game` |
| "Same as Snes9x (…)" per setting: back to the value it follows | CLI `config unset --game` |
| A `game_unidentified` game (e.g. an XCI without keys): settings section disabled, with the reason | CLI `config specs --game` |
| Advanced: emulator for this game, among those `games show` says can run it (every one of its platform with a CLI that does not say), or back to the platform's (e.g. TOTK on the GCC build); then the page of what runs it, as on a platform's page | CLI `games use`, `games show`, `emulators files list` |
| Hide in Steam: out of Steam's library, still one of Armcade's | plugin (`collectionStore.SetAppsAsHidden`) |

### Storage

| Feature | Source |
|---|---|
| Internal storage, cards and USB disks, each in the same words: a bar (Armcade's games, the rest, free), free space of the total, the games on it and what they take | plugin (`roots`, `volumes`), CLI `games list --long` |
| Mount a USB disk (read-only), unmount a disk to unplug it | plugin (`udisksctl`) |
| Read again every 3 s while the page is open, so a card put in shows by itself | plugin (`lsblk`) |

### Settings controls

Emulator and game settings are drawn from each spec's `kind`, never from its key:

| `kind` | Control |
|---|---|
| `enum` | `Dropdown` with the spec's `options` (value labels translated by key and option, else shown as is) |
| `dir` | Row with the current folder and the file picker |
| `preset` | Button with the current preset; its dialog lists `config options`: off, the recommended, the rest by folder |

A setting of any other kind is not shown.

A core's or a game's setting without a value of its own shows the level it follows, with its value ("Same as RetroArch
(4:3)"): its first option, which goes back to following it. More than two platforms are given as a count, in a setting
and in the list of emulators.

### Settings

| Feature | Source |
|---|---|
| Library: a Steam collection per platform, unless turned off; one renamed in Steam keeps its name; shared by the account's devices, each with its games | plugin (`collectionStore`) |
| Library: a multi-disc game as one game, unless turned off. Entries on its discs: the first becomes the game's (playtime and artwork kept), the others are removed after asking in Games; kept, the setting goes off. Off, the game's entry goes back to its first disc | CLI `--group-discs`, `games show` (`discs`); plugin (shortcuts) |
| Artwork: style and preferred language | plugin |
| Device: arch, Vulkan, controllers, screen | CLI `device show` |
| Log: what Armcade did lately | CLI `logs` |
| About: the mark, and the versions of Armcade Decky and Armcade CLI | plugin, CLI `version` |
| Remove Armcade: removes its shortcuts, then the CLI's data; says that emulator configs, saves and keys stay | plugin, CLI `self uninstall` |

### Outside the screens

| Feature | Source |
|---|---|
| Dialog when a game that failed to start stops: the translated reason and what solves it ("Prepare", or its page in Armcade); see [A game fails](#a-game-fails) | plugin, CLI `run --last`, `games show` |
| "Armcade" entry on a library game page (optional: patches Steam's tree, degrades to nothing) | plugin |
| RetroAchievements on Steam's page of an Armcade game, a strip between the header and the play bar, a quiet caption line in Steam's label and value pairs: the story (STORY label, count and a thin bar of its steps; without one, the achievements' bar), then unlocked of all and points earned (percent when the list is not known; signed out, the set's size); A or a tap opens Steam's "Your Stuff" tab on the RetroAchievements section (finds the tab by the end of its id; without it, the full list, signed out the game's page); read again each time the game stops (patches Steam's tree, degrades to nothing; the play bar's own section cannot be patched past its first render) | plugin, CLI `retroachievements show` |
| RetroAchievements first in Steam's "Your Stuff" tab of an Armcade game, where a Steam game has its achievements: the game page's card, story and badges (wraps Steam's media section, found by its strings; degrades to nothing) | plugin, CLI `retroachievements show` |

## Flows

### First run

1. Import, as below.
2. System files: for each emulator that needs them, add with the file picker; can be skipped.

### Import

The user adds games on purpose; nothing about where they came from is kept (the file picker may open at the last
path used, a convenience only).

1. "Choose games": the file picker, from internal storage, a card or a USB disk; games and folders are ticked
   alike (X, or the box at their right; A ticks a game and opens a folder), or the whole folder taken. What is
   ticked is searched in one listing, folders with their subfolders; opening another folder clears the ticks. A
   folder's rows are drawn a window at a time (one may hold 11,000 files); going up focuses the folder left. A
   folder of more than 30 rows has a search field on top, narrowing them by name or file (that folder only, nothing
   is read from disk). Games copied by hand into a `ROMs` folder since the last time are offered on the same page,
   when there are some ("3 new games in your ROMs folders"): the page looks for them as it opens.
2. Review, by platform: a row each, ticked whole with A; opening one lists its games, a window at a time, to untick
   some (a folder may hold thousands). Games already in Steam (a shortcut with their path) are counted, not listed;
   the rest come ticked. "Where to keep them": where they are, internal storage or a card. A USB
   disk is a place to bring games from, not to keep them on: games on one are copied by default, to the roomiest
   disk, and kept where they are the page says they play only while it is connected. Games in a `ROMs` folder are
   not asked about. X adds from any row.
3. A shortcut per selected game, named after its `title`, with its artwork (see [Artwork](#artwork)).
4. **Install what is needed**: the emulators the imported games lack (`emulator_missing`), with progress: each
   game's own, as the listing gives it, which may not be its platform's (a format only one emulator reads). Always,
   not only on first run: importing the first PS2 folder later would otherwise leave ARMSX2 to the first "Play",
   which downloads it behind gamescope with nothing on screen.
5. **Updates and DLC** found in the same search (Switch; PSP DLC; 3DS), for the games added or ones the library has
   that run with the emulator whose folder they are copied to (another emulator's games would never read them): by
   game, each with its release ("Update 23", the number the file carries; the version players see is not in it; a 3DS
   update's version is, "Update 2.4.0"), size and file name; the newest update and the DLC not already in the
   emulator's updates folder come ticked. One with a problem (a 3DS CIA still encrypted) shows it and cannot be
   ticked: a decrypted copy found next to it is the one offered. They are copied to that folder
   (`ROMs/<platform>_updates` when the emulator has none), which the emulator is pointed at when it was unset;
   "Skip" leaves them. One platform at a time, as each has its own folder. A pick of only updates or DLC goes
   straight here.
   Copying, adding and installing show in one modal: what is being done, a bar for the whole of it and, for a
   copy or a download, how much is left. Hidden ("Hide", or B), the import goes on and the page shows the same.

New games in a folder already imported arrive by importing it again: only they come selected.

### Games with problems

There is no review pass: the Games list asks the CLI about every shortcut's path and gathers the games something
stops (a file that is gone, a missing emulator) under the "With problems" tab. A game on an unplugged card is among
them, and says so ("Is its card or disk connected?"); removing it is the user's choice, undone by importing its
folder again.

**Remove from library** removes the shortcut; nothing remembers it, so no ignore list is kept.

### Artwork

From [PlayMatch](https://playmatch.retrorealm.dev) (RetroRealm), a keyless proxy of SteamGridDB's API plus LaunchBox's
image table: no key to type. Applied during Import, no second pass. Base `https://playmatch.retrorealm.dev/api/v2`:

| Call | For |
|---|---|
| `GET /sgdb/game/search?query=<title>` | The SteamGridDB game (at most 10 results, no `release_date`) |
| `GET /sgdb/<grids\|heroes\|logos\|icons>?game_id=<id>&filters=<url-encoded JSON, {} at least>` | Images |
| `GET /games/search?query=<name>&limit=<n>` | DAT names (No-Intro, Redump) with their platform, to match a file name |

What the proxy does not do, so the plugin does it on what comes back:

- Votes arrive as 0: keep the API's order.
- Filters (`dimensions`, `nsfw`, `humor`…) are forwarded, not applied: filter by `width`/`height`, `nsfw`, `humor`.
- 429 now and then: retry with a shared, doubling wait (0.5 s up to 15 s, 7 tries).
- camelCase where its OpenAPI says snake_case: accept both.

**Change artwork** (a game's page) opens a picker under the game, after blip's cover picker:

- The game's title is searched at once; another name can be typed. The games found fill a dropdown: the ones of
  the game's platform first, each naming it ("The Wind Waker · GameCube"), then SteamGridDB's by that name. The
  platform's come from `/games/search?platformId=` (DAT entries, told apart by title) and each one's
  `/games/<id>`, which carries its SteamGridDB id; PlayMatch's table has no Switch, whose games get the second
  list alone.
- Of the game picked, every image by kind (cover, header, background, logo: L1/R1), as a grid. A puts one in Steam
  and the page stays, for the next kind; "Apply all" takes the best of each, as Import does.

Reference client: `../endikag/blip/app/src/main/java/com/bliplauncher/data/remote/playmatch/` (`PlayMatch.kt`,
`PlayMatchTypes.kt`). To validate on the Odin: `fetchNoCors` reaching the API and the image URLs.

### PS2 language

A PS2's language lives in its BIOS (`.nvm`) and is set in the PS2's own menu, with the pad.

1. When PS2 is set up (ARMSX2 installed and a BIOS added), the plugin creates a permanent shortcut "PS2 BIOS"
   running `run --bios ps2`.
2. The PS2 page's "Console language" launches it with `SteamClient.Apps.RunGame`.

### A game fails

1. Steam reports the app stopped (`RegisterForAppLifetimeNotifications`, registered in `definePlugin`).
2. The plugin reads `run --last`. When it is that game's run (by the shortcut's path, or the one `games show`
   resolves), it `failed` within the last 30 seconds and it was not told yet, a dialog gives the translated error.
3. The dialog offers what solves it: "Prepare" for a game not prepared (unless the build cannot run it or another
   game is being prepared), the game's page in Armcade when the failure, or another problem of the game, has a fix
   there, else only to close. A launch the user stopped (`cancelled`) is not told.

Nothing of the launch is touched: when Steam, the CLI or the dialog fail, nothing is shown. An emulator that starts
and then crashes is recorded as started, so it is not explained; nor is a BIOS's or an emulator's own shortcut.

## Changes to the architecture

Agreed with the CLI side; `architecture.md` changes with the first plugin phase that needs each.

| Today (`architecture.md`) | Now | Why |
|---|---|---|
| The plugin stores the game folders the user picked | No folders kept: Import is a one-off action on a picked folder | Steam's shortcuts are the only list; nothing to keep in sync |
| Sync adds a shortcut for every game in every folder | Import adds the games the user selects | The user decides what enters the library; removing a game needs no ignore list |
| Sync removes shortcuts of gone files "only when the folder that held it was listed" | Nothing is removed by itself: the Games list marks them, the user removes them | An unplugged card never loses its games on its own |
| Sync renames shortcuts whose name differs from `title` | Name set at creation | A name the user edits in Steam survives |
| Artwork from SteamGridDB with the user's key | PlayMatch, keyless, during Import | Typing a 32-character key with a pad is a chore |
| PS2 language: a "PS2 BIOS" shortcut, plugin undecided | Created when PS2 is set up, opened from the PS2 page | — |

Game identity stays the path (`architecture.md` › Games are paths): nothing here needs a game database.

## CLI gaps

Shown in the design only once the CLI has them (principle 7).

| Gap | For | Proposal |
|---|---|---|
| `games list` prints no progress | Import on big folders | JSON-lines progress, as `architecture.md` › Sync says |
| No golden for `run --last` with a result | The failure dialog | `run-last-failed.json`, `run-last-started.json` |
| No golden for `emulators update --check` | Update notices | Its golden |
| `files add` needs each file's key | Adding BIOS, keys and firmware from one folder, as people keep them | `emulators files scan <dir>` (the most valuable gap) |
| RetroAchievements commands not built (roadmap 5) | RetroAchievements page | As in `retroachievements.md`; the page appears with them |

## Out for now

- The other library settings: a collection for every Armcade game, the platform in a game's name.
- Noticing new games in an imported folder by itself, or when a card is inserted.
- `controller` in the emulator settings (a later phase, from `config specs`).

## Design brief

For the design artifact (Claude Design):

- Steam game mode at 16:9, Steam's dark look, `@decky/ui` components.
- Every screen above, English text, controller footer legends.
- States per screen: empty (first run), with problems, loading, job in progress, error.
- Real data from the Odin: four systems ready, Eden nightly for Switch, Dolphin, ARMSX2, real game titles.
