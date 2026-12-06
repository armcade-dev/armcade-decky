"""Put the bundled armcade CLI in place and run it. Free of Decky imports, so it can be tested on its own."""

import asyncio
import base64
import hashlib
import json
import os
import re
import shutil
from collections.abc import Awaitable, Callable

# The architectures armcade is released for, named as `platform.machine()` (uname -m) names them.
_ARCHES = ("aarch64", "x86_64")

# Variables Decky's process carries that must not reach armcade or the emulators it installs.
_DROPPED_ENV = ("LD_LIBRARY_PATH", "LD_PRELOAD")


def data_dir(home: str) -> str:
    """Armcade's data: the CLI, the emulators it installed."""
    return os.path.join(home, ".local", "share", "armcade")


_ICON_LIMIT = 2 * 1024 * 1024


def icon_data(path: str, root: str) -> str | None:
    """An emulator's icon as a data URI for the frontend, which cannot read files; None when it is not an image
    inside root (armcade's data), the only place the CLI finds icons. The type is read from the content: an
    AppImage's .DirIcon has no extension."""
    real, base = os.path.realpath(path), os.path.realpath(root)
    try:
        if os.path.commonpath([real, base]) != base or os.path.getsize(real) > _ICON_LIMIT:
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


def envelope(stdout: bytes, stderr: bytes, returncode: int) -> dict:
    """The CLI's envelope: the last stdout line (jobs print progress lines first)."""
    lines = [line for line in stdout.decode(errors="replace").splitlines() if line.strip()]
    if lines:
        try:
            result = json.loads(lines[-1])
        except json.JSONDecodeError:
            result = None
        if isinstance(result, dict) and "ok" in result:
            return result
    tail = stderr.decode(errors="replace").strip()[-500:]
    return error("cli_failed", {"exit": returncode, "stderr": tail}, f"armcade exited {returncode} without a result")


def progress(line: bytes) -> dict | None:
    """A job's progress line (`{"type": "progress", …}`), or None for anything else."""
    try:
        msg = json.loads(line)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None
    return msg if isinstance(msg, dict) and msg.get("type") == "progress" else None


# A games list over a big folder is one long line: well over asyncio's 64 KiB default.
_LINE_LIMIT = 64 * 1024 * 1024

ProgressHandler = Callable[[dict], Awaitable[None]]


async def run(
    binary: str,
    args: list[str],
    env: dict[str, str],
    on_progress: ProgressHandler | None = None,
    stdin: bytes | None = None,
    started: Callable[[asyncio.subprocess.Process], None] | None = None,
) -> dict:
    """Run `armcade <args> --json` and return its envelope; never raises. Jobs' progress lines go to on_progress
    as they come; stdin carries secrets, which never go in arguments; started gets the process, to cancel it."""
    if not os.access(binary, os.X_OK):
        return error("cli_missing", {"path": binary}, f"armcade not found at {binary}")
    try:
        proc = await asyncio.create_subprocess_exec(
            binary, *args, "--json",
            stdin=asyncio.subprocess.DEVNULL if stdin is None else asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
            env=env, limit=_LINE_LIMIT,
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
        stdout = b""
        async for line in proc.stdout:
            stdout += line
            msg = progress(line) if on_progress else None
            if msg and on_progress:
                await on_progress(msg)
        await proc.wait()
        return envelope(stdout, await stderr, -1 if proc.returncode is None else proc.returncode)
    except (OSError, ValueError) as e:
        return error("cli_failed", {"exit": -1, "stderr": str(e)}, f"armcade could not run: {e}")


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


class Jobs:
    """armcade's running jobs, by the ID the frontend gave. The ones that write game files (copy, move, remove) run
    in turn: armcade assumes one of them at a time."""

    def __init__(self):
        self.procs: dict[str, asyncio.subprocess.Process] = {}
        self.waiting: set[str] = set()
        self.dropped: set[str] = set()
        self.turn = asyncio.Lock()

    def started(self, job: str | None) -> Callable[[asyncio.subprocess.Process], None] | None:
        """What `run` calls with the job's process, so it can be cancelled."""
        if job is None:
            return None
        return lambda proc: self.procs.__setitem__(job, proc)

    def finished(self, job: str | None) -> None:
        if job is not None:
            self.procs.pop(job, None)

    def cancel(self, job: str) -> bool:
        """Stops a job: a running one is asked to (it answers `cancelled`), a waiting one never starts. False when
        it is neither."""
        proc = self.procs.get(job)
        if proc is not None:
            return cancel(proc)
        if job in self.waiting:
            self.dropped.add(job)
            return True
        return False

    def cancel_all(self) -> None:
        """Stops everything, for when the plugin unloads: a job left alone would finish with nobody to act on it."""
        self.dropped |= self.waiting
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


# Errors about the CLI itself, not about the game it was asked for.
_NOT_THE_GAME = ("cli_missing", "cli_failed", "usage", "internal")


async def show_many(cli, paths: list[str], at_once: int = 500) -> dict:
    """`games show` for a library: one entry per path, in order. `cli` runs armcade with the arguments given.

    Paths go a few hundred per process, well under the kernel's limit on arguments. The CLI gives a lone path its
    own shape, a game or an error: it is wrapped as the entry several paths would give.
    """
    games: list[dict] = []
    for i in range(0, len(paths), at_once):
        chunk = paths[i : i + at_once]
        result = await cli("games", "show", *chunk)
        if len(chunk) > 1:
            if not result.get("ok"):
                return result
            games += result["data"]["games"]
        elif result.get("ok"):
            games.append(result["data"])
        elif result["error"]["code"] in _NOT_THE_GAME:
            return result
        else:
            games.append({"path": chunk[0], "error": result["error"]})
    return {"ok": True, "data": {"games": games}}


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
