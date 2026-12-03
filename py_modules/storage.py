"""The device's removable volumes (list, mount, eject) and the folders a picker walks. Free of Decky imports."""

import asyncio
import os
import shutil
from collections.abc import Callable

from armcade_cli import error

_EFI = "c12a7328-f81f-11d2-ba4b-00a0c93ec93b"

# What `volumes` reads: one flat entry per disk and partition, sizes in bytes.
LSBLK = ["lsblk", "--json", "--list", "--bytes", "--output",
         "PATH,PKNAME,SIZE,FSTYPE,LABEL,MOUNTPOINT,TRAN,HOTPLUG,PARTTYPE,TYPE"]


def _usage(path: str) -> tuple[int, int]:
    total, _, free = shutil.disk_usage(path)
    return total, free


def volumes(
    lsblk: dict,
    usage: Callable[[str], tuple[int, int]] = _usage,
    writable: Callable[[str], bool] = lambda path: os.access(path, os.W_OK),
) -> list[dict]:
    """The file systems on removable disks (a card, a USB disk), mounted or not, from `lsblk --json --list`.
    A disk's EFI partition holds nothing of the user's and is left out."""
    devices = lsblk.get("blockdevices", [])
    transport = {d["path"]: d.get("tran") for d in devices if d.get("type") == "disk"}
    found = []
    for d in devices:
        if not d.get("hotplug") or not d.get("fstype") or d.get("parttype") == _EFI:
            continue
        if d.get("type") not in ("disk", "part"):
            continue
        disk = f"/dev/{d['pkname']}" if d.get("pkname") else d["path"]
        path, free = d.get("mountpoint"), None
        if path:
            try:
                free = usage(path)[1]
            except OSError:
                pass
        found.append({
            "device": d["path"],
            "disk": disk,
            "name": d.get("label") or os.path.basename(d["path"]),
            "fstype": d["fstype"],
            "size": int(d.get("size") or 0),
            "usb": transport.get(disk) == "usb",
            "path": path,
            "free": free,
            "writable": bool(path) and writable(path),
        })
    return found


def _udisks(*args: str) -> list[str]:
    # polkit lets the active session mount and eject without a password. The plugin's backend is in no session;
    # a process of the user's own systemd is taken as the user's session.
    return ["systemd-run", "--user", "--wait", "--pipe", "--collect", "--quiet", "udisksctl", *args]


def mount_command(volume: dict) -> list[str]:
    """A USB disk is mounted read-only: it is a place to bring games from, and may hold a whole collection. A card
    is mounted as the system mounts it."""
    options = ["--options=ro"] if volume["usb"] else []
    return _udisks("mount", "--no-user-interaction", "-b", volume["device"], *options)


def eject_commands(volume: dict) -> list[list[str]]:
    """Unmount, then cut a USB disk's power so it can be unplugged."""
    commands = []
    if volume["path"]:
        commands.append(_udisks("unmount", "--no-user-interaction", "-b", volume["device"]))
    if volume["usb"]:
        commands.append(_udisks("power-off", "--no-user-interaction", "-b", volume["disk"]))
    return commands


def failure(device: str, output: str) -> dict:
    detail = output.strip()[-500:]
    if "busy" in detail.lower():
        return error("volume_busy", {"device": device}, f"{device} is in use")
    return error("volume_failed", {"device": device, "detail": detail}, f"{device}: {detail}")


async def run(command: list[str], env: dict[str, str]) -> tuple[int, str]:
    """A command's exit code and what it printed; never raises."""
    try:
        proc = await asyncio.create_subprocess_exec(
            *command, stdin=asyncio.subprocess.DEVNULL, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT, env=env,
        )
        out, _ = await proc.communicate()
        return (-1 if proc.returncode is None else proc.returncode), out.decode(errors="replace")
    except OSError as e:
        return -1, str(e)


def browse(path: str, files: bool) -> dict:
    """A folder for the picker: its real path, its parent and what it holds by name, folders first; files only
    when asked, hidden names never."""
    real = os.path.realpath(path)
    entries = []
    try:
        with os.scandir(real) as scan:
            for entry in scan:
                if entry.name.startswith("."):
                    continue
                try:
                    is_dir = entry.is_dir()
                except OSError:
                    continue
                if is_dir or files:
                    entries.append({"name": entry.name, "path": os.path.join(real, entry.name), "dir": is_dir})
    except FileNotFoundError:
        return error("not_found", {"kind": "folder", "id": path}, f"no such folder: {path}")
    except OSError as e:
        return error("io_failed", {"path": path, "detail": e.strerror or str(e)}, f"reading {path}: {e}")
    entries.sort(key=lambda e: (not e["dir"], e["name"].casefold(), e["name"]))
    parent = os.path.dirname(real)
    return {"ok": True, "data": {"path": real, "parent": None if parent == real else parent, "entries": entries}}
