"""Put the bundled armcade CLI in place and run it. Free of Decky imports, so it can be tested on its own."""

import asyncio
import base64
import hashlib
import json
import os
import re
import shutil
import time
from collections.abc import Awaitable, Callable

# The architectures armcade is released for, named as `platform.machine()` (uname -m) names them.
_ARCHES = ("aarch64", "x86_64")

# Variables Decky's process carries that must not reach armcade or the emulators it installs.
_DROPPED_ENV = ("LD_LIBRARY_PATH", "LD_PRELOAD")


def data_dir(home: str) -> str:
    """Armcade's data: the CLI, the emulators it installed."""
    return os.path.join(home, ".local", "share", "armcade")


_ICON_LIMIT = 2 * 1024 * 1024


def icon_roots(home: str) -> list[str]:
    """Where the CLI finds icons: armcade's data (the AppImages it extracted) and the apps of the user's and the
    system's Flatpak installations, the roots the CLI looks for Flatpaks in."""
    return [data_dir(home), os.path.join(home, ".local", "share", "flatpak", "app"), "/var/lib/flatpak/app"]


def icon_data(path: str, roots: list[str]) -> str | None:
    """An emulator's icon as a data URI for the frontend, which cannot read files; None when it is not an image
    inside one of roots (icon_roots), the only places the CLI finds icons. The type is read from the content: an
    AppImage's .DirIcon has no extension."""
    real = os.path.realpath(path)
    try:
        inside = any(os.path.commonpath([real, base]) == base for base in map(os.path.realpath, roots))
        if not inside or os.path.getsize(real) > _ICON_LIMIT:
            return None
        with open(real, "rb") as f:
            content = f.read()
    except (OSError, ValueError):
        return None
    if content.startswith(b"\x89PNG"):
        kind = "image/png"
    elif content.startswith(b"\xff\xd8"):
        kind = "image/jpeg"
    elif b"<svg" in content[:4096]:
        kind = "image/svg+xml"
    else:
        return None
    return f"data:{kind};base64,{base64.b64encode(content).decode()}"


def stable_path(home: str) -> str:
    """Where every shortcut finds the CLI; never inside the plugin folder, which Decky replaces on update."""
    return os.path.join(home, ".local", "share", "armcade", "bin", "armcade")


def bundled_path(plugin_dir: str, machine: str) -> str | None:
    """The CLI the plugin ships for this machine, or None when it ships none."""
    return os.path.join(plugin_dir, "bin", f"armcade-linux-{machine}") if machine in _ARCHES else None


_RELEASE = re.compile(r"v(\d+)\.(\d+)\.(\d+)")


def _release_numbers(version: str | None) -> tuple[int, int, int] | None:
    """vX.Y.Z's numbers, ignoring what git describe appends ("-3-gabc1234", "-dirty"), as `self update` reads them."""
    m = _RELEASE.match(version or "")
    return (int(m[1]), int(m[2]), int(m[3])) if m else None


def is_release(version: str | None) -> bool:
    """Whether version names a release (vX.Y.Z), not a development build."""
    return bool(version and _RELEASE.fullmatch(version))


def should_replace(bundled: str | None, installed: str | None) -> bool:
    """Whether the bundled armcade goes in place of the installed one, by their versions: when none is installed
    or it cannot be read, or the bundled one is newer. A newer one `self update` installed stays. A development
    build bundled (`pnpm push`) always goes in; install() still skips it when the contents are the same."""
    current = _release_numbers(installed)
    if current is None:
        return True
    if bundled is None:
        return False
    if not is_release(bundled):
        return True
    ours = _release_numbers(bundled)
    return ours is not None and ours > current


async def version_of(binary: str, env: dict[str, str]) -> str | None:
    """The version an armcade binary reports, or None when it is missing or does not answer."""
    result = await run(binary, ["version"], env)
    version = result.get("data", {}).get("version") if result.get("ok") else None
    return version if isinstance(version, str) else None


def _sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def install(src: str, dst: str) -> bool:
    """Copy src to dst when their contents differ, atomically, so a running game keeps the old file.

    Returns whether dst changed."""
    if os.path.exists(dst) and _sha256(src) == _sha256(dst):
        return False
    directory = os.path.dirname(dst)
    os.makedirs(directory, exist_ok=True)
    tmp = f"{dst}.tmp-{os.getpid()}"
    try:
        with open(src, "rb") as r, open(tmp, "wb") as w:
            while chunk := r.read(1 << 20):
                w.write(chunk)
            w.flush()
            os.fsync(w.fileno())
        os.chmod(tmp, 0o755)
        os.replace(tmp, dst)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
    fd = os.open(directory, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
    return True


def environment(environ: dict[str, str], home: str, uid: int) -> dict[str, str]:
    """The environment armcade runs with: the user's, without what Decky injects."""
    env = {k: v for k, v in environ.items() if k not in _DROPPED_ENV}
    env["HOME"] = home
    env["XDG_RUNTIME_DIR"] = f"/run/user/{uid}"
    return env


def error(code: str, params: dict, message: str) -> dict:
    """An error envelope shaped like the CLI's, for failures the plugin finds itself."""
    return {"ok": False, "error": {"code": code, "params": params, "message": message}}


def parse(line: bytes) -> dict | None:
    """One stdout line as JSON, or None for anything else (a stray print)."""
    try:
        msg = json.loads(line)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None
    return msg if isinstance(msg, dict) else None


def no_envelope(stderr: bytes, returncode: int) -> dict:
    """What a run that ended without an envelope returns: the tail of its stderr, to tell why."""
    tail = stderr.decode(errors="replace").strip()[-500:]
    return error("cli_failed", {"exit": returncode, "stderr": tail}, f"armcade exited {returncode} without a result")


ProgressHandler = Callable[[dict], Awaitable[None]]
ItemHandler = Callable[[dict], Awaitable[None]]


class Batches:
    """Passes items on a batch at a time: every `size` items, or once `seconds` have gone by since the last batch,
    whichever comes first. `flush` sends what is left."""

    def __init__(self, send: Callable[[list[dict]], Awaitable[None]], size: int = 100, seconds: float = 0.2,
                 clock: Callable[[], float] = time.monotonic):
        self.send, self.size, self.seconds, self.clock = send, size, seconds, clock
        self.batch: list[dict] = []
        self.sent = clock()

    async def add(self, item: dict) -> None:
        self.batch.append(item)
        if len(self.batch) >= self.size or self.clock() - self.sent >= self.seconds:
            await self.flush()

    async def flush(self) -> None:
        if self.batch:
            await self.send(self.batch)
        self.batch, self.sent = [], self.clock()


async def run(
    binary: str,
    args: list[str],
    env: dict[str, str],
    on_progress: ProgressHandler | None = None,
    stdin: bytes | None = None,
    started: Callable[[asyncio.subprocess.Process], None] | None = None,
    on_item: ItemHandler | None = None,
) -> dict:
    """Run `armcade <args> --json` and return its envelope; never raises.

    stdout is JSON lines, the envelope (`ok`) last. Before it come progress lines (`type`), passed to on_progress,
    and items (a listing's files, one per line), passed to on_item and returned too, as the envelope's
    `data.items`. stdin carries secrets, which never go in arguments; started gets the process, to cancel it."""
    if not os.access(binary, os.X_OK):
        return error("cli_missing", {"path": binary}, f"armcade not found at {binary}")
    try:
        proc = await asyncio.create_subprocess_exec(
            binary, *args, "--json",
            stdin=asyncio.subprocess.DEVNULL if stdin is None else asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
            env=env, limit=MAX_LINE,
        )
        assert proc.stdout and proc.stderr
        if started:
            started(proc)
        if stdin is not None:
            assert proc.stdin
            proc.stdin.write(stdin)
            await proc.stdin.drain()
            proc.stdin.close()
        stderr = asyncio.ensure_future(proc.stderr.read())
        result: dict | None = None
        items: list[dict] = []
        async for line in proc.stdout:
            msg = parse(line)
            if msg is None:
                continue
            if "ok" in msg:
                result = msg
            elif "type" in msg:
                if msg["type"] == "progress" and on_progress:
                    await on_progress(msg)
            else:
                items.append(msg)
                if on_item:
                    await on_item(msg)
        await proc.wait()
        if result is None:
            return no_envelope(await stderr, -1 if proc.returncode is None else proc.returncode)
        await stderr
        if result.get("ok") and items:
            result["data"] = {**result.get("data", {}), "items": items}
        return result
    except (OSError, ValueError) as e:
        return error("cli_failed", {"exit": -1, "stderr": str(e)}, f"armcade could not run: {e}")


# The longest line of output read: one envelope can hold a game's every achievement (Mario Kart Wii's 202 take some
# 200 KB), past asyncio's 64 KB default.
MAX_LINE = 64 << 20


def cancel(proc: asyncio.subprocess.Process) -> bool:
    """Asks a running armcade job to stop: it removes what it left half done and answers `cancelled`. False when
    it is already over."""
    if proc.returncode is not None:
        return False
    try:
        proc.terminate()
    except ProcessLookupError:
        return False
    return True


def remove_args(path: str, extras: bool, keep_generated: bool) -> list[str]:
    """The arguments of `games remove`: the flags an older CLI does not know are sent only when asked for."""
    args = ["games", "remove", path]
    if extras:
        args.append("--extras")
    if keep_generated:
        args.append("--keep-generated")
    return args


class Jobs:
    """armcade's running jobs, by the ID the frontend gave. The ones that write game files (copy, move, remove) run
    in turn: armcade assumes one of them at a time."""

    def __init__(self):
        self.procs: dict[str, asyncio.subprocess.Process] = {}
        self.events: dict[str, dict] = {}
        self.waiting: set[str] = set()
        self.dropped: set[str] = set()
        self.starting: set[str] = set()
        self.stopped: set[str] = set()
        self.turn = asyncio.Lock()

    def event(self, job: str, msg: dict) -> dict:
        """A job's progress line as it goes to the frontend: numbered (`seq`, from 1), as events are not sure to
        arrive, nor in order, and kept as the job's last until it ends."""
        seq = self.events.get(job, {}).get("seq", 0) + 1
        self.events[job] = {**msg, "seq": seq}
        return self.events[job]

    def last(self, job: str) -> dict | None:
        """The last event of a running job, for a page that opens while it runs."""
        return self.events.get(job)

    def starting_job(self, job: str | None) -> None:
        """A job whose process is about to be started: from here on it can be cancelled."""
        if job is not None:
            self.starting.add(job)

    def started(self, job: str | None) -> Callable[[asyncio.subprocess.Process], None] | None:
        """What `run` calls with the job's process, so it can be cancelled: at once, when it already was."""
        if job is None:
            return None

        def keep(proc: asyncio.subprocess.Process) -> None:
            self.procs[job] = proc
            self.starting.discard(job)
            if job in self.dropped and cancel(proc):
                self.stopped.add(job)

        return keep

    def finished(self, job: str | None) -> None:
        if job is not None:
            self.procs.pop(job, None)
            self.events.pop(job, None)
            self.starting.discard(job)
            self.stopped.discard(job)
            if job not in self.waiting:
                self.dropped.discard(job)

    def cancelled(self, job: str | None) -> bool:
        """Whether the job was asked to stop: before its process was there (it need not start), or after (a
        process stopped before it could answer answers nothing, which is then no failure)."""
        return job is not None and (job in self.dropped or job in self.stopped)

    def outcome(self, job: str | None, result: dict) -> dict:
        """The result of a job's armcade as the user sees it: one stopped before it could answer (armcade answers
        `cancelled` only once it listens for the signal) was cancelled, not a failure. Any answer it gave stays."""
        if self.cancelled(job) and not result.get("ok") and result.get("error", {}).get("code") == "cli_failed":
            return error("cancelled", {}, "cancelled as it started")
        return result

    def cancel(self, job: str) -> bool:
        """Stops a job: a running one is asked to (it answers `cancelled`), one whose process is not there yet is as
        soon as it is, and a waiting one never starts. False when it is none of them."""
        proc = self.procs.get(job)
        if proc is not None:
            if not cancel(proc):
                return False
            self.stopped.add(job)
            return True
        if job in self.waiting or job in self.starting:
            self.dropped.add(job)
            return True
        return False

    def cancel_all(self) -> None:
        """Stops everything, for when the plugin unloads: a job left alone would finish with nobody to act on it."""
        self.dropped |= self.waiting | self.starting
        for proc in list(self.procs.values()):
            cancel(proc)

    async def in_turn(self, job: str | None, work: Callable[[], Awaitable[dict]]) -> dict:
        """Runs work once the file jobs before it are over, unless it was cancelled while it waited."""
        if job is not None:
            self.waiting.add(job)
        try:
            async with self.turn:
                if job is not None and job in self.dropped:
                    return error("cancelled", {}, "cancelled before it started")
                return await work()
        finally:
            if job is not None:
                self.waiting.discard(job)
                self.dropped.discard(job)


class Preparation:
    """The game being prepared (`games prepare`), one at a time, or the last one until the frontend is told how it
    ended. It takes minutes, and the frontend may be loaded again meanwhile (Steam restarts), losing the call that
    waited for it: the new one asks for `state`, and `wait`s for one still running."""

    def __init__(self):
        self.current: dict | None = None

    async def run(self, job: str, path: str, build: str, work: Callable[[], Awaitable[dict]]) -> dict:
        """Runs work, the preparation of path with build's files, unless one is running: then it answers
        `prepare_busy`, as armcade does."""
        if self.current is not None and self.current["result"] is None:
            return error("prepare_busy", {}, "another game is being prepared")
        current = self.current = {
            "job": job, "path": path, "build": build, "result": None, "ended": asyncio.Event(),
        }
        result = error("internal", {}, "the preparation ended without a result")
        try:
            result = await work()
        finally:
            current["result"] = result
            current["ended"].set()
        return result

    def state(self, last: Callable[[str], dict | None]) -> dict | None:
        """The preparation's job, path and build with its last event (from `last`) while it runs, or its result, until
        the frontend says it showed it (`told`): asking forgets nothing, as two pages may ask at once, and one that
        asked may be gone before it shows anything. None when there is nothing to tell."""
        current = self.current
        if current is None:
            return None
        return {"job": current["job"], "path": current["path"], "build": current["build"],
                "event": last(current["job"]), "result": current["result"]}

    def told(self, job: str) -> None:
        """The frontend showed how the preparation job ended: it is not told again."""
        current = self.current
        if current is not None and current["job"] == job and current["result"] is not None:
            self.current = None

    async def wait(self, job: str) -> dict | None:
        """The result of the preparation job once it ends; None when it is not the one running."""
        current = self.current
        if current is None or current["job"] != job:
            return None
        await current["ended"].wait()
        return current["result"]


async def list_paths(
    cli, paths: list[str], flags: list[str], at_once: int = 500, command: tuple[str, ...] = ("games", "list")
) -> dict:
    """`<command> <paths…> <flags>` (`games list`, or `retroachievements list`) over any number of paths: a few
    hundred per process, well under the kernel's limit on arguments. `cli` runs armcade with the arguments given.
    One envelope with every item, in order."""
    items: list[dict] = []
    for i in range(0, len(paths), at_once):
        result = await cli(*command, *paths[i : i + at_once], *flags)
        if not result.get("ok"):
            return result
        items += result["data"].get("items", [])
    return {"ok": True, "data": {"count": len(items), "items": items}}


def mount_root(path: str) -> str | None:
    """The removable disk a path is on (`/run/media/<user>/<disk>`), or None. Game paths come from the CLI with
    links resolved, so `/run/media/<disk>` links never reach here."""
    parts = os.path.normpath(path).split(os.sep)
    if parts[:3] != ["", "run", "media"] or len(parts) < 5:
        return None
    return os.sep.join(parts[:5])


def absent_mounts(paths: list[str], is_mount=os.path.ismount) -> dict[str, str]:
    """For each path on a removable disk that is not mounted, that disk's mount point: its games are not gone, only
    unplugged."""
    absent = {}
    for path in paths:
        root = mount_root(path)
        if root is None:
            continue
        if not is_mount(root):
            absent[path] = root
    return absent


def mount_points(mountinfo: str) -> list[str]:
    """The mount points in the text of /proc/self/mountinfo, which writes a space in a path as `\\040`."""
    points = []
    for line in mountinfo.splitlines():
        fields = line.split()
        if len(fields) > 4:
            points.append(re.sub(r"\\([0-7]{3})", lambda m: chr(int(m.group(1), 8)), fields[4]))
    return points


def _usage(path: str) -> tuple[int, int]:
    """Total and free bytes of the volume holding path."""
    total, _, free = shutil.disk_usage(path)
    return total, free


def roots(
    home: str,
    media: str,
    mounted: list[str],
    usage: Callable[[str], tuple[int, int]] = _usage,
    writable: Callable[[str], bool] = lambda path: os.access(path, os.W_OK),
) -> list[dict]:
    """Where games can be installed: the home folder, then the disks mounted in media (`/run/media/<user>`) that
    the user can write to, by name. A disk that cannot be written or measured is a place to import from only."""
    found = []
    disks = sorted(p for p in mounted if os.path.dirname(p) == media)
    for path, name in [(home, "")] + [(p, os.path.basename(p)) for p in disks]:
        try:
            if name and not writable(path):
                continue
            total, free = usage(path)
        except OSError:
            continue
        found.append({"path": path, "name": name, "removable": bool(name), "total": total, "free": free})
    return found
