import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "py_modules"))

import storage  # noqa: E402

EFI = "c12a7328-f81f-11d2-ba4b-00a0c93ec93b"


def device(path, **fields):
    base = {"pkname": None, "size": 0, "fstype": None, "label": None, "mountpoint": None, "tran": None,
            "hotplug": False, "parttype": None, "type": "part"}
    return {**base, "path": path, **fields}


LSBLK = {"blockdevices": [
    device("/dev/sda", type="disk"),
    device("/dev/sda20", pkname="sda", fstype="btrfs", label="root", mountpoint="/var/home"),
    device("/dev/sdi", type="disk", tran="usb", hotplug=True),
    device("/dev/sdi1", pkname="sdi", fstype="vfat", label="EFI", hotplug=True, parttype=EFI),
    device("/dev/sdi2", pkname="sdi", fstype="exfat", label="WD", hotplug=True, size=999),
    device("/dev/sdj", type="disk", tran="usb", hotplug=True, fstype="ext4"),
    device("/dev/mmcblk0", type="disk", tran="mmc", hotplug=True),
    device("/dev/mmcblk0p1", pkname="mmcblk0", fstype="ext4", label="SANDISK", tran="mmc", hotplug=True,
           mountpoint="/run/media/armada/SANDISK"),
]}


class VolumesTest(unittest.TestCase):
    def test_removable_file_systems_only(self):
        found = storage.volumes(LSBLK, usage=lambda path: (10, 4), writable=lambda path: True)
        self.assertEqual([v["device"] for v in found], ["/dev/sdi2", "/dev/sdj", "/dev/mmcblk0p1"])

    def test_a_volume_not_mounted(self):
        wd = storage.volumes(LSBLK)[0]
        self.assertEqual(wd, {"device": "/dev/sdi2", "disk": "/dev/sdi", "name": "WD", "fstype": "exfat",
                              "size": 999, "usb": True, "path": None, "free": None, "writable": False})

    def test_a_mounted_volume_has_its_free_space(self):
        sd = storage.volumes(LSBLK, usage=lambda path: (10, 4), writable=lambda path: True)[2]
        self.assertEqual((sd["path"], sd["free"], sd["writable"], sd["usb"], sd["disk"]),
                         ("/run/media/armada/SANDISK", 4, True, False, "/dev/mmcblk0"))

    def test_a_volume_without_a_label_is_named_by_its_device(self):
        self.assertEqual(storage.volumes(LSBLK)[1]["name"], "sdj")

    def test_a_mounted_volume_that_cannot_be_measured(self):
        def usage(path):
            raise OSError("gone")
        sd = storage.volumes(LSBLK, usage=usage)[2]
        self.assertEqual((sd["path"], sd["free"]), ("/run/media/armada/SANDISK", None))


class CommandsTest(unittest.TestCase):
    def test_a_usb_disk_is_mounted_read_only(self):
        self.assertEqual(storage.mount_command({"device": "/dev/sdi2", "usb": True})[-5:],
                         ["mount", "--no-user-interaction", "-b", "/dev/sdi2", "--options=ro"])

    def test_a_card_is_mounted_as_the_system_would(self):
        self.assertEqual(storage.mount_command({"device": "/dev/mmcblk0p1", "usb": False})[-4:],
                         ["mount", "--no-user-interaction", "-b", "/dev/mmcblk0p1"])

    def test_commands_run_in_the_users_own_systemd(self):
        # polkit lets the active session mount; a plugin backend is in no session, the user's systemd counts as it.
        self.assertEqual(storage.mount_command({"device": "/dev/sdi2", "usb": True})[:2], ["systemd-run", "--user"])

    def test_eject_unmounts_then_powers_a_usb_disk_off(self):
        wd = {"device": "/dev/sdi2", "disk": "/dev/sdi", "usb": True, "path": "/run/media/armada/WD"}
        self.assertEqual([c[-4:] for c in storage.eject_commands(wd)],
                         [["unmount", "--no-user-interaction", "-b", "/dev/sdi2"],
                          ["power-off", "--no-user-interaction", "-b", "/dev/sdi"]])

    def test_eject_of_a_card_only_unmounts(self):
        sd = {"device": "/dev/mmcblk0p1", "disk": "/dev/mmcblk0", "usb": False, "path": "/run/media/armada/SD"}
        self.assertEqual([c[-4] for c in storage.eject_commands(sd)], ["unmount"])

    def test_eject_of_a_usb_disk_not_mounted_only_powers_off(self):
        wd = {"device": "/dev/sdi2", "disk": "/dev/sdi", "usb": True, "path": None}
        self.assertEqual([c[-4] for c in storage.eject_commands(wd)], ["power-off"])

    def test_failures(self):
        busy = storage.failure("/dev/sdi2", "Error unmounting /dev/sdi2: target is busy")
        self.assertEqual(busy["error"]["code"], "volume_busy")
        other = storage.failure("/dev/sdi2", "Error mounting: wrong fs type\n")
        self.assertEqual((other["error"]["code"], other["error"]["params"]),
                         ("volume_failed", {"device": "/dev/sdi2", "detail": "Error mounting: wrong fs type"}))


class BrowseTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = os.path.realpath(self.tmp.name)
        for name in ("b", "A", ".hidden"):
            os.mkdir(os.path.join(self.root, name))
        for name in ("z.iso", "c.bin", ".dot"):
            open(os.path.join(self.root, name), "w").close()

    def test_folders_by_name_without_hidden_ones(self):
        data = storage.browse(self.root, files=False)["data"]
        self.assertEqual((data["path"], data["parent"]), (self.root, os.path.dirname(self.root)))
        self.assertEqual([(e["name"], e["dir"]) for e in data["entries"]], [("A", True), ("b", True)])
        self.assertEqual(data["entries"][0]["path"], os.path.join(self.root, "A"))

    def test_files_after_folders_when_asked(self):
        names = [e["name"] for e in storage.browse(self.root, files=True)["data"]["entries"]]
        self.assertEqual(names, ["A", "b", "c.bin", "z.iso"])

    def test_links_are_resolved(self):
        os.symlink(os.path.join(self.root, "A"), os.path.join(self.root, "link"))
        self.assertEqual(storage.browse(os.path.join(self.root, "link"), files=False)["data"]["path"],
                         os.path.join(self.root, "A"))

    def test_the_top_folder_has_no_parent(self):
        self.assertIsNone(storage.browse("/", files=False)["data"]["parent"])

    def test_a_folder_that_cannot_be_read(self):
        result = storage.browse(os.path.join(self.root, "missing"), files=False)
        self.assertEqual(result["error"]["code"], "not_found")


if __name__ == "__main__":
    unittest.main()
