import unittest

from tools.patch_vocab_audio_templates import patch_template


class VocabAudioPatchTests(unittest.TestCase):
    def test_repairs_legacy_back_audio_block(self):
        template = (
            '<section class="gv-section gv-phonetics linkRender">'
            '{{edit:word_ipa}}</section>\n\n'
            '{{#de_1_audio}}\n'
            '<div class="gv-context-audio linkRender" id="audiomoney">'
            '{{de_1_audio}}</div>\n'
            '{{/de_1_audio}}\\n<div class="gv-head-meta">\n'
            '  initAudioReplay({ selector: "#audiomoney", key: "9" });'
        )

        patched = patch_template(template)

        self.assertNotIn("audiomoney", patched)
        self.assertNotIn(r"\n", patched)
        self.assertIn("{{de_1_audio}}", patched)
        self.assertIn("{{word_audio}}", patched)
        self.assertLess(patched.index("{{de_1_audio}}"), patched.index("{{word_audio}}"))
        self.assertIn('selector: ".gv-pronunciation"', patched)


if __name__ == "__main__":
    unittest.main()
