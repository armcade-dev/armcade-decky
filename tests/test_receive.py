import asyncio
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "py_modules"))

import receive  # noqa: E402

SESSION = "s1234567"


async def request(port: int, method: str, path: str, body: bytes = b"", length: int | None = None) -> tuple[int, bytes]:
    """Sends one HTTP/1.1 request and returns the status and the body."""
    reader, writer = await asyncio.open_connection("127.0.0.1", port)
    size = len(body) if length is None else length
    writer.write(f"{method} {path} HTTP/1.1\r\nHost: x\r\nContent-Length: {size}\r\n\r\n".encode() + body)
    await writer.drain()
    head = await reader.readuntil(b"\r\n\r\n")
    status = int(head.split(b" ", 2)[1])
    headers = dict(line.split(b": ", 1) for line in head.split(b"\r\n")[1:] if b": " in line)
    data = await reader.readexactly(int(headers.get(b"Content-Length", b"0")))
    writer.close()
    return status, data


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

        async def on_done(session_dir: str) -> dict:
            self.done.append(sorted(os.listdir(session_dir)))
            return {"games": 1}

        self.receiver = receive.Receiver(self.incoming, lambda: self.free, b"<html>page</html>", on_done)

    def tearDown(self):
        self.dir.cleanup()

    def run_with_server(self, test):
        async def main():
            port = await self.receiver.start("127.0.0.1", 0)
            try:
                await test(port, self.receiver.token)
            finally:
                await self.receiver.stop()

        asyncio.run(main())

    def test_serves_the_page_only_with_the_token(self):
        async def test(port, token):
            self.assertEqual(await request(port, "GET", f"/{token}/"), (200, b"<html>page</html>"))
            self.assertEqual((await request(port, "GET", "/wrong/"))[0], 404)
            self.assertEqual((await request(port, "GET", "/"))[0], 404)

        self.run_with_server(test)

    def test_info_gives_the_free_space(self):
        async def test(port, token):
            status, body = await request(port, "GET", f"/{token}/info")
            self.assertEqual((status, json.loads(body)), (200, {"free": 1 << 30}))

        self.run_with_server(test)

    def test_uploads_a_file_into_its_session_and_done_hands_it_over(self):
        async def test(port, token):
            data = os.urandom(3 << 20)  # several chunks
            path = f"/{token}/upload/{SESSION}/psx/Crash%20Bandicoot.chd"
            self.assertEqual((await request(port, "PUT", path, data))[0], 201)
            with open(os.path.join(self.incoming, SESSION, "psx", "Crash Bandicoot.chd"), "rb") as f:
                self.assertEqual(f.read(), data)
            status, body = await request(port, "POST", f"/{token}/done/{SESSION}")
            self.assertEqual((status, json.loads(body)), (200, {"games": 1}))
            self.assertEqual(self.done, [["psx"]])
            self.assertFalse(os.path.exists(os.path.join(self.incoming, SESSION)))

        self.run_with_server(test)

    def test_refuses_a_path_out_of_the_session_or_a_bad_session(self):
        async def test(port, token):
            for path in [f"/{token}/upload/{SESSION}/..%2F..%2Fx", f"/{token}/upload/{SESSION}/a/../../x",
                         f"/{token}/upload/../x", f"/{token}/upload/{SESSION}/.hidden"]:
                self.assertEqual((await request(port, "PUT", path, b"x"))[0], 400, path)
            self.assertEqual(os.listdir(self.dir.name), [])  # nothing written, anywhere

        self.run_with_server(test)

    def test_refuses_a_file_bigger_than_the_free_space(self):
        self.free = 10

        async def test(port, token):
            self.assertEqual((await request(port, "PUT", f"/{token}/upload/{SESSION}/a.iso", b"x" * 11))[0], 507)
            self.assertFalse(os.path.exists(os.path.join(self.incoming, SESSION, "a.iso")))

        self.run_with_server(test)

    def test_a_cut_upload_leaves_no_file(self):
        async def test(port, token):
            _, writer = await asyncio.open_connection("127.0.0.1", port)
            writer.write(f"PUT /{token}/upload/{SESSION}/a.iso HTTP/1.1\r\nContent-Length: 100\r\n\r\nhalf".encode())
            await writer.drain()
            writer.close()
            await self.receiver.wait_idle()
            self.assertFalse(os.path.exists(os.path.join(self.incoming, SESSION, "a.iso")))

        self.run_with_server(test)

    def test_stop_removes_unfinished_sessions(self):
        async def test(port, token):
            self.assertEqual((await request(port, "PUT", f"/{token}/upload/{SESSION}/a.iso", b"x"))[0], 201)

        self.run_with_server(test)
        self.assertFalse(os.path.exists(os.path.join(self.incoming, SESSION)))


if __name__ == "__main__":
    unittest.main()


class PageTest(unittest.TestCase):
    def test_the_page_speaks_to_the_server_routes_in_both_languages(self):
        import receive_page

        page = receive_page.PAGE.decode()
        for needed in ['"info"', '"upload/"', '"done/"', "webkitGetAsEntry", "webkitdirectory", 'lang.startsWith("es")',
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
