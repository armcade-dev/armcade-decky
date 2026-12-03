"""Receives games over the local network: a small HTTP server, alive while the "Receive games" screen is open and
guarded by a 6-digit PIN shown there, that serves a drag-and-drop page and streams each uploaded file into a hidden session folder under the root's ROMs.
Standard library only, so nothing depends on what Decky's Python bundles."""

import asyncio
import json
import os
import re
import secrets
import shutil
import socket
from typing import Awaitable, Callable
from urllib.parse import unquote

PORT = 8765  # fixed, so the address is the same every time and easy to type; any free one when taken
CHUNK = 1 << 20
MAX_HEAD = 16 << 10  # request line and headers; a browser's are a few hundred bytes
SESSION = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


def safe_relative(path: str) -> str | None:
    """path as a relative path inside a session folder, or None when it could leave it or hide in it: no absolute
    path, no empty, "." or ".." part, no hidden name, no NUL."""
    if not path or path.startswith("/") or "\x00" in path or "\\" in path:
        return None
    parts = path.split("/")
    if any(p in ("", ".", "..") or p.startswith(".") for p in parts):
        return None
    return os.path.join(*parts)


def lan_address() -> str | None:
    """The address other devices on the network reach this one at: the source of the default route (a UDP connect
    sends nothing)."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("1.1.1.1", 80))
            return s.getsockname()[0]
        except OSError:
            return None


ATTEMPTS = 5  # wrong PINs before it changes: a 6-digit PIN cannot be guessed by trying


def new_pin() -> str:
    return f"{secrets.randbelow(10**6):06d}"


class Receiver:
    """Serves the page at /, takes a 6-digit PIN at /pin and answers it with a session cookie; with it, uploads go to
    /upload/<session>/<path> and /done/<session> hands the session's folder to on_done, then removes it. After
    ATTEMPTS wrong PINs the PIN changes, and on_pin is told the new one (the screen shows it)."""

    def __init__(
        self,
        incoming: str,
        free: Callable[[], int],
        page: bytes,
        on_done: Callable[[str], Awaitable[dict]],
        on_pin: Callable[[str], None] = lambda pin: None,
    ):
        self.incoming = incoming
        self.free = free
        self.page = page
        self.on_done = on_done
        self.on_pin = on_pin
        self.pin = new_pin()
        self.wrong = 0
        self.cookies: set[str] = set()
        self.server: asyncio.Server | None = None
        self.active = 0
        self.idle = asyncio.Event()

    async def start(self, host: str, port: int = 0) -> int:
        """Starts serving on host and returns the port (a free one when port is 0)."""
        self.idle.set()
        self.server = await asyncio.start_server(self.handle, host, port)
        return self.server.sockets[0].getsockname()[1]

    async def stop(self) -> None:
        """Stops serving and removes the sessions not handed over: what was being received is dropped."""
        if self.server:
            self.server.close()
            await self.server.wait_closed()
            self.server = None
        shutil.rmtree(self.incoming, ignore_errors=True)

    async def wait_idle(self) -> None:
        """Returns once no connection is being handled."""
        await self.idle.wait()

    async def handle(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        self.active += 1
        self.idle.clear()
        try:
            await self.serve(reader, writer)
        except (asyncio.IncompleteReadError, asyncio.LimitOverrunError, ConnectionError, ValueError):
            pass  # a cut or malformed request: nothing to answer
        finally:
            writer.close()
            self.active -= 1
            if self.active == 0:
                self.idle.set()

    async def serve(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        head = await reader.readuntil(b"\r\n\r\n")
        if len(head) > MAX_HEAD:
            return await respond(writer, 431, b"")
        lines = head.decode("latin-1").split("\r\n")
        method, target, _ = lines[0].split(" ", 2)
        headers = {k.lower(): v for k, v in (line.split(": ", 1) for line in lines[1:] if ": " in line)}
        length = int(headers.get("content-length", "0"))
        route = target.split("?", 1)[0].lstrip("/")
        if method == "GET" and route == "":
            return await respond(writer, 200, self.page, "text/html; charset=utf-8")
        if method == "POST" and route == "pin":
            return await self.enter_pin(reader, writer, length)
        if route.split("/", 1)[0] not in ("info", "upload", "done"):
            return await respond(writer, 404, b"")
        if not self.signed_in(headers.get("cookie", "")):
            return await respond(writer, 401, b"")
        if method == "GET" and route == "info":
            return await respond_json(writer, 200, {"free": self.free()})
        if method == "PUT" and route.startswith("upload/"):
            return await self.upload(reader, writer, route[len("upload/"):], length)
        if method == "POST" and route.startswith("done/"):
            return await self.done(writer, route[len("done/"):])
        return await respond(writer, 404, b"")

    async def enter_pin(self, reader, writer, length: int) -> None:
        pin = (await reader.readexactly(min(length, 16))).decode("latin-1").strip()
        if secrets.compare_digest(pin.encode(), self.pin.encode()):
            cookie = secrets.token_urlsafe(24)
            self.cookies.add(cookie)
            return await respond(writer, 200, b"", headers={
                "Set-Cookie": f"armcade={cookie}; Path=/; HttpOnly; SameSite=Strict"})
        self.wrong += 1
        if self.wrong >= ATTEMPTS:
            self.pin, self.wrong = new_pin(), 0
            self.on_pin(self.pin)
        await respond_json(writer, 403, {"left": ATTEMPTS - self.wrong if self.wrong else 0})

    def signed_in(self, cookie_header: str) -> bool:
        for part in cookie_header.split(";"):
            name, _, value = part.strip().partition("=")
            if name == "armcade" and value in self.cookies:
                return True
        return False

    def session_dir(self, session: str) -> str | None:
        return os.path.join(self.incoming, session) if SESSION.match(session) else None

    async def upload(self, reader, writer, route: str, length: int) -> None:
        session, _, raw = route.partition("/")
        directory = self.session_dir(session)
        relative = safe_relative(unquote(raw))
        if directory is None or relative is None:
            return await respond(writer, 400, b"")
        if length > self.free():
            return await respond(writer, 507, b"")
        path = os.path.join(directory, relative)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        try:
            with open(path, "wb") as f:
                left = length
                while left > 0:
                    chunk = await reader.read(min(CHUNK, left))
                    if not chunk:
                        raise ConnectionError("upload cut")
                    f.write(chunk)
                    left -= len(chunk)
        except BaseException:
            os.remove(path)  # a half file is no file
            raise
        await respond(writer, 201, b"")

    async def done(self, writer, session: str) -> None:
        directory = self.session_dir(session)
        if directory is None or not os.path.isdir(directory):
            return await respond(writer, 404, b"")
        try:
            result = await self.on_done(directory)
        finally:
            shutil.rmtree(directory, ignore_errors=True)
        await respond_json(writer, 200, result)


async def respond(
    writer: asyncio.StreamWriter, status: int, body: bytes, kind: str = "text/plain", headers: dict | None = None
) -> None:
    reason = {200: "OK", 201: "Created", 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden",
              404: "Not Found", 431: "Too Large", 507: "Insufficient Storage"}
    extra = "".join(f"{k}: {v}\r\n" for k, v in (headers or {}).items())
    writer.write(
        f"HTTP/1.1 {status} {reason.get(status, '')}\r\nContent-Type: {kind}\r\nContent-Length: {len(body)}\r\n"
        f"{extra}Cache-Control: no-store\r\nConnection: close\r\n\r\n".encode() + body
    )
    await writer.drain()


async def respond_json(writer: asyncio.StreamWriter, status: int, value: dict) -> None:
    await respond(writer, status, json.dumps(value).encode(), "application/json")


async def receive_games(
    session_dir: str,
    root: str,
    cli: Callable[..., Awaitable[dict]],
    move: Callable[[str, str], Awaitable[dict]],
) -> dict:
    """Recognises what a session received and moves each game into <root>/ROMs/<system>, where the plugin installs
    games. Returns {added: [{path, title, system}], skipped: [{path, reason}]}, paths of the skipped relative to the
    session: files that are no game, updates and DLC (one updates.dir cannot follow several roots), and moves the
    CLI refused (already_exists). What is not moved goes with the session folder."""
    listing = await cli("games", "list", session_dir, "--long", "--all")
    if not listing.get("ok"):
        return {"added": [], "skipped": [{"path": "", "reason": listing["error"]["code"]}]}
    rel = lambda path: os.path.relpath(path, session_dir)  # noqa: E731
    data = listing["data"]
    skipped = [{"path": rel(s["path"]), "reason": s["reason"]} for s in data.get("skipped", [])]
    skipped += [{"path": rel(x), "reason": "update_or_dlc"} for g in data["games"] for x in g.get("extras", [])]
    added = []
    for game in data["games"]:
        moved = await move(game["path"], os.path.join(root, "ROMs", game["system"]))
        if moved.get("ok"):
            added.append({"path": moved["data"]["path"], "title": game["title"], "system": game["system"]})
        else:
            skipped.append({"path": rel(game["path"]), "reason": moved["error"]["code"]})
    return {"added": added, "skipped": skipped}
