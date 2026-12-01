import asyncio
import os
import stat
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "py_modules"))

import armcade_cli  # noqa: E402


class InstallTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.src = os.path.join(self.dir.name, "armcade-linux-arm64")
        self.dst = os.path.join(self.dir.name, "share", "bin", "armcade")
        with open(self.src, "wb") as f:
            f.write(b"v1")

    def tearDown(self):
        self.dir.cleanup()

    def test_copies_executable_when_missing(self):
        self.assertTrue(armcade_cli.install(self.src, self.dst))
        with open(self.dst, "rb") as f:
            self.assertEqual(f.read(), b"v1")
        self.assertEqual(stat.S_IMODE(os.stat(self.dst).st_mode), 0o755)

    def test_leaves_same_content_alone(self):
        armcade_cli.install(self.src, self.dst)
        self.assertFalse(armcade_cli.install(self.src, self.dst))

    def test_replaces_other_content_with_a_new_file(self):
        armcade_cli.install(self.src, self.dst)
        old_inode = os.stat(self.dst).st_ino
        with open(self.src, "wb") as f:
            f.write(b"v2")
        self.assertTrue(armcade_cli.install(self.src, self.dst))
        with open(self.dst, "rb") as f:
            self.assertEqual(f.read(), b"v2")
        self.assertNotEqual(os.stat(self.dst).st_ino, old_inode)  # a running game keeps the old inode
        self.assertEqual(os.listdir(os.path.dirname(self.dst)), ["armcade"])


class PathsTest(unittest.TestCase):
    def test_bundled_path_per_machine(self):
        self.assertEqual(armcade_cli.bundled_path("/p", "aarch64"), "/p/bin/armcade-linux-arm64")
        self.assertEqual(armcade_cli.bundled_path("/p", "x86_64"), "/p/bin/armcade-linux-amd64")
        self.assertIsNone(armcade_cli.bundled_path("/p", "riscv64"))

    def test_stable_path(self):
        self.assertEqual(armcade_cli.stable_path("/home/armada"), "/home/armada/.local/share/armcade/bin/armcade")


class EnvironmentTest(unittest.TestCase):
    def test_drops_decky_libraries_and_sets_user_dirs(self):
        env = armcade_cli.environment(
            {"PATH": "/usr/bin", "LD_LIBRARY_PATH": "/decky", "LD_PRELOAD": "x.so", "HOME": "/root"},
            "/home/armada", 1000)
        self.assertEqual(env, {"PATH": "/usr/bin", "HOME": "/home/armada", "XDG_RUNTIME_DIR": "/run/user/1000"})


class EnvelopeTest(unittest.TestCase):
    def test_takes_the_last_line_after_progress(self):
        out = b'{"type":"progress","step":"download","progress":0.5}\n{"ok":true,"data":{"a":1}}\n'
        self.assertEqual(armcade_cli.envelope(out, b"", 0), {"ok": True, "data": {"a": 1}})

    def test_passes_cli_errors_through(self):
        out = b'{"ok":false,"error":{"code":"game_missing","params":{"path":"/x"},"message":"m"}}\n'
        self.assertEqual(armcade_cli.envelope(out, b"", 1)["error"]["code"], "game_missing")

    def test_no_envelope_is_cli_failed(self):
        result = armcade_cli.envelope(b"panic\n", b"goroutine 1\n", 2)
        self.assertEqual(result["error"]["code"], "cli_failed")
        self.assertEqual(result["error"]["params"], {"exit": 2, "stderr": "goroutine 1"})


class RunTest(unittest.TestCase):
    def test_missing_binary_is_cli_missing(self):
        result = asyncio.run(armcade_cli.run("/nonexistent/armcade", ["version"], {}))
        self.assertEqual(result["error"]["code"], "cli_missing")

    def test_runs_with_json_flag(self):
        with tempfile.TemporaryDirectory() as d:
            script = os.path.join(d, "armcade")
            with open(script, "w") as f:
                f.write('#!/bin/sh\nprintf \'{"ok":true,"data":{"args":"%s"}}\\n\' "$*"\n')
            os.chmod(script, 0o755)
            result = asyncio.run(armcade_cli.run(script, ["version"], {"PATH": "/usr/bin:/bin"}))
        self.assertEqual(result, {"ok": True, "data": {"args": "version --json"}})

    def test_relays_progress_lines_before_the_envelope(self):
        with tempfile.TemporaryDirectory() as d:
            script = os.path.join(d, "armcade")
            with open(script, "w") as f:
                f.write("#!/bin/sh\n"
                        "echo '{\"type\":\"progress\",\"step\":\"download\",\"item\":\"eden\",\"progress\":0.5}'\n"
                        "echo 'not json'\n"
                        "echo '{\"ok\":true,\"data\":{}}'\n")
            os.chmod(script, 0o755)
            seen = []

            async def on_progress(msg):
                seen.append(msg)

            result = asyncio.run(armcade_cli.run(script, ["emulators", "install", "eden"], {}, on_progress))
        self.assertEqual(result, {"ok": True, "data": {}})
        self.assertEqual(seen, [{"type": "progress", "step": "download", "item": "eden", "progress": 0.5}])

    def test_passes_stdin(self):
        with tempfile.TemporaryDirectory() as d:
            script = os.path.join(d, "armcade")
            with open(script, "w") as f:
                f.write('#!/bin/sh\nread secret\nprintf \'{"ok":true,"data":{"secret":"%s"}}\\n\' "$secret"\n')
            os.chmod(script, 0o755)
            result = asyncio.run(armcade_cli.run(script, ["ra", "login"], {"PATH": "/usr/bin:/bin"}, stdin=b"hunter2\n"))
        self.assertEqual(result, {"ok": True, "data": {"secret": "hunter2"}})


class MountsTest(unittest.TestCase):
    def test_mount_root(self):
        self.assertEqual(armcade_cli.mount_root("/run/media/armada/SANDISK/ROMs/gc/a.rvz"), "/run/media/armada/SANDISK")
        self.assertIsNone(armcade_cli.mount_root("/home/armada/ROMs/a.rvz"))
        self.assertIsNone(armcade_cli.mount_root("/run/media/armada"))

    def test_only_paths_on_unmounted_disks(self):
        mounted = {"/run/media/armada/SANDISK"}
        paths = ["/run/media/armada/SANDISK/a.rvz", "/run/media/armada/WD/b.iso", "/home/armada/c.iso"]
        absent = armcade_cli.absent_mounts(paths, mounted.__contains__)
        self.assertEqual(absent, {"/run/media/armada/WD/b.iso": "/run/media/armada/WD"})


if __name__ == "__main__":
    unittest.main()
