import unittest

from tools.patch_mermaid_templates import patch_template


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


if __name__ == '__main__':
    unittest.main()
