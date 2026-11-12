import copy
import json
import tempfile
import unittest
from pathlib import Path

from tools.anki_connect_template_patch import transactional_update, write_snapshot


ORIGINAL = {
    "Card": {
        "Front": '<script src="_shared.js"></script>{{#Question}}{{Question}}{{/Question}}',
        "Back": "{{#Answer}}{{Answer}}{{/Answer}}",
    }
}


class FakeAnki:
    def __init__(self):
        self.templates = copy.deepcopy(ORIGINAL)
        self.fields = ["Question", "Answer"]
        self.corrupt_readback = False
        self.update_calls = []

    def invoke(self, action, **params):
        if action == "modelTemplates":
            result = copy.deepcopy(self.templates)
            if self.corrupt_readback:
                result["Card"]["Front"] += "<broken>"
                self.corrupt_readback = False
            return result
        if action == "modelFieldNames":
            return list(self.fields)
        if action == "updateModelTemplates":
            update = params["model"]["templates"]
            self.update_calls.append(copy.deepcopy(update))
            self.templates.update(copy.deepcopy(update))
            return None
        raise AssertionError(action)


class TemplatePatchSafetyTests(unittest.TestCase):
    def test_snapshot_names_do_not_collide(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            first = write_snapshot("Example", ORIGINAL, snapshot_dir=Path(temp_dir))
            second = write_snapshot("Example", ORIGINAL, snapshot_dir=Path(temp_dir))
            self.assertNotEqual(first, second)
            self.assertTrue(first.exists())
            self.assertTrue(second.exists())

    def test_transaction_writes_snapshot_and_reads_back(self):
        fake = FakeAnki()
        candidate = copy.deepcopy(ORIGINAL)
        candidate["Card"]["Front"] = ORIGINAL["Card"]["Front"].replace(
            '_shared.js', '_shared-v2.js'
        )
        with tempfile.TemporaryDirectory() as temp_dir:
            changed, snapshot = transactional_update(
                fake.invoke,
                "Example",
                ORIGINAL,
                candidate,
                snapshot_dir=Path(temp_dir),
            )
            self.assertEqual(changed, ["Card"])
            self.assertIsNotNone(snapshot)
            payload = json.loads(Path(snapshot).read_text(encoding="utf-8"))
            self.assertEqual(payload["templates"], ORIGINAL)
            self.assertEqual(fake.templates, candidate)
            self.assertEqual(len(fake.update_calls), 1)

    def test_transaction_rolls_back_after_readback_mismatch(self):
        fake = FakeAnki()
        candidate = copy.deepcopy(ORIGINAL)
        candidate["Card"]["Front"] = ORIGINAL["Card"]["Front"] + "\n<!-- candidate -->"
        fake.corrupt_readback = True

        with tempfile.TemporaryDirectory() as temp_dir:
            with self.assertRaisesRegex(RuntimeError, "read-back"):
                transactional_update(
                    fake.invoke,
                    "Example",
                    ORIGINAL,
                    candidate,
                    snapshot_dir=Path(temp_dir),
                )

        self.assertEqual(fake.templates, ORIGINAL)
        self.assertEqual(len(fake.update_calls), 2)


if __name__ == "__main__":
    unittest.main()
