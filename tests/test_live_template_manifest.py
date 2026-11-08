import unittest

from tools.export_live_template_manifest import (
    build_manifest,
    extract_fields,
    extract_references,
)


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


if __name__ == "__main__":
    unittest.main()
