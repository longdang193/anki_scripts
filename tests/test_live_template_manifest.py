import json
import tempfile
import unittest
from pathlib import Path

from tools.export_live_template_manifest import (
    build_manifest,
    extract_fields,
    extract_references,
)
from tools.compare_live_template_manifest import compare


class LiveTemplateManifestTests(unittest.TestCase):
    def test_extracts_field_tokens_and_ignores_condition_markers(self):
        html = "{{#Q}}{{edit:Q}}{{/Q}}{{AUDIO}}{{#field_name}}{{field_name}}{{/field_name}}"

        self.assertEqual(extract_fields(html), ["AUDIO", "Q", "field_name"])

    def test_extracts_scripts_modules_and_styles(self):
        html = (
            '<script src="_player.js"></script>'
            '<script type="module">import init from "./_module.js";</script>'
            '<link rel="stylesheet" href="_player.css">'
        )

        self.assertEqual(
            extract_references(html),
            {
                "scripts": ["_player.js"],
                "moduleImports": ["./_module.js"],
                "styles": ["_player.css"],
            },
        )

    def test_build_manifest_is_deterministic_and_tracks_side_hashes(self):
        templates = {
            "B": {"Front": "{{B}}", "Back": "<b>{{B}}</b>"},
            "A": {"Front": "{{A}}", "Back": "{{AUDIO}}"},
        }

        first = build_manifest("Example", templates, ["A", "B"])
        second = build_manifest("Example", templates, ["B", "A"])

        self.assertEqual(first, second)
        self.assertEqual(first["templateCount"], 2)
        self.assertEqual(first["sideCount"], 4)
        self.assertEqual(first["fieldNames"], ["A", "B"])
        self.assertEqual(first["sides"][0]["template"], "A")
        self.assertEqual(first["sides"][0]["side"], "Front")
        self.assertEqual(len(first["sides"][0]["sha256"]), 64)

    def test_compare_marks_hash_and_reference_drift(self):
        before = {"models": {"Example": {"fieldNames": [], "sides": [{"template": "A", "side": "Front", "sha256": "a", "references": {"scripts": []}}]}}}
        after = {"models": {"Example": {"fieldNames": [], "sides": [{"template": "A", "side": "Front", "sha256": "b", "references": {"scripts": ["_x.js"]}}]}}}
        with tempfile.TemporaryDirectory() as directory:
            before_path = Path(directory) / "before.json"
            after_path = Path(directory) / "after.json"
            before_path.write_text(json.dumps(before), encoding="utf-8")
            after_path.write_text(json.dumps(after), encoding="utf-8")
            result = compare(before_path, after_path)
        self.assertFalse(result["driftFree"])
        self.assertTrue(result["fieldDriftFree"])
        self.assertEqual(result["Example"]["hashDrift"], ["A/Front"])
        self.assertEqual(result["Example"]["referenceDrift"], ["A/Front"])


if __name__ == "__main__":
    unittest.main()
