import asyncio
import os
import sys
import unittest
from unittest import mock

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path[:0] = [ROOT, os.path.join(ROOT, "py_modules")]

# Decky gives this module to the plugin it runs.
with mock.patch.dict(sys.modules, {"decky": mock.MagicMock()}):
    import main  # noqa: E402


class ConfigCommandsTest(unittest.TestCase):
    """Each level goes to the CLI by its own flag: a value set at another one changes other games."""

    def args(self, method, *args):
        plugin = main.Plugin()
        plugin._cli = mock.AsyncMock(return_value={"ok": True})
        asyncio.run(getattr(plugin, method)(*args))
        return list(plugin._cli.await_args.args)

    def test_each_level_has_its_flag(self):
        levels = {
            (None, None, None): [],
            ("wii", None, None): ["--system", "wii"],
            (None, "/roms/a.gbc", None): ["--game", "/roms/a.gbc"],
            (None, None, "snes9x"): ["--core", "snes9x"],
        }
        for level, flags in levels.items():
            with self.subTest(level=level):
                to = ["--emulator", "e", *flags]
                self.assertEqual(self.args("config_specs", "e", *level), ["config", "specs", *to])
                self.assertEqual(self.args("config_set", "e", "k", "v", *level), ["config", "set", "k", "v", *to])
                self.assertEqual(self.args("config_unset", "e", "k", *level), ["config", "unset", "k", *to])

    def test_options_of_a_game_and_of_a_core(self):
        to = ["config", "options", "k", "--emulator", "e"]
        self.assertEqual(self.args("config_options", "e", "k", "/roms/a.gbc", None), [*to, "--game", "/roms/a.gbc"])
        self.assertEqual(self.args("config_options", "e", "k", None, "snes9x"), [*to, "--core", "snes9x"])

    def test_system_files_of_a_core_and_of_one_of_its_systems(self):
        to = ["emulators", "files", "list", "e"]
        self.assertEqual(self.args("emulators_files_list", "e"), to)
        self.assertEqual(self.args("emulators_files_list", "e", "gpgx"), [*to, "--core", "gpgx"])
        of_system = [*to, "--core", "gpgx", "--system", "segacd"]
        self.assertEqual(self.args("emulators_files_list", "e", "gpgx", "segacd"), of_system)
        # The CLI refuses a system with no core.
        self.assertEqual(self.args("emulators_files_list", "e", None, "wii"), to)


if __name__ == "__main__":
    unittest.main()
