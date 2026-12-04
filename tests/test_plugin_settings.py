import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "py_modules"))

import plugin_settings  # noqa: E402


class PluginSettingsTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.path = os.path.join(self.dir.name, "settings", "settings.json")

    def test_nothing_saved_yet(self):
        self.assertEqual(plugin_settings.load(self.path), {})

    def test_what_is_saved_is_loaded(self):
        settings = {"platform_collections": False, "collections": {"gc": "uc-1"}}
        plugin_settings.save(self.path, settings)
        self.assertEqual(plugin_settings.load(self.path), settings)

    def test_saving_replaces_the_file_and_leaves_no_other(self):
        plugin_settings.save(self.path, {"a": 1})
        plugin_settings.save(self.path, {"b": 2})
        self.assertEqual(plugin_settings.load(self.path), {"b": 2})
        self.assertEqual(os.listdir(os.path.dirname(self.path)), ["settings.json"])

    def test_a_file_that_is_not_a_json_object_holds_no_settings(self):
        os.makedirs(os.path.dirname(self.path))
        for content in ("{cut short", "[1, 2]"):
            with open(self.path, "w") as f:
                f.write(content)
            self.assertEqual(plugin_settings.load(self.path), {})


if __name__ == "__main__":
    unittest.main()
