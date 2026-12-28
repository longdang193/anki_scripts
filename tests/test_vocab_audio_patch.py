import unittest

from tools.patch_vocab_audio_templates import order_audio, patch_template, SENTENCE_AUDIO, WORD_AUDIO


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
        self.assertLess(patched.index("{{word_audio}}"), patched.index("{{de_1_audio}}"))
        self.assertIn('selector: ".gv-pronunciation"', patched)

    def test_order_only_is_idempotent_and_preserves_surrounding_markup(self):
        front = '<div class="gv-primary-audio">' + SENTENCE_AUDIO + WORD_AUDIO + '</div>'
        sentence_button = '<button type="button" data-gv-audio-group="sentence" hidden>Sentence</button>'
        word_button = '<button type="button" data-gv-audio-group="word" hidden>Word</button>'
        original = front + '\n' + sentence_button + '\n  ' + word_button + '\n<script>unrelated()</script>'
        expected = '<div class="gv-primary-audio">' + WORD_AUDIO + SENTENCE_AUDIO + '</div>\n' + word_button + '\n  ' + sentence_button + '\n<script>unrelated()</script>'
        self.assertEqual(order_audio(original), expected)
        self.assertEqual(order_audio(expected), expected)
        self.assertEqual(order_audio(SENTENCE_AUDIO), SENTENCE_AUDIO)
        self.assertEqual(order_audio(WORD_AUDIO), WORD_AUDIO)
        with self.assertRaises(ValueError):
            order_audio("{{de_1_audio}} unknown layout {{word_audio}}")


if __name__ == "__main__":
    unittest.main()
