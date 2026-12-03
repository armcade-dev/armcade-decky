import asyncio
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "py_modules"))

import receive  # noqa: E402

SESSION = "s1234567"


async def request(port: int, method: str, path: str, body: bytes = b"", cookie: str = "") -> tuple[int, bytes, dict]:
    """Sends one HTTP/1.1 request and returns the status, the body and the headers (lowercase names)."""
    reader, writer = await asyncio.open_connection("127.0.0.1", port)
    extra = f"Cookie: {cookie}\r\n" if cookie else ""
    writer.write(f"{method} {path} HTTP/1.1\r\nHost: x\r\n{extra}Content-Length: {len(body)}\r\n\r\n".encode() + body)
    await writer.drain()
    head = await reader.readuntil(b"\r\n\r\n")
    status = int(head.split(b" ", 2)[1])
    headers = {k.decode().lower(): v.decode() for k, v in
               (line.split(b": ", 1) for line in head.split(b"\r\n")[1:] if b": " in line)}
    data = await reader.readexactly(int(headers.get("content-length", "0")))
    writer.close()
    return status, data, headers


async def login(port: int, pin: str) -> str:
    """Enters pin and returns the session cookie the server gives ("name=value")."""
    status, _, headers = await request(port, "POST", "/pin", pin.encode())
    assert status == 200, status
    return headers["set-cookie"].split(";", 1)[0]


class SafeRelativeTest(unittest.TestCase):
    def test_keeps_a_plain_relative_path(self):
        self.assertEqual(receive.safe_relative("ps3/Blur BLES00759/PS3_GAME/PARAM.SFO"),
                         os.path.join("ps3", "Blur BLES00759", "PS3_GAME", "PARAM.SFO"))

    def test_refuses_what_could_leave_the_session(self):
        for path in ["../x", "a/../../x", "/etc/passwd", "", "a//b", ".hidden/x", "a/.git", "a/./b", "a\x00b"]:
            self.assertIsNone(receive.safe_relative(path), path)


class ReceiverTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.incoming = os.path.join(self.dir.name, "ROMs", ".incoming")
        self.free = 1 << 30
        self.done: list[list[str]] = []
        self.pins: list[str] = []

        async def on_done(session_dir: str) -> dict:
            self.done.append(sorted(os.listdir(session_dir)))
            return {"games": 1}

        self.receiver = receive.Receiver(self.incoming, lambda: self.free, b"<html>page</html>", on_done,
                                         self.pins.append)

    def tearDown(self):
        self.dir.cleanup()

    def run_with_server(self, test):
        async def main():
            port = await self.receiver.start("127.0.0.1", 0)
            try:
                await test(port)
            finally:
                await self.receiver.stop()

        asyncio.run(main())

    def test_the_pin_is_six_digits(self):
        self.assertRegex(self.receiver.pin, r"^\d{6}$")

    def test_serves_the_page_to_anyone_and_nothing_else_without_the_pin(self):
        async def test(port):
            self.assertEqual((await request(port, "GET", "/"))[:2], (200, b"<html>page</html>"))
            for method, path in [("GET", "/info"), ("PUT", f"/upload/{SESSION}/a.iso"), ("POST", f"/done/{SESSION}")]:
                self.assertEqual((await request(port, method, path, b"x"))[0], 401, path)
                self.assertEqual((await request(port, method, path, b"x", "armcade=forged"))[0], 401, path)
            self.assertEqual((await request(port, "GET", "/other"))[0], 404)

        self.run_with_server(test)

    def test_a_wrong_pin_is_refused_and_five_change_it(self):
        async def test(port):
            first = self.receiver.pin
            wrong = "000000" if first != "000000" else "111111"
            for left in [4, 3, 2, 1]:
                status, body, _ = await request(port, "POST", "/pin", wrong.encode())
                self.assertEqual((status, json.loads(body)), (403, {"left": left}))
            self.assertEqual((await request(port, "POST", "/pin", wrong.encode()))[0], 403)
            self.assertNotEqual(self.receiver.pin, first)
            self.assertEqual(self.pins, [self.receiver.pin])  # the screen is told the new one
            self.assertEqual((await request(port, "POST", "/pin", first.encode()))[0], 403)
            await login(port, self.receiver.pin)

        self.run_with_server(test)

    def test_info_gives_the_free_space(self):
        async def test(port):
            cookie = await login(port, self.receiver.pin)
            status, body, _ = await request(port, "GET", "/info", cookie=cookie)
            self.assertEqual((status, json.loads(body)), (200, {"free": 1 << 30}))

        self.run_with_server(test)

    def test_uploads_a_file_into_its_session_and_done_hands_it_over(self):
        async def test(port):
            cookie = await login(port, self.receiver.pin)
            data = os.urandom(3 << 20)  # several chunks
            path = f"/upload/{SESSION}/psx/Crash%20Bandicoot.chd"
            self.assertEqual((await request(port, "PUT", path, data, cookie))[0], 201)
            with open(os.path.join(self.incoming, SESSION, "psx", "Crash Bandicoot.chd"), "rb") as f:
                self.assertEqual(f.read(), data)
            status, body, _ = await request(port, "POST", f"/done/{SESSION}", cookie=cookie)
            self.assertEqual((status, json.loads(body)), (200, {"games": 1}))
            self.assertEqual(self.done, [["psx"]])
            self.assertFalse(os.path.exists(os.path.join(self.incoming, SESSION)))

        self.run_with_server(test)

    def test_refuses_a_path_out_of_the_session_or_a_bad_session(self):
        async def test(port):
            cookie = await login(port, self.receiver.pin)
            for path in [f"/upload/{SESSION}/..%2F..%2Fx", f"/upload/{SESSION}/a/../../x",
                         "/upload/../x", f"/upload/{SESSION}/.hidden"]:
                self.assertEqual((await request(port, "PUT", path, b"x", cookie))[0], 400, path)
            self.assertEqual(os.listdir(self.dir.name), [])  # nothing written, anywhere

        self.run_with_server(test)

    def test_refuses_a_file_bigger_than_the_free_space(self):
        self.free = 10

        async def test(port):
            cookie = await login(port, self.receiver.pin)
            self.assertEqual((await request(port, "PUT", f"/upload/{SESSION}/a.iso", b"x" * 11, cookie))[0], 507)
            self.assertFalse(os.path.exists(os.path.join(self.incoming, SESSION, "a.iso")))

        self.run_with_server(test)

    def test_a_cut_upload_leaves_no_file(self):
        async def test(port):
            cookie = await login(port, self.receiver.pin)
            _, writer = await asyncio.open_connection("127.0.0.1", port)
            writer.write(f"PUT /upload/{SESSION}/a.iso HTTP/1.1\r\nCookie: {cookie}\r\nContent-Length: 100\r\n\r\nhalf"
                         .encode())
            await writer.drain()
            writer.close()
            await self.receiver.wait_idle()
            self.assertFalse(os.path.exists(os.path.join(self.incoming, SESSION, "a.iso")))

        self.run_with_server(test)

    def test_stop_removes_unfinished_sessions(self):
        async def test(port):
            cookie = await login(port, self.receiver.pin)
            self.assertEqual((await request(port, "PUT", f"/upload/{SESSION}/a.iso", b"x", cookie))[0], 201)

        self.run_with_server(test)
        self.assertFalse(os.path.exists(os.path.join(self.incoming, SESSION)))


class PageTest(unittest.TestCase):
    def test_the_page_speaks_to_the_server_routes_in_both_languages(self):
        import receive_page

        page = receive_page.PAGE.decode()
        for needed in ['"pin"', "#pin=", '"info"', '"upload/"', '"done/"', "webkitGetAsEntry", "webkitdirectory", 'lang.startsWith("es")',
                       "Drop games here", "Suelta aquí los juegos"]:
            self.assertIn(needed, page)


class ReceiveGamesTest(unittest.TestCase):
    def test_moves_each_game_into_its_systems_folder_and_reports_the_rest(self):
        calls = []
        session = "/sd/ROMs/.incoming/s1"
        listing = {"ok": True, "data": {
            "games": [
                {"path": f"{session}/psx/Crash.chd", "system": "psx", "title": "Crash", "extras": []},
                {"path": f"{session}/MK8.nsp", "system": "switch", "title": "MK8", "extras": [f"{session}/MK8 Update.nsp"]},
                {"path": f"{session}/Blur", "system": "ps3", "title": "Blur", "extras": []},
            ],
            "skipped": [{"path": f"{session}/notes.txt", "reason": "unknown"}],
        }}

        async def cli(*args):
            calls.append(args)
            return listing

        async def move(path, dest):
            calls.append(("move", path, dest))
            if path.endswith("Blur"):
                return {"ok": False, "error": {"code": "already_exists", "params": {"path": dest}}}
            return {"ok": True, "data": {"path": os.path.join(dest, os.path.basename(path))}}

        result = asyncio.run(receive.receive_games(session, "/sd", cli, move))
        self.assertEqual(calls[0], ("games", "list", session, "--long", "--all"))
        self.assertEqual(calls[1:], [("move", f"{session}/psx/Crash.chd", "/sd/ROMs/psx"),
                                     ("move", f"{session}/MK8.nsp", "/sd/ROMs/switch"),
                                     ("move", f"{session}/Blur", "/sd/ROMs/ps3")])
        self.assertEqual(result["added"], [
            {"path": "/sd/ROMs/psx/Crash.chd", "title": "Crash", "system": "psx"},
            {"path": "/sd/ROMs/switch/MK8.nsp", "title": "MK8", "system": "switch"},
        ])
        self.assertEqual(result["skipped"], [
            {"path": "notes.txt", "reason": "unknown"},
            {"path": "MK8 Update.nsp", "reason": "update_or_dlc"},
            {"path": "Blur", "reason": "already_exists"},
        ])

    def test_a_listing_that_fails_adds_nothing(self):
        async def cli(*args):
            return {"ok": False, "error": {"code": "io_failed", "params": {}}}

        result = asyncio.run(receive.receive_games("/sd/ROMs/.incoming/s1", "/sd", cli, None))
        self.assertEqual(result, {"added": [], "skipped": [{"path": "", "reason": "io_failed"}]})
