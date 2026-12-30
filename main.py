import asyncio
import json
import os
import platform
import pwd
import shutil

import decky

import armcade_cli
import plugin_settings
import receive
import receive_page
import storage


def _flag(name: str, value: str | None) -> list[str]:
    return [name, value] if value else []


class Plugin:
    """Runs the armcade CLI for the frontend. Every method returns the CLI's envelope and never raises: Decky drops
    Python exception messages."""

    async def _main(self):
        self.ready = asyncio.Event()
        self.jobs = armcade_cli.Jobs()
        self.preparation = armcade_cli.Preparation()
        self.receiver: receive.Receiver | None = None
        self.binary = armcade_cli.stable_path(decky.DECKY_USER_HOME)
        self.env = armcade_cli.environment(dict(os.environ), decky.DECKY_USER_HOME, os.getuid())
        self.settings_file = os.path.join(decky.DECKY_PLUGIN_SETTINGS_DIR, "settings.json")
        bundled: str | None = None
        try:
            bundled = await self._install_cli()
        finally:
            self.ready.set()
        # Releases of armcade reach the device between the plugin's own; a development build is left alone.
        if armcade_cli.is_release(bundled):
            self.self_update = asyncio.create_task(self._self_update())

    async def _install_cli(self) -> str | None:
        """Puts the bundled armcade in place unless the installed one is as new; returns the bundled one's version."""
        src = armcade_cli.bundled_path(decky.DECKY_PLUGIN_DIR, platform.machine())
        if src is None or not os.path.exists(src):
            decky.logger.warning(f"no bundled armcade for {platform.machine()}; keeping {self.binary}")
            return None
        bundled = await armcade_cli.version_of(src, self.env)
        installed = await armcade_cli.version_of(self.binary, self.env)
        if not armcade_cli.should_replace(bundled, installed):
            decky.logger.info(f"keeping armcade {installed}; the plugin bundles {bundled}")
            return bundled
        try:
            if armcade_cli.install(src, self.binary):
                decky.logger.info(f"installed armcade {bundled} to {self.binary}, replacing {installed}")
        except OSError as e:
            decky.logger.error(f"installing {src} to {self.binary}: {e}")
        return bundled

    async def _self_update(self):
        """Installs armcade's newest release, once per load; offline, it waits for the next one."""
        result = await armcade_cli.run(self.binary, ["self", "update"], self.env)
        if not result.get("ok"):
            decky.logger.warning(f"armcade self update: {result.get('error', {}).get('message')}")
        elif result["data"].get("updated"):
            decky.logger.info(f"armcade updated from {result['data']['current']} to {result['data']['latest']}")

    async def _cli(self, *args: str, job: str | None = None, stdin: bytes | None = None) -> dict:
        """Runs armcade; with a job ID, relays its progress lines to the frontend as `progress` events, numbered,
        and a listing's items as `items` events, a batch at a time."""
        self.jobs.starting_job(job)
        await self.ready.wait()

        async def relay(msg: dict):
            await decky.emit("progress", job, self.jobs.event(job, msg))

        async def send(batch: list[dict]):
            await decky.emit("items", job, batch)

        items = armcade_cli.Batches(send)
        try:
            if self.jobs.cancelled(job):
                return armcade_cli.error("cancelled", {}, "cancelled before it started")
            result = await armcade_cli.run(
                self.binary, list(args), self.env, relay if job else None, stdin, self.jobs.started(job),
                items.add if job else None,
            )
            await items.flush()
            result = self.jobs.outcome(job, result)
        finally:
            self.jobs.finished(job)
        if not result.get("ok"):
            decky.logger.info(f"armcade {' '.join(args)}: {result.get('error')}")
        return result

    async def version(self) -> dict:
        return await self._cli("version")

    async def doctor(self) -> dict:
        return await self._cli("doctor")

    async def emulators_list(self) -> dict:
        return await self._cli("emulators", "list")

    async def cli_path(self) -> str:
        """The CLI every shortcut runs."""
        return self.binary

    def _listing(self, job: str):
        return lambda *args: self._cli(*args, job=job)

    def _group_discs(self) -> list[str]:
        """The flag that lists a multi-disc game as one, unless the user turned that off in the settings."""
        on = plugin_settings.load(self.settings_file).get("group_discs", True)
        return ["--group-discs"] if on else []

    async def games_library(self, job: str, dirs: list[str]) -> dict:
        """Every file in dirs, alone (not their subfolders), recognised whatever its kind: what the library joins
        its shortcuts to."""
        flags = ["--long", "--recursive=false", *self._group_discs()]
        return await armcade_cli.list_paths(self._listing(job), dirs, flags)

    async def games_recognise(self, job: str, paths: list[str], extras: bool = False) -> dict:
        """The games among paths, files or folders (subfolders too), recognised: `data.items`, relayed as they come.
        What a pick of games (with their updates and DLC: extras), or a search for new games, opens."""
        kinds = "game,update,dlc" if extras else "game"
        flags = ["--long", "--kind", kinds, *self._group_discs()]
        return await armcade_cli.list_paths(self._listing(job), paths, flags)

    async def games_extras(self, job: str, directory: str) -> dict:
        """The updates and DLC in directory, each with its game's identity, whatever games are with them."""
        return await self._cli("games", "list", directory, "--long", "--kind", "update,dlc", job=job)

    async def games_copy(self, job: str, path: str, directory: str) -> dict:
        """Copies a game, whole, into directory: the copy's path and files."""
        return await self.jobs.in_turn(job, lambda: self._cli("games", "copy", path, directory, job=job))

    async def games_candidates(self, job: str, directory: str) -> dict:
        """The files in directory that may be games, by name alone: nothing is opened."""
        return await self._cli("games", "list", directory, job=job)

    async def games_here(self, job: str, directory: str) -> dict:
        """The same for directory alone, without its subfolders: what the picker shows of a folder."""
        return await self._cli("games", "list", directory, "--recursive=false", job=job)

    async def games_move(self, job: str, path: str, directory: str) -> dict:
        """Moves a game, whole, into directory, with the emulator chosen for it: its new path and files."""
        return await self.jobs.in_turn(job, lambda: self._cli("games", "move", path, directory, job=job))

    async def games_remove(self, path: str, extras: bool = False, keep_generated: bool = False) -> dict:
        """Deletes a game's files, with what emulators made from it unless kept and its updates and DLC when asked,
        and forgets its choice; the frontend removes its shortcut."""
        args = armcade_cli.remove_args(path, extras, keep_generated)
        return await self.jobs.in_turn(None, lambda: self._cli(*args))

    async def games_prepare(self, job: str, path: str, build: str) -> dict:
        """Prepares a game for its emulator (it rewrites its code, for minutes), one at a time: a job whose steps
        are `tools`, `code`, `extract` and `shaders`. Cancelled like any job. build: the emulator's, which the CLI
        picks itself; kept for a frontend that loads meanwhile."""
        return await self.preparation.run(job, path, build, lambda: self._cli("games", "prepare", path, job=job))

    async def games_prepare_state(self) -> dict | None:
        """The preparation running, with its last event, or how the last one ended (until `games_prepare_told`):
        what a page asks for as it opens. None without any."""
        return self.preparation.state(self.jobs.last)

    async def games_prepare_told(self, job: str) -> None:
        """The frontend showed how the preparation ended: `games_prepare_state` does not tell it again."""
        self.preparation.told(job)

    async def games_prepare_wait(self, job: str) -> dict | None:
        """The result of the preparation running, for a frontend that did not start it."""
        return await self.preparation.wait(job)

    async def job_cancel(self, job: str) -> bool:
        """Stops a job, running or waiting its turn: it answers `cancelled`. False when it is neither."""
        return self.jobs.cancel(job)

    async def emulators_install(self, job: str, emulator: str, cores: list[str] | None = None) -> dict:
        """cores: a frontend's cores to install too (RetroArch's)."""
        flags = [f"--core={c}" for c in cores or []]
        return await self._cli("emulators", "install", emulator, *flags, job=job)

    async def systems_list(self) -> dict:
        return await self._cli("systems", "list")

    async def systems_use(self, system: str, emulator: str | None, core: str | None = None) -> dict:
        """emulator None: back to the catalog's default; core: a frontend's, None for its first recommended."""
        args = [emulator, *_flag("--core", core)] if emulator else ["--default"]
        return await self._cli("systems", "use", system, *args)

    async def emulators_update(self, job: str, emulator: str) -> dict:
        return await self._cli("emulators", "update", emulator, job=job)

    async def emulators_remove(self, emulator: str) -> dict:
        return await self._cli("emulators", "remove", emulator)

    async def emulators_files_list(self, emulator: str, core: str | None = None, system: str | None = None) -> dict:
        """core: a frontend's core, for the files it reads; system: for that one only. The CLI takes it with a core
        alone: any other emulator's files are the same for all its systems."""
        of_core = [*_flag("--core", core), *_flag("--system", system)] if core else []
        return await self._cli("emulators", "files", "list", emulator, *of_core)

    async def emulators_files_add(self, job: str, emulator: str, key: str, path: str) -> dict:
        """A job: installing a firmware can take minutes (RPCS3 runs to install its own, downloaded first when
        missing)."""
        return await self._cli("emulators", "files", "add", emulator, f"{key}={path}", job=job)

    async def config_specs(
        self, emulator: str, system: str | None, game: str | None, core: str | None = None
    ) -> dict:
        """The settings of a level: a game's (its path), a frontend's core's, one of the emulator's systems' or, with
        none, the emulator's."""
        where = [*_flag("--system", system), *_flag("--core", core), *_flag("--game", game)]
        return await self._cli("config", "specs", "--emulator", emulator, *where)

    async def config_options(self, emulator: str, key: str, game: str | None = None, core: str | None = None) -> dict:
        """The values of a setting of kind `preset`, read from the emulator's files; game or core: the place, which
        says the recommended ones."""
        where = [*_flag("--game", game), *_flag("--core", core)]
        return await self._cli("config", "options", key, "--emulator", emulator, *where)

    async def config_set(
        self, emulator: str, key: str, value: str, system: str | None, game: str | None, core: str | None = None
    ) -> dict:
        """system, game and core: the level, as in config_specs."""
        where = [*_flag("--system", system), *_flag("--core", core), *_flag("--game", game)]
        return await self._cli("config", "set", key, value, "--emulator", emulator, *where)

    async def config_unset(
        self, emulator: str, key: str, system: str | None, game: str | None, core: str | None = None
    ) -> dict:
        where = [*_flag("--system", system), *_flag("--core", core), *_flag("--game", game)]
        return await self._cli("config", "unset", key, "--emulator", emulator, *where)

    async def games_use(self, path: str, emulator: str | None, core: str | None = None) -> dict:
        """emulator None: back to the system's; core: a frontend's, None for the system's."""
        args = [emulator, *_flag("--core", core)] if emulator else ["--default"]
        return await self._cli("games", "use", path, *args)

    async def games_show(self, path: str) -> dict:
        return await self._cli("games", "show", path)

    async def run_last(self) -> dict:
        """How the last run went: asked when a game stops, to explain one that failed to start."""
        return await self._cli("run", "--last")

    async def emulator_icon(self, path: str) -> str | None:
        """The icon file `emulators list` names, as a data URI."""
        return armcade_cli.icon_data(path, armcade_cli.icon_roots(decky.DECKY_USER_HOME))

    async def absent_mounts(self, paths: list[str]) -> dict[str, str]:
        """Game paths on removable disks that are not connected, with each disk's mount point."""
        return armcade_cli.absent_mounts(paths)

    async def roots(self) -> list[dict]:
        """Where games can be installed: the home folder and the user's writable disks, with their free space."""
        # The real home (/home is a link on some systems): the CLI gives game paths with links resolved, and a
        # game is told to be in a root by its path.
        home = os.path.realpath(decky.DECKY_USER_HOME)
        try:
            media = os.path.join("/run/media", pwd.getpwuid(os.getuid()).pw_name)
            with open("/proc/self/mountinfo") as f:
                mounted = armcade_cli.mount_points(f.read())
        except (OSError, KeyError) as e:
            decky.logger.warning(f"reading the mounted disks: {e}")
            media, mounted = "", []
        return armcade_cli.roots(home, media, mounted)

    async def volumes(self) -> list[dict]:
        """The removable volumes, mounted or not: a card, a USB disk. Empty when they cannot be read."""
        code, out = await storage.run(storage.LSBLK, self.env)
        try:
            return storage.volumes(json.loads(out)) if code == 0 else []
        except (json.JSONDecodeError, KeyError, TypeError) as e:
            decky.logger.warning(f"reading the volumes: {e}")
            return []

    async def _volume(self, device: str) -> dict | None:
        """Only a device `volumes` lists is ever mounted or ejected."""
        return next((v for v in await self.volumes() if v["device"] == device), None)

    async def volume_mount(self, device: str) -> dict:
        """Mounts a volume, a USB disk read-only: the volume as it is now, with its path."""
        volume = await self._volume(device)
        if volume is None:
            return armcade_cli.error("not_found", {"kind": "volume", "id": device}, f"no such volume: {device}")
        if not volume["path"]:
            code, out = await storage.run(storage.mount_command(volume), self.env)
            if code != 0:
                decky.logger.info(f"mounting {device}: {out.strip()}")
                return storage.failure(device, out)
        return {"ok": True, "data": await self._volume(device) or volume}

    async def volume_unmount(self, device: str) -> dict:
        """Unmounts a volume: it can be unplugged, or mounted again."""
        volume = await self._volume(device)
        if volume is not None and volume["path"]:  # else gone, or not mounted, already
            code, out = await storage.run(storage.unmount_command(volume), self.env)
            if code != 0:
                decky.logger.info(f"unmounting {device}: {out.strip()}")
                return storage.failure(device, out)
        return {"ok": True, "data": {}}

    async def browse(self, path: str, files: bool) -> dict:
        """A folder's content for the picker: folders, and files when asked."""
        return storage.browse(path, files)

    async def plugin_version(self) -> str:
        return decky.DECKY_PLUGIN_VERSION

    async def settings_load(self) -> dict:
        """The plugin's own settings, as the frontend saved them: it knows their keys and defaults."""
        return plugin_settings.load(self.settings_file)

    async def settings_save(self, settings: dict) -> bool:
        """False when they could not be saved."""
        if not isinstance(settings, dict):
            return False
        try:
            plugin_settings.save(self.settings_file, settings)
        except (OSError, TypeError, ValueError) as e:
            decky.logger.error(f"saving the settings to {self.settings_file}: {e}")
            return False
        return True

    async def device_show(self) -> dict:
        return await self._cli("device", "show")

    async def logs(self) -> dict:
        return await self._cli("logs")

    async def emulators_update_check(self) -> dict:
        return await self._cli("emulators", "update", "--check")

    async def ra_status(self) -> dict:
        return await self._cli("retroachievements", "status")

    async def ra_library(self, job: str, dirs: list[str]) -> dict:
        """What RetroAchievements knows of every file in dirs, alone (not their subfolders): its game and, signed
        in, the progress."""
        return await armcade_cli.list_paths(
            self._listing(job),
            dirs,
            ["--recursive=false", *self._group_discs()],
            command=("retroachievements", "list"),
        )

    async def ra_show(self, path: str) -> dict:
        """One game's achievements, story and progress."""
        return await self._cli("retroachievements", "show", path)

    async def ra_login(self, user: str, password: str) -> dict:
        """The password goes through stdin only: never in arguments or the log."""
        return await self._cli("retroachievements", "login", "--username", user, stdin=f"{password}\n".encode())

    async def ra_logout(self) -> dict:
        return await self._cli("retroachievements", "logout")

    async def self_uninstall(self) -> dict:
        """Deletes armcade's data; the frontend removes its shortcuts first."""
        return await self._cli("self", "uninstall", "--yes")

    async def receive_start(self, root: str) -> dict:
        """Starts receiving games into root (a path of `roots`): the URL a phone or a PC opens. One server at a time;
        it stops with receive_stop or when the plugin unloads."""
        await self.receive_stop()
        if root not in [r["path"] for r in await self.roots()]:
            return armcade_cli.error("not_found", {"kind": "root", "id": root}, f"not a place to install games: {root}")
        host = receive.lan_address()
        if host is None:
            return armcade_cli.error("no_network", {}, "no network address: is Wi-Fi on?")

        async def move(path: str, dest: str) -> dict:
            return await self.jobs.in_turn(None, lambda: self._cli("games", "move", path, dest))

        async def on_done(session_dir: str) -> dict:
            flags = tuple(self._group_discs())
            result = await receive.receive_games(session_dir, root, self._cli, move, flags)
            for game in result["added"]:
                await decky.emit("receive_added", game)  # the frontend adds its shortcut
            return result

        def on_pair(code: str):
            # A browser waits to be let in. Its code is not sent: the user reads it on that browser and types it
            # here, which is what proves the browser is theirs.
            asyncio.ensure_future(decky.emit("receive_waiting"))

        def on_token(token: str):
            asyncio.ensure_future(decky.emit("receive_token", token))  # the QR code's token was used: a new one

        self.receiver = receive.Receiver(
            os.path.join(root, "ROMs", ".incoming"),
            lambda: shutil.disk_usage(root).free,
            receive_page.PAGE,
            on_done,
            on_pair,
            on_token,
        )
        try:
            port = await self.receiver.start("0.0.0.0", receive.PORT)
        except OSError:  # taken: any free port, the screen shows it
            port = await self.receiver.start("0.0.0.0", 0)
        # Only its own address is answered: a web page cannot reach the server through a DNS name rebound to it.
        self.receiver.hosts = {f"{host}:{port}"}
        return {"ok": True, "data": {"url": f"http://{host}:{port}/", "token": self.receiver.qr_token}}

    async def receive_approve(self, code: str) -> dict:
        """Lets in the browser that shows code, typed on the device."""
        if self.receiver and self.receiver.approve(code):
            return {"ok": True, "data": {}}
        return armcade_cli.error("pairing_not_found", {"code": code}, f"no browser waits with code {code}")

    async def receive_stop(self) -> None:
        if self.receiver:
            await self.receiver.stop()
            self.receiver = None

    async def _unload(self):
        if task := getattr(self, "self_update", None):
            task.cancel()
        # A copy or a move left running would end with no frontend to add or repoint its shortcut.
        self.jobs.cancel_all()
        await self.receive_stop()
