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


async def login(port: int, receiver) -> str:
    """Signs in with the QR code's token and returns the session cookie the server gives ("name=value")."""
    status, _, headers = await request(port, "POST", "/token", receiver.qr_token.encode())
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
        self.codes: list[str] = []
        self.tokens: list[str] = []

        async def on_done(session_dir: str) -> dict:
            self.done.append(sorted(os.listdir(session_dir)))
            return {"games": 1}

        self.clock = 1000.0
        self.receiver = receive.Receiver(self.incoming, lambda: self.free, b"<html>page</html>", on_done,
                                         self.codes.append, self.tokens.append, now=lambda: self.clock,
                                         margin=0)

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

    def test_serves_the_page_to_anyone_and_nothing_else_unpaired(self):
        async def test(port):
            self.assertEqual((await request(port, "GET", "/"))[:2], (200, b"<html>page</html>"))
            for method, path in [("GET", "/info"), ("PUT", f"/upload/{SESSION}/a.iso"), ("POST", f"/done/{SESSION}")]:
                self.assertEqual((await request(port, method, path, b"x"))[0], 401, path)
                self.assertEqual((await request(port, method, path, b"x", "armcade=forged"))[0], 401, path)
            self.assertEqual((await request(port, "GET", "/other"))[0], 404)

        self.run_with_server(test)

    def test_a_browser_is_let_in_once_its_code_is_typed_on_the_device(self):
        async def test(port):
            status, body, _ = await request(port, "POST", "/pair")
            pairing = json.loads(body)
            self.assertEqual(status, 200)
            self.assertRegex(pairing["code"], r"^\d{4}$")
            self.assertEqual(self.codes, [pairing["code"]])  # the screen asks for it
            ticket = pairing["ticket"].encode()
            self.assertEqual((await request(port, "POST", "/pair/wait", ticket))[0], 202)
            wrong = "0000" if pairing["code"] != "0000" else "1111"
            self.assertFalse(self.receiver.approve(wrong))
            self.assertTrue(self.receiver.approve(pairing["code"]))
            status, _, headers = await request(port, "POST", "/pair/wait", ticket)
            self.assertEqual(status, 200)
            cookie = headers["set-cookie"].split(";", 1)[0]
            self.assertEqual((await request(port, "GET", "/info", cookie=cookie))[0], 200)
            self.assertEqual((await request(port, "POST", "/pair/wait", ticket))[0], 404)  # a ticket signs in once

        self.run_with_server(test)

    def test_pairings_waiting_are_few_and_expire(self):
        async def test(port):
            tickets = []
            for _ in range(receive.MAX_PENDING):
                status, body, _ = await request(port, "POST", "/pair")
                self.assertEqual(status, 200)
                tickets.append(json.loads(body)["ticket"])
            self.assertEqual(len(set(self.codes)), receive.MAX_PENDING)  # no two alike: the device tells them apart
            self.assertEqual((await request(port, "POST", "/pair"))[0], 429)
            self.clock += receive.PAIR_TTL + 1
            self.assertEqual((await request(port, "POST", "/pair/wait", tickets[0].encode()))[0], 404)
            self.assertEqual((await request(port, "POST", "/pair"))[0], 200)

        self.run_with_server(test)

    def test_the_qr_codes_token_signs_in_once(self):
        async def test(port):
            token = self.receiver.qr_token
            self.assertEqual((await request(port, "POST", "/token", token.encode()))[0], 200)
            self.assertEqual((await request(port, "POST", "/token", token.encode()))[0], 403)
            self.assertEqual(self.tokens, [self.receiver.qr_token])  # the screen shows a new QR code
            self.assertNotEqual(self.receiver.qr_token, token)

        self.run_with_server(test)

    def test_answers_only_its_own_address(self):
        self.receiver.hosts = {"192.168.50.182:8765"}

        async def test(port):
            self.assertEqual((await request(port, "GET", "/"))[0], 421)  # Host: x, as a rebound DNS name would be

        self.run_with_server(test)

    def test_stop_cuts_connections_left_open(self):
        async def test(port):
            _, writer = await asyncio.open_connection("127.0.0.1", port)  # a phone gone to sleep mid-request
            writer.write(b"PUT /upload/s1234567/a.iso HTTP/1.1\r\n")
            await writer.drain()
            await asyncio.wait_for(self.receiver.stop(), 5)

        self.run_with_server(test)

    def test_too_many_connections_are_turned_away(self):
        async def test(port):
            idle = [(await asyncio.open_connection("127.0.0.1", port))[1] for _ in range(receive.MAX_CONNECTIONS)]
            while self.receiver.active < receive.MAX_CONNECTIONS:
                await asyncio.sleep(0)  # until the server holds them all
            self.assertEqual((await request(port, "GET", "/"))[0], 503)
            for writer in idle:
                writer.close()

        self.run_with_server(test)

    def test_an_upload_needs_its_length(self):
        async def test(port):
            cookie = await login(port, self.receiver)
            reader, writer = await asyncio.open_connection("127.0.0.1", port)
            writer.write(f"PUT /upload/{SESSION}/a.iso HTTP/1.1\r\nCookie: {cookie}\r\n\r\n".encode())
            await writer.drain()
            self.assertIn(b" 411 ", await reader.readline())
            writer.close()
            self.assertFalse(os.path.exists(os.path.join(self.incoming, SESSION, "a.iso")))

        self.run_with_server(test)

    def test_uploads_at_once_share_the_free_space(self):
        self.free = 10

        async def test(port):
            cookie = await login(port, self.receiver)
            _, writer = await asyncio.open_connection("127.0.0.1", port)
            writer.write(f"PUT /upload/{SESSION}/a.iso HTTP/1.1\r\nCookie: {cookie}\r\nContent-Length: 8\r\n\r\nhalf"
                         .encode())  # 8 bytes on their way
            await writer.drain()
            while self.receiver.reserved == 0:
                await asyncio.sleep(0)
            self.assertEqual((await request(port, "PUT", f"/upload/{SESSION}/b.iso", b"x" * 8, cookie))[0], 507)
            writer.close()

        self.run_with_server(test)

    def test_a_disk_error_is_answered(self):
        async def test(port):
            cookie = await login(port, self.receiver)
            self.assertEqual((await request(port, "PUT", f"/upload/{SESSION}/a", b"x", cookie))[0], 201)
            self.assertEqual((await request(port, "PUT", f"/upload/{SESSION}/a/b", b"x", cookie))[0], 500)

        self.run_with_server(test)

    def test_info_gives_the_free_space(self):
        async def test(port):
            cookie = await login(port, self.receiver)
            status, body, _ = await request(port, "GET", "/info", cookie=cookie)
            self.assertEqual((status, json.loads(body)), (200, {"free": 1 << 30}))

        self.run_with_server(test)

    def test_uploads_a_file_into_its_session_and_done_hands_it_over(self):
        async def test(port):
            cookie = await login(port, self.receiver)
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
            cookie = await login(port, self.receiver)
            for path in [f"/upload/{SESSION}/..%2F..%2Fx", f"/upload/{SESSION}/a/../../x",
                         "/upload/../x", f"/upload/{SESSION}/.hidden"]:
                self.assertEqual((await request(port, "PUT", path, b"x", cookie))[0], 400, path)
            self.assertEqual(os.listdir(self.dir.name), [])  # nothing written, anywhere

        self.run_with_server(test)

    def test_refuses_a_file_bigger_than_the_free_space(self):
        self.free = 10

        async def test(port):
            cookie = await login(port, self.receiver)
            self.assertEqual((await request(port, "PUT", f"/upload/{SESSION}/a.iso", b"x" * 11, cookie))[0], 507)
            self.assertFalse(os.path.exists(os.path.join(self.incoming, SESSION, "a.iso")))

        self.run_with_server(test)

    def test_a_cut_upload_leaves_no_file(self):
        async def test(port):
            cookie = await login(port, self.receiver)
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
            cookie = await login(port, self.receiver)
            self.assertEqual((await request(port, "PUT", f"/upload/{SESSION}/a.iso", b"x", cookie))[0], 201)

        self.run_with_server(test)
        self.assertFalse(os.path.exists(os.path.join(self.incoming, SESSION)))


class PageTest(unittest.TestCase):
    def test_the_page_speaks_to_the_server_routes_in_every_language(self):
        import receive_page

        page = receive_page.PAGE.decode()
        for needed in ['"pair"', '"pair/wait"', '"token"', '"info"', '"upload/"', '"done/"', "webkitGetAsEntry", "webkitdirectory",
                       "Drop games here", "Suelta aquí los juegos"]:
            self.assertIn(needed, page)
        for language in ["en", "es", "fr", "de", "pt", "ru", "zh", "ja"]:
            self.assertIn(f"\n  {language}: {{\n", page)


class ReceiveGamesTest(unittest.TestCase):
    def test_moves_each_game_into_its_systems_folder_and_reports_the_rest(self):
        calls = []
        session = "/sd/ROMs/.incoming/s1"
        listing = {"ok": True, "data": {"count": 5, "items": [
            {"path": f"{session}/psx/Crash.chd", "system": "psx", "title": "Crash", "kind": "game"},
            {"path": f"{session}/MK8.nsp", "system": "switch", "title": "MK8", "kind": "game"},
            {"path": f"{session}/MK8 Update.nsp", "system": "switch", "title": "MK8", "kind": "update"},
            {"path": f"{session}/Blur", "system": "ps3", "title": "Blur", "kind": "game"},
            {"path": f"{session}/notes.txt", "reason": "unknown"},
        ]}}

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
            {"path": "MK8 Update.nsp", "reason": "update_or_dlc"},
            {"path": "notes.txt", "reason": "unknown"},
            {"path": "Blur", "reason": "already_exists"},
        ])

    def test_a_listing_that_fails_adds_nothing(self):
        async def cli(*args):
            return {"ok": False, "error": {"code": "io_failed", "params": {}}}

        result = asyncio.run(receive.receive_games("/sd/ROMs/.incoming/s1", "/sd", cli, None))
        self.assertEqual(result, {"added": [], "skipped": [{"path": "", "reason": "io_failed"}]})
