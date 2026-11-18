import unittest

from tools.patch_mermaid_templates import (
    MODEL_NAME,
    build_candidate_templates,
    load_source_templates,
    patch_template,
)


class MermaidTemplatePatcherTests(unittest.TestCase):
    def test_renderer_is_deferred_after_cloze_script(self):
        template = (
            '<script defer src="_cloze_anything_0.4.js"></script>\n'
            '<script src="_mermaid.min.js"></script>\n'
            '<script src="_mermaidRenderer.js"></script>\n'
            '{{edit:Q}}'
        )

        patched = patch_template(template)

        self.assertNotIn('_mermaid.min.js', patched)
        self.assertNotIn('_mermaidRenderer.js', patched)
        self.assertEqual(patched.count('<script defer src="_mermaidRenderer_v2.js"></script>'), 1)
        self.assertLess(
            patched.index('_cloze_anything_0.4.js'),
            patched.index('_mermaidRenderer_v2.js'),
        )

    def test_patch_is_idempotent_for_existing_deferred_and_duplicate_tags(self):
        template = (
            '<script defer src="_cloze_anything_0.4.js"></script>\n'
            '<script defer src="_mermaidRenderer_v2.js"></script>\n'
            '<script src="_mermaidRenderer.js"></script>\n'
            '<script defer src="_mermaidRenderer_v2.js"></script>\n'
            '{{edit:Q}}'
        )

        once = patch_template(template)
        twice = patch_template(once)

        self.assertEqual(once, twice)
        self.assertEqual(once.count('<script defer src="_mermaidRenderer_v2.js"></script>'), 1)

    def test_renderer_markup_is_idempotent_for_side_q_templates(self):
        template = (
            '<script defer src="_mermaidRenderer_v2.js"></script>\n'
            '{{edit:side_Q}}\n'
            '<script defer src="_mermaidRenderer_v2.js"></script>'
        )

        patched = patch_template(template)

        self.assertEqual(patched.count('<script defer src="_mermaidRenderer_v2.js"></script>'), 1)

    def test_configured_cloze_field_variants_are_patchable(self):
        for field in ('Q_cloze2', 'Q_cloze3', 'side_Q_cloze2', 'side_Q_cloze3'):
            with self.subTest(field=field):
                patched = patch_template(f'{{{{edit:{field}}}}}')
                self.assertIn('_mermaidRenderer_v2.js', patched)

    def test_source_templates_are_loaded_from_note_type_config(self):
        templates = load_source_templates(MODEL_NAME)

        self.assertEqual(len(templates), 15)
        self.assertIn("TF_clozeanything1", templates)
        self.assertIn("TF_clozeanything2", templates)
        self.assertIn("TF_clozeanything3", templates)
        self.assertIn("TF_reversed_clozeanything4", templates)
        self.assertIn("TF_reversed_clozeanything5", templates)
        self.assertIn("TF_sideQ_clozeanything2", templates)
        self.assertIn("TF_sideQ_clozeanything3", templates)
        self.assertIn("{{edit:Q}}", templates["TF_clozeanything1"]["Front"])

    def test_candidate_is_derived_from_source_not_live_template(self):
        live = {
            "Card": {"Front": "old front", "Back": "old back"},
        }
        source = {
            "Card": {
                "Front": '{{edit:Q}}\n<script src="_mermaid.min.js"></script>',
                "Back": "canonical back",
            },
        }

        candidate, changed = build_candidate_templates(live, source)

        self.assertEqual(changed, ["Card"])
        self.assertNotEqual(candidate["Card"]["Front"], live["Card"]["Front"])
        self.assertIn('_mermaidRenderer_v2.js', candidate["Card"]["Front"])
        self.assertEqual(candidate["Card"]["Back"], "canonical back")


if __name__ == '__main__':
    unittest.main()
