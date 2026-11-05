import importlib.util
import pathlib
import unittest


ROOT = pathlib.Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "tools" / "backfill_wave_fields.py"
SPEC = importlib.util.spec_from_file_location("backfill_wave_fields", SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class WaveFieldBackfillTests(unittest.TestCase):
    def test_extracts_raw_filename_from_anki_sound_marker(self):
        self.assertEqual(
            MODULE.extract_media_filename("[sound:hypertts-example.mp3]"),
            "hypertts-example.mp3",
        )

    def test_ignores_empty_or_non_audio_values(self):
        self.assertEqual(MODULE.extract_media_filename(""), "")
        self.assertEqual(MODULE.extract_media_filename("[anki:play:q:1]"), "")


if __name__ == "__main__":
    unittest.main()
