import hashlib
import pathlib
import tempfile
import unittest
from unittest.mock import patch

from tools import install_langcloze_voice as installer


class TestInstallLangclozeVoice(unittest.TestCase):
    def fixture(self, root):
        src = root / "source"
        src.mkdir()
        media = root / "collection.media"
        media.mkdir()
        assets = []
        for i, contents in enumerate([b"asset-one", b"asset-two"]):
            relative = f"asset-{i}"
            (src / relative).write_bytes(contents)
            assets.append((relative, f"_voice-{i}", len(contents), hashlib.sha256(contents).hexdigest()))
        return src, media, tuple(assets)

    def test_hash_verify_install_and_reuse(self):
        with tempfile.TemporaryDirectory() as temp:
            src, media, assets = self.fixture(pathlib.Path(temp))
            with patch.object(installer, "ASSETS", assets), patch.object(installer.urllib.request, "urlopen",
                                                                          side_effect=AssertionError("network")):
                installer.install(media, src)
                for relative, name, size, sha in assets:
                    self.assertTrue(installer.verified(media / name, size, sha))
                    (src / relative).unlink()
                # Already verified assets are reused without source/network.
                installer.install(media, src)

    def test_failed_second_asset_does_not_publish_first(self):
        with tempfile.TemporaryDirectory() as temp:
            src, media, assets = self.fixture(pathlib.Path(temp))
            dest = media / assets[0][1]
            dest.write_bytes(b"existing")
            (src / assets[1][0]).write_bytes(b"wrong-two")
            with patch.object(installer, "ASSETS", assets), self.assertRaises(ValueError):
                installer.install(media, src)
            self.assertEqual(dest.read_bytes(), b"existing")
            self.assertFalse((media / assets[1][1]).exists())
            self.assertEqual(list(media.iterdir()), [dest])

    def test_no_default_or_creation(self):
        with tempfile.TemporaryDirectory() as temp:
            with self.assertRaises(FileNotFoundError):
                installer.install(pathlib.Path(temp) / "missing")


if __name__ == "__main__":
    unittest.main()
