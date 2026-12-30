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
        self.src = os.path.join(self.dir.name, "armcade-linux-aarch64")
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


class ReplaceTest(unittest.TestCase):
    def test_nothing_installed_or_unreadable_takes_the_bundled_one(self):
        self.assertTrue(armcade_cli.should_replace("v0.2.0", None))
        self.assertTrue(armcade_cli.should_replace("v0.2.0", "garbage"))

    def test_an_older_installed_release_is_replaced(self):
        self.assertTrue(armcade_cli.should_replace("v0.2.0", "v0.1.9"))
        self.assertTrue(armcade_cli.should_replace("v0.10.0", "v0.9.0"))

    def test_the_same_or_a_newer_one_installed_by_self_update_stays(self):
        self.assertFalse(armcade_cli.should_replace("v0.2.0", "v0.2.0"))
        self.assertFalse(armcade_cli.should_replace("v0.2.0", "v0.3.1"))

    def test_a_development_build_bundled_always_goes_in(self):
        # `pnpm push` bundles what git describe names: it replaces whatever is there, a release included.
        self.assertTrue(armcade_cli.should_replace("v0.2.0-3-gabc1234", "v0.2.0"))
        self.assertTrue(armcade_cli.should_replace("v0.2.0-dirty", "v0.3.0"))

    def test_an_unreadable_bundled_one_leaves_the_installed_one(self):
        self.assertFalse(armcade_cli.should_replace(None, "v0.2.0"))


class VersionOfTest(unittest.TestCase):
    def test_reads_the_version_or_none(self):
        with tempfile.TemporaryDirectory() as d:
            script = os.path.join(d, "armcade")
            with open(script, "w") as f:
                f.write('#!/bin/sh\necho \'{"ok":true,"data":{"version":"v0.2.0","api":1}}\'\n')
            os.chmod(script, 0o755)
            env = {"PATH": "/usr/bin:/bin"}
            self.assertEqual(asyncio.run(armcade_cli.version_of(script, env)), "v0.2.0")
            self.assertIsNone(asyncio.run(armcade_cli.version_of(os.path.join(d, "missing"), env)))


class PathsTest(unittest.TestCase):
    def test_bundled_path_per_machine(self):
        self.assertEqual(armcade_cli.bundled_path("/p", "aarch64"), "/p/bin/armcade-linux-aarch64")
        self.assertEqual(armcade_cli.bundled_path("/p", "x86_64"), "/p/bin/armcade-linux-x86_64")
        self.assertIsNone(armcade_cli.bundled_path("/p", "riscv64"))

    def test_stable_path(self):
        self.assertEqual(armcade_cli.stable_path("/home/armada"), "/home/armada/.local/share/armcade/bin/armcade")


class EnvironmentTest(unittest.TestCase):
    def test_drops_decky_libraries_and_sets_user_dirs(self):
        env = armcade_cli.environment(
            {"PATH": "/usr/bin", "LD_LIBRARY_PATH": "/decky", "LD_PRELOAD": "x.so", "HOME": "/root"},
            "/home/armada", 1000)
        self.assertEqual(env, {"PATH": "/usr/bin", "HOME": "/home/armada", "XDG_RUNTIME_DIR": "/run/user/1000"})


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

    def test_reads_an_envelope_longer_than_asyncios_default_line(self):
        with tempfile.TemporaryDirectory() as d:
            script = os.path.join(d, "armcade")
            with open(script, "w") as f:
                f.write('#!/bin/sh\nprintf \'{"ok":true,"data":{"text":"%s"}}\\n\' "$(head -c 1000000 /dev/zero | tr \'\\0\' x)"\n')
            os.chmod(script, 0o755)
            result = asyncio.run(armcade_cli.run(script, ["version"], {"PATH": "/usr/bin:/bin"}))
        self.assertTrue(result.get("ok"), result)
        self.assertEqual(len(result["data"]["text"]), 1000000)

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

    def run_script(self, body, on_item=None):
        with tempfile.TemporaryDirectory() as d:
            script = os.path.join(d, "armcade")
            with open(script, "w") as f:
                f.write("#!/bin/sh\n" + body)
            os.chmod(script, 0o755)
            return asyncio.run(armcade_cli.run(script, ["games", "list"], {}, on_item=on_item))

    def test_items_come_one_by_one_and_with_the_envelope(self):
        seen = []

        async def on_item(msg):
            seen.append(msg)

        result = self.run_script(
            "echo '{\"path\":\"/a\"}'\necho '{\"type\":\"progress\",\"progress\":0.5}'\n"
            "echo '{\"path\":\"/b\"}'\necho '{\"ok\":true,\"data\":{\"count\":2}}'\n",
            on_item,
        )
        self.assertEqual(seen, [{"path": "/a"}, {"path": "/b"}])
        self.assertEqual(result, {"ok": True, "data": {"count": 2, "items": [{"path": "/a"}, {"path": "/b"}]}})

    def test_an_error_after_items_is_the_result(self):
        result = self.run_script(
            "echo '{\"path\":\"/a\"}'\necho '{\"ok\":false,\"error\":{\"code\":\"io_failed\"}}'\nexit 1\n"
        )
        self.assertEqual(result, {"ok": False, "error": {"code": "io_failed"}})

    def test_no_envelope_is_cli_failed(self):
        result = self.run_script("echo panic\necho goroutine 1 >&2\nexit 2\n")
        self.assertEqual(result["error"]["code"], "cli_failed")
        self.assertEqual(result["error"]["params"], {"exit": 2, "stderr": "goroutine 1"})

    def test_passes_stdin(self):
        with tempfile.TemporaryDirectory() as d:
            script = os.path.join(d, "armcade")
            with open(script, "w") as f:
                f.write('#!/bin/sh\nread secret\nprintf \'{"ok":true,"data":{"secret":"%s"}}\\n\' "$secret"\n')
            os.chmod(script, 0o755)
            result = asyncio.run(armcade_cli.run(script, ["ra", "login"], {"PATH": "/usr/bin:/bin"}, stdin=b"hunter2\n"))
        self.assertEqual(result, {"ok": True, "data": {"secret": "hunter2"}})

    def test_a_job_can_be_stopped_while_it_runs(self):
        cancelled = '{"ok":false,"error":{"code":"cancelled","params":{},"message":"cancelled"}}'
        with tempfile.TemporaryDirectory() as d:
            script = os.path.join(d, "armcade")
            with open(script, "w") as f:
                f.write(
                    "#!/bin/sh\n"
                    f"trap 'echo '\\''{cancelled}'\\''; kill $!; exit 1' TERM\n"
                    'echo \'{"type":"progress","step":"copy","item":"a","progress":0.1}\'\n'
                    "sleep 30 >/dev/null 2>&1 &\nwait\n"
                )
            os.chmod(script, 0o755)
            running = {}

            async def stop_on_progress(_msg):
                self.assertTrue(armcade_cli.cancel(running["job"]))

            result = asyncio.run(
                armcade_cli.run(
                    script, ["games", "copy"], {"PATH": "/usr/bin:/bin"}, stop_on_progress,
                    started=lambda proc: running.update(job=proc),
                )
            )
        self.assertEqual(result["error"]["code"], "cancelled")
        self.assertFalse(armcade_cli.cancel(running["job"]))  # already over: nothing to stop


class JobsTest(unittest.TestCase):
    def test_file_jobs_run_one_at_a_time(self):
        async def scenario():
            jobs = armcade_cli.Jobs()
            order = []

            async def work(name):
                order.append(f"{name} starts")
                await asyncio.sleep(0)
                order.append(f"{name} ends")
                return {"ok": True, "data": {}}

            await asyncio.gather(jobs.in_turn("a", lambda: work("a")), jobs.in_turn("b", lambda: work("b")))
            return order

        self.assertEqual(asyncio.run(scenario()), ["a starts", "a ends", "b starts", "b ends"])

    def test_a_job_cancelled_while_it_waits_never_runs(self):
        async def scenario():
            jobs = armcade_cli.Jobs()
            ran = []
            release = asyncio.Event()

            async def first():
                await release.wait()
                return {"ok": True, "data": {}}

            async def second():
                ran.append("second")
                return {"ok": True, "data": {}}

            a = asyncio.ensure_future(jobs.in_turn("a", first))
            b = asyncio.ensure_future(jobs.in_turn("b", second))
            await asyncio.sleep(0)
            self.assertTrue(jobs.cancel("b"))
            release.set()
            await a
            return await b, ran

        result, ran = asyncio.run(scenario())
        self.assertEqual(result["error"]["code"], "cancelled")
        self.assertEqual(ran, [])

    def test_cancelling_a_job_that_is_not_there_does_nothing(self):
        jobs = armcade_cli.Jobs()
        self.assertFalse(jobs.cancel("gone"))
        self.assertEqual(jobs.waiting, set())
        self.assertEqual(jobs.dropped, set())

    def test_a_job_cancelled_before_its_process_is_there_is_stopped_as_soon_as_it_is(self):
        class Proc:
            returncode = None
            signals: list = []

            def send_signal(self, sig):
                self.signals.append(sig)

            def terminate(self):
                self.signals.append("terminate")

        jobs = armcade_cli.Jobs()
        self.assertFalse(jobs.cancelled("a"))
        jobs.starting_job("a")
        self.assertTrue(jobs.cancel("a"))
        self.assertTrue(jobs.cancelled("a"))  # it need not start at all
        proc = Proc()
        jobs.started("a")(proc)
        self.assertEqual(len(proc.signals), 1)
        jobs.finished("a")
        self.assertEqual((jobs.starting, jobs.dropped, jobs.stopped, jobs.procs), (set(), set(), set(), {}))
        self.assertFalse(jobs.cancelled("a"))

    def test_a_running_job_asked_to_stop_is_known_as_cancelled_until_it_ends(self):
        class Proc:
            returncode = None

            def terminate(self):
                pass

        jobs = armcade_cli.Jobs()
        jobs.started("a")(Proc())
        self.assertFalse(jobs.cancelled("a"))
        self.assertTrue(jobs.cancel("a"))
        self.assertTrue(jobs.cancelled("a"))  # an armcade stopped before it answers is then no failure
        jobs.finished("a")
        self.assertFalse(jobs.cancelled("a"))

    def test_a_job_stopped_before_it_answers_was_cancelled_and_any_answer_stays(self):
        class Proc:
            returncode = None

            def terminate(self):
                pass

        jobs = armcade_cli.Jobs()
        killed = armcade_cli.error("cli_failed", {"exit": -15, "stderr": ""}, "no answer")
        failed = armcade_cli.error("disk_low", {"path": "/home"}, "no room")
        done = {"ok": True, "data": {}}
        self.assertEqual(jobs.outcome("a", killed), killed)  # nobody asked it to stop: a crash
        jobs.started("a")(Proc())
        jobs.cancel("a")
        self.assertEqual(jobs.outcome("a", killed)["error"]["code"], "cancelled")
        self.assertEqual(jobs.outcome("a", failed), failed)
        self.assertEqual(jobs.outcome("a", done), done)
        self.assertEqual(jobs.outcome(None, killed), killed)

    def test_unloading_stops_a_job_whose_process_is_not_there_yet(self):
        jobs = armcade_cli.Jobs()
        jobs.starting_job("a")
        jobs.cancel_all()
        self.assertTrue(jobs.cancelled("a"))


    def test_a_jobs_events_are_numbered_and_its_last_kept_until_it_ends(self):
        jobs = armcade_cli.Jobs()
        self.assertIsNone(jobs.last("a"))
        self.assertEqual(jobs.event("a", {"step": "tools", "progress": 0}), {"step": "tools", "progress": 0, "seq": 1})
        self.assertEqual(jobs.event("b", {"step": "copy", "progress": 0.5})["seq"], 1)
        self.assertEqual(jobs.event("a", {"step": "shaders", "progress": 0.4})["seq"], 2)
        self.assertEqual(jobs.last("a"), {"step": "shaders", "progress": 0.4, "seq": 2})
        jobs.finished("a")
        self.assertIsNone(jobs.last("a"))
        self.assertEqual(jobs.last("b")["seq"], 1)


class RemoveArgsTest(unittest.TestCase):
    def test_flags_are_sent_only_when_asked_for(self):
        self.assertEqual(armcade_cli.remove_args("/r/a.nup", False, False), ["games", "remove", "/r/a.nup"])
        self.assertEqual(
            armcade_cli.remove_args("/r/a.nup", True, True),
            ["games", "remove", "/r/a.nup", "--extras", "--keep-generated"],
        )


class PreparationTest(unittest.TestCase):
    PREPARED = {"ok": True, "data": {"path": "/r/a.nup", "emulator": "banana-native", "pack": "/packs/a"}}

    def test_an_end_the_frontend_showed_is_not_told_again(self):
        async def scenario():
            preparation = armcade_cli.Preparation()

            async def work():
                return self.PREPARED

            await preparation.run("job-1", "/r/a.nup", "banana-native", work)
            preparation.told("job-2")  # not this one's
            still = preparation.current is not None
            preparation.told("job-1")
            return still, preparation.state(lambda job: None)

        self.assertEqual(asyncio.run(scenario()), (True, None))

    def test_one_at_a_time_and_its_state_while_it_runs(self):
        async def scenario():
            preparation = armcade_cli.Preparation()
            release = asyncio.Event()
            last = {"job-1": {"step": "shaders", "progress": 0.4, "seq": 3}}

            async def work():
                await release.wait()
                return self.PREPARED

            self.assertIsNone(preparation.state(last.get))
            first = asyncio.ensure_future(preparation.run("job-1", "/r/a.nup", "banana-native", work))
            await asyncio.sleep(0)
            busy = await preparation.run("job-2", "/r/b.nup", "banana-native", work)
            running = preparation.state(last.get)
            waiting = asyncio.ensure_future(preparation.wait("job-1"))
            other = await preparation.wait("job-2")
            release.set()
            return busy, running, await first, await waiting, other

        busy, running, first, waited, other = asyncio.run(scenario())
        self.assertEqual(busy["error"]["code"], "prepare_busy")
        self.assertEqual(
            running,
            {
                "job": "job-1",
                "path": "/r/a.nup",
                "build": "banana-native",  # what a frontend that did not start it cannot know otherwise
                "event": {"step": "shaders", "progress": 0.4, "seq": 3},
                "result": None,
            },
        )
        self.assertEqual(first, self.PREPARED)
        self.assertEqual(waited, self.PREPARED)  # a frontend that did not start it gets the same result
        self.assertIsNone(other)

    def test_how_it_ended_is_told_until_shown_and_another_can_start(self):
        async def scenario():
            preparation = armcade_cli.Preparation()
            failed = armcade_cli.error("prepare_failed", {"log": "/logs/a.log"}, "failed")

            async def fail():
                return failed

            async def work():
                return self.PREPARED

            await preparation.run("job-1", "/r/a.nup", "banana-native", fail)
            told = preparation.state(lambda job: None)
            asked_again = preparation.state(lambda job: None)  # two pages may ask at once: neither takes it away
            waited = await preparation.wait("job-1")
            preparation.told("job-1")
            shown = preparation.state(lambda job: None)
            second = await preparation.run("job-2", "/r/a.nup", "banana-native", work)
            return failed, told, asked_again, waited, shown, second

        failed, told, asked_again, waited, shown, second = asyncio.run(scenario())
        self.assertEqual(
            told, {"job": "job-1", "path": "/r/a.nup", "build": "banana-native", "event": None, "result": failed}
        )
        self.assertEqual(asked_again, told)
        self.assertEqual(waited, failed)
        self.assertIsNone(shown)
        self.assertEqual(second, self.PREPARED)

    def test_an_end_nobody_showed_does_not_stop_the_next(self):
        async def scenario():
            preparation = armcade_cli.Preparation()

            async def work():
                return self.PREPARED

            await preparation.run("job-1", "/r/a.nup", "banana-native", work)
            return await preparation.run("job-2", "/r/b.nup", "banana-native", work), preparation.state(lambda job: None)["job"]

        self.assertEqual(asyncio.run(scenario()), (self.PREPARED, "job-2"))

    def test_work_that_raises_still_ends_the_preparation(self):
        async def scenario():
            preparation = armcade_cli.Preparation()

            async def work():
                raise OSError("gone")

            with self.assertRaises(OSError):
                await preparation.run("job-1", "/r/a.nup", "banana-native", work)
            return preparation.state(lambda job: None)

        self.assertEqual(asyncio.run(scenario())["result"]["error"]["code"], "internal")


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


class RootsTest(unittest.TestCase):
    MOUNTINFO = (
        "30 1 8:20 / /var/home rw,relatime shared:1 - btrfs /dev/sda20 rw\n"
        "90 30 179:1 / /run/media/armada/SANDISK rw,nosuid shared:2 - ext4 /dev/mmcblk0p1 rw\n"
        "91 30 8:33 / /run/media/armada/My\\040Disk ro,nosuid shared:3 - exfat /dev/sdi1 ro\n"
        "92 30 8:34 / /run/media/armada/SANDISK/nested rw - ext4 /dev/sdi2 rw\n"
        "93 30 8:35 / /run/media/other/USB rw - ext4 /dev/sdi3 rw\n"
    )

    def test_mount_points_unescapes_spaces(self):
        points = armcade_cli.mount_points(self.MOUNTINFO)
        self.assertIn("/run/media/armada/My Disk", points)
        self.assertIn("/var/home", points)

    def test_home_then_the_users_writable_disks(self):
        usage = {"/home/armada": (100, 40), "/run/media/armada/SANDISK": (1000, 800)}
        roots = armcade_cli.roots(
            "/home/armada",
            "/run/media/armada",
            armcade_cli.mount_points(self.MOUNTINFO),
            usage=lambda p: usage[p],
            writable=lambda p: p != "/run/media/armada/My Disk",
        )
        self.assertEqual(
            roots,
            [
                {"path": "/home/armada", "name": "", "removable": False, "total": 100, "free": 40},
                {"path": "/run/media/armada/SANDISK", "name": "SANDISK", "removable": True, "total": 1000, "free": 800},
            ],
        )

    def test_a_disk_that_cannot_be_measured_is_left_out(self):
        def usage(path):
            if path != "/home/armada":
                raise OSError("gone")
            return (100, 40)

        roots = armcade_cli.roots(
            "/home/armada", "/run/media/armada", ["/run/media/armada/SANDISK"], usage=usage, writable=lambda p: True
        )
        self.assertEqual([r["path"] for r in roots], ["/home/armada"])


class BatchesTest(unittest.TestCase):
    def test_a_batch_goes_when_full_or_late_and_the_rest_on_flush(self):
        sent, now = [], [0.0]

        async def send(batch):
            sent.append([i["n"] for i in batch])

        async def go():
            batches = armcade_cli.Batches(send, size=2, seconds=1, clock=lambda: now[0])
            for n in range(3):
                await batches.add({"n": n})
            now[0] = 2.0
            await batches.add({"n": 3})
            await batches.add({"n": 4})
            await batches.flush()
            await batches.flush()

        asyncio.run(go())
        self.assertEqual(sent, [[0, 1], [2, 3], [4]])


class ListPathsTest(unittest.TestCase):
    def run_with(self, paths, answer, at_once=500):
        calls = []

        async def cli(*args):
            calls.append(args)
            return answer(args)

        return asyncio.run(armcade_cli.list_paths(cli, paths, ["--long"], at_once)), calls

    def test_paths_go_in_chunks_and_items_keep_their_order(self):
        def listed(args):
            return {"ok": True, "data": {"count": 1, "items": [{"path": p} for p in args[2:-1]]}}

        result, calls = self.run_with(["a", "b", "c"], listed, at_once=2)
        self.assertEqual(calls, [("games", "list", "a", "b", "--long"), ("games", "list", "c", "--long")])
        self.assertEqual(result, {"ok": True, "data": {"count": 3, "items": [{"path": p} for p in "abc"]}})

    def test_the_command_is_a_parameter(self):
        calls = []

        async def cli(*args):
            calls.append(args)
            return {"ok": True, "data": {"count": 0}}

        flags = ["--recursive=false"]
        asyncio.run(armcade_cli.list_paths(cli, ["a", "b"], flags, command=("retroachievements", "list")))
        self.assertEqual(calls, [("retroachievements", "list", "a", "b", "--recursive=false")])

    def test_an_error_stops_the_listing(self):
        failed = {"ok": False, "error": {"code": "cli_failed", "params": {}, "message": ""}}
        result, calls = self.run_with(["a", "b"], lambda _: failed, at_once=1)
        self.assertEqual((result, len(calls)), (failed, 1))

    def test_no_paths_run_nothing(self):
        result, calls = self.run_with([], lambda _: None)
        self.assertEqual((result["data"], calls), ({"count": 0, "items": []}, []))


class IconDataTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.root = os.path.join(self.dir.name, "armcade")
        os.makedirs(os.path.join(self.root, "emulators", "eden"))

    def tearDown(self):
        self.dir.cleanup()

    def write(self, name: str, content: bytes, inside: bool = True) -> str:
        path = os.path.join(self.root, "emulators", "eden", name) if inside else os.path.join(self.dir.name, name)
        with open(path, "wb") as f:
            f.write(content)
        return path

    def test_images_are_typed_by_their_content(self):
        png = armcade_cli.icon_data(self.write(".DirIcon", b"\x89PNG\r\n..."), [self.root])
        self.assertTrue(png.startswith("data:image/png;base64,"))
        svg = armcade_cli.icon_data(self.write("eden", b'<?xml version="1.0"?><svg/>'), [self.root])
        self.assertTrue(svg.startswith("data:image/svg+xml;base64,"))

    def test_only_images_inside_its_roots(self):
        self.assertIsNone(armcade_cli.icon_data(self.write("notes.txt", b"hello"), [self.root]))
        self.assertIsNone(armcade_cli.icon_data(self.write("out.png", b"\x89PNG", inside=False), [self.root]))
        self.assertIsNone(armcade_cli.icon_data(os.path.join(self.root, "missing.png"), [self.root]))
        link = os.path.join(self.root, "emulators", "eden", "link.png")
        os.symlink(self.write("secret.png", b"\x89PNG", inside=False), link)
        self.assertIsNone(armcade_cli.icon_data(link, [self.root]))

    def test_images_inside_any_root(self):
        flatpaks = os.path.join(self.dir.name, "flatpak", "app")
        os.makedirs(flatpaks)
        icon = os.path.join(flatpaks, "dolphin.svg")
        with open(icon, "wb") as f:
            f.write(b"<svg/>")
        self.assertTrue(armcade_cli.icon_data(icon, [self.root, flatpaks]).startswith("data:image/svg+xml;"))
        self.assertIsNone(armcade_cli.icon_data(icon, [self.root]))
        self.assertIsNone(armcade_cli.icon_data(icon, []))

    def test_icon_roots_are_armcades_data_and_the_flatpak_installations(self):
        self.assertEqual(
            armcade_cli.icon_roots("/home/deck"),
            ["/home/deck/.local/share/armcade", "/home/deck/.local/share/flatpak/app", "/var/lib/flatpak/app"],
        )


if __name__ == "__main__":
    unittest.main()
