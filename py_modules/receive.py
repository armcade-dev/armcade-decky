"""Receives games over the local network: a small HTTP server, alive while the "Receive games" screen is open and
paired with each browser (a code it shows, typed on the device, or the screen's QR code), that serves a
drag-and-drop page and streams each uploaded file into a hidden session folder under the root's ROMs.
Standard library only, so nothing depends on what Decky's Python bundles."""

import asyncio
import contextlib
import errno
import json
import os
import re
import secrets
import shutil
import socket
import time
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


MAX_PENDING = 3  # browsers waiting to be let in at once: nobody can flood the screen with requests
PAIR_TTL = 300.0  # seconds a pairing waits for its code to be typed on the device
MAX_CONNECTIONS = 16  # a page sends two files at a time; a few devices at once fit
READ_TIMEOUT = 60.0  # seconds a connection may stay silent: a phone gone to sleep is cut
MARGIN = 256 << 20  # bytes left free for the system: uploads never fill the disk


def new_token() -> str:
    return secrets.token_urlsafe(24)


class Receiver:
    """Serves the page at /; a browser is let in with a session cookie, which uploads to /upload/<session>/<path>
    and /done/<session> (handing the session's folder to on_done, then removing it) need.

    A browser is let in in one of two ways. Pairing: POST /pair gives it a 4-digit code it shows and a ticket;
    on_pair tells the screen, where the user types that code (approve); /pair/wait with the ticket then answers with
    the cookie. Nothing can be guessed: the device lets in only the code the user reads on their own browser. Or the
    QR code's token, which the device's screen shows: POST /token with it lets the phone in once, and on_token gives
    the screen a new one. Only the addresses in hosts are answered, so a web page on the network cannot reach the
    server through a rebound DNS name. Stop cuts every connection; one idle for READ_TIMEOUT is cut too."""

    def __init__(
        self,
        incoming: str,
        free: Callable[[], int],
        page: bytes,
        on_done: Callable[[str], Awaitable[dict]],
        on_pair: Callable[[str], None] = lambda code: None,
        on_token: Callable[[str], None] = lambda token: None,
        now: Callable[[], float] = time.monotonic,
        margin: int = MARGIN,
    ):
        self.incoming = incoming
        self.free = free
        self.page = page
        self.on_done = on_done
        self.on_pair = on_pair
        self.on_token = on_token
        self.now = now
        self.margin = margin
        self.hosts: set[str] | None = None  # "<address>:<port>" the server answers to; None: any (tests)
        self.qr_token = new_token()
        self.pending: dict[str, dict] = {}  # ticket → {code, at, approved}
        self.cookies: set[str] = set()
        self.reserved = 0  # bytes of the uploads under way
        self.server: asyncio.Server | None = None
        self.writers: set[asyncio.StreamWriter] = set()
        self.active = 0
        self.idle = asyncio.Event()

    async def start(self, host: str, port: int = 0) -> int:
        """Starts serving on host and returns the port (a free one when port is 0)."""
        self.idle.set()
        self.server = await asyncio.start_server(self.handle, host, port)
        return self.server.sockets[0].getsockname()[1]

    async def stop(self) -> None:
        """Stops serving, cuts every connection and removes the sessions not handed over: what was being received
        is dropped."""
        if self.server:
            self.server.close()
            for writer in list(self.writers):
                writer.close()
            await self.wait_idle()
            self.server = None
        shutil.rmtree(self.incoming, ignore_errors=True)

    async def wait_idle(self) -> None:
        """Returns once no connection is being handled."""
        await self.idle.wait()

    async def handle(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        if self.active >= MAX_CONNECTIONS:
            writer.write(b"HTTP/1.1 503 Busy\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
            writer.close()
            return
        self.active += 1
        self.idle.clear()
        self.writers.add(writer)
        try:
            await self.serve(reader, writer)
        except (asyncio.IncompleteReadError, asyncio.LimitOverrunError, asyncio.TimeoutError, ConnectionError,
                ValueError):
            pass  # a cut, idle or malformed request: nothing to answer
        finally:
            writer.close()
            self.writers.discard(writer)
            self.active -= 1
            if self.active == 0:
                self.idle.set()

    async def serve(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), READ_TIMEOUT)
        if len(head) > MAX_HEAD:
            return await respond(writer, 431, b"")
        lines = head.decode("latin-1").split("\r\n")
        method, target, _ = lines[0].split(" ", 2)
        headers = {k.lower(): v for k, v in (line.split(": ", 1) for line in lines[1:] if ": " in line)}
        if self.hosts is not None and headers.get("host") not in self.hosts:
            return await respond(writer, 421, b"")
        length = int(headers.get("content-length", "-1"))
        route = target.split("?", 1)[0].lstrip("/")
        if method == "GET" and route == "":
            return await respond(writer, 200, self.page, "text/html; charset=utf-8")
        if method == "POST" and route == "pair":
            return await self.pair(writer)
        if method == "POST" and route in ("pair/wait", "token"):
            body = await asyncio.wait_for(reader.readexactly(max(0, min(length, 64))), READ_TIMEOUT)
            value = body.decode("latin-1").strip()
            return await (self.wait_pairing(writer, value) if route == "pair/wait" else self.use_token(writer, value))
        if route.split("/", 1)[0] not in ("info", "upload", "done"):
            return await respond(writer, 404, b"")
        if not self.signed_in(headers.get("cookie", "")):
            return await respond(writer, 401, b"")
        if method == "GET" and route == "info":
            return await respond_json(writer, 200, {"free": self.room()})
        if method == "PUT" and route.startswith("upload/"):
            return await self.upload(reader, writer, route[len("upload/"):], length)
        if method == "POST" and route.startswith("done/"):
            return await self.done(writer, route[len("done/"):])
        return await respond(writer, 404, b"")

    def room(self) -> int:
        """Bytes a new upload may take: the free space, less the uploads under way and a margin for the system."""
        return max(0, self.free() - self.reserved - self.margin)

    def expire(self) -> None:
        self.pending = {t: p for t, p in self.pending.items() if self.now() - p["at"] < PAIR_TTL}

    async def pair(self, writer) -> None:
        self.expire()
        waiting = [p for p in self.pending.values() if not p["approved"]]
        if len(waiting) >= MAX_PENDING:
            return await respond(writer, 429, b"")
        taken = {p["code"] for p in self.pending.values()}
        code = next(c for c in iter(lambda: f"{secrets.randbelow(10**4):04d}", None) if c not in taken)
        ticket = new_token()
        self.pending[ticket] = {"code": code, "at": self.now(), "approved": False}
        self.on_pair(code)
        await respond_json(writer, 200, {"code": code, "ticket": ticket})

    def approve(self, code: str) -> bool:
        """Lets in the browser showing code, typed on the device; False when no browser waits with it."""
        self.expire()
        for p in self.pending.values():
            if not p["approved"] and secrets.compare_digest(p["code"].encode(), code.strip().encode()):
                p["approved"] = True
                return True
        return False

    async def wait_pairing(self, writer, ticket: str) -> None:
        self.expire()
        pairing = self.pending.get(ticket)
        if pairing is None:
            return await respond(writer, 404, b"")  # expired, or used: pair again
        if not pairing["approved"]:
            return await respond(writer, 202, b"")
        del self.pending[ticket]
        await self.let_in(writer)

    async def use_token(self, writer, token: str) -> None:
        if not secrets.compare_digest(token.encode(), self.qr_token.encode()):
            return await respond(writer, 403, b"")
        self.qr_token = new_token()  # once: a QR code seen later, or left in a history, lets nobody in
        self.on_token(self.qr_token)
        await self.let_in(writer)

    async def let_in(self, writer) -> None:
        cookie = new_token()
        self.cookies.add(cookie)
        await respond(writer, 200, b"", headers={"Set-Cookie": f"armcade={cookie}; Path=/; HttpOnly; SameSite=Strict"})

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
        if length < 0:
            return await respond(writer, 411, b"")  # a size is needed to check the room and the end of the body
        if length > self.room():
            return await respond(writer, 507, b"")
        path = os.path.join(directory, relative)
        self.reserved += length
        try:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "wb") as f:
                left = length
                while left > 0:
                    chunk = await asyncio.wait_for(reader.read(min(CHUNK, left)), READ_TIMEOUT)
                    if not chunk:
                        raise ConnectionError("upload cut")
                    f.write(chunk)
                    left -= len(chunk)
        except OSError as e:
            with contextlib.suppress(OSError):
                os.remove(path)  # a half file is no file
            if isinstance(e, ConnectionError):
                raise
            return await respond(writer, 507 if e.errno == errno.ENOSPC else 500, b"")
        except BaseException:
            with contextlib.suppress(OSError):
                os.remove(path)
            raise
        finally:
            self.reserved -= length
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
    reason = {200: "OK", 201: "Created", 202: "Accepted", 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden",
              404: "Not Found", 411: "Length Required", 421: "Misdirected Request", 429: "Too Many Requests",
              431: "Too Large", 500: "Internal Server Error", 507: "Insufficient Storage"}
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
    flags: tuple[str, ...] = (),
) -> dict:
    """Recognises what a session received and moves each game into <root>/ROMs/<system>, where the plugin installs
    games. Returns {added: [{path, title, system}], skipped: [{path, reason}]}, paths of the skipped relative to the
    session: files that are no game, updates and DLC (one updates.dir cannot follow several roots), and moves the
    CLI refused (already_exists). What is not moved goes with the session folder. `flags` go to the listing: with
    `--group-discs` a multi-disc game is one game, moved whole."""
    session_dir = os.path.realpath(session_dir)  # the CLI gives real paths: relative ones must start there too
    listing = await cli("games", "list", session_dir, "--long", "--all", *flags)
    if not listing.get("ok"):
        return {"added": [], "skipped": [{"path": "", "reason": listing["error"]["code"]}]}
    rel = lambda path: os.path.relpath(path, session_dir)  # noqa: E731
    items = listing["data"].get("items", [])
    games = [i for i in items if i.get("kind") == "game"]
    skipped = [
        {"path": rel(i["path"]), "reason": i["reason"] if "reason" in i else "update_or_dlc"}
        for i in items
        if i.get("kind") != "game"
    ]
    added = []
    for game in games:
        moved = await move(game["path"], os.path.join(root, "ROMs", game["system"]))
        if moved.get("ok"):
            added.append({"path": moved["data"]["path"], "title": game["title"], "system": game["system"]})
        else:
            skipped.append({"path": rel(game["path"]), "reason": moved["error"]["code"]})
    return {"added": added, "skipped": skipped}
