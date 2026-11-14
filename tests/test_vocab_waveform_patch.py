import unittest

from tools.patch_vocab_waveform_templates import (
    patch_hint_reference,
    patch_speaking_back,
    patch_speaking_front,
    patch_template,
)


WAVE_BLOCK = """
{{#word_wave}}
<div id="playerContainer"><div id="waveform"></div></div>
<script>initPlayer({ wave: "{{word_wave}}" });</script>
{{/word_wave}}
"""


class VocabWaveformPatchTests(unittest.TestCase):
    def test_speaking_front_uses_canonical_hint_reveal_script(self):
        template = 'import { initHintReveal } from "./_gv_hintReveal_0.2.js";'

        patched = patch_speaking_front(template)

        self.assertIn('"./_gv_hintReveal.js"', patched)
        self.assertNotIn("_gv_hintReveal_0.2.js", patched)

    def test_speaking_back_keeps_native_audio_and_replay(self):
        template = (
            '<div class="sa2-audio-container">\n'
            '  <div id="playerContainer"></div>\n'
            '</div>\n'
            '<script type="module">\n'
            '  import { initAudioReplay } from "./_audioReplay.js";\n'
            '</script>'
        )

        patched = patch_speaking_back(template)

        self.assertIn('{{#de_1_audio}}', patched)
        self.assertIn('{{de_1_audio}}', patched)
        self.assertIn('{{/de_1_audio}}', patched)
        self.assertIn(
            'initAudioReplay({ selector: ".sa2-audio-container", key: "9" });',
            patched,
        )

    def test_normalizes_stale_hint_script_reference(self):
        template = 'import { initHintReveal } from "./_gv_hintReveal_0.2.js";'

        patched = patch_hint_reference(template)

        self.assertIn('"./_gv_hintReveal.js"', patched)
        self.assertNotIn("_gv_hintReveal_0.2.js", patched)

    def test_collapses_redundant_waveform_field_gates(self):
        nested = (
            '{{#word_wave}}\n'
            '<div class="audio">{{word_audio}}</div>\n'
            '{{#word_wave}}\n'
            + WAVE_BLOCK.strip()
            + '\n{{/word_wave}}\n'
            '<div class="after">content</div>\n'
            '{{/word_wave}}'
        )

        patched = patch_template(nested, "LISTENING", "Front")

        self.assertEqual(patched.count("{{#de_1_wave}}"), 1)
        self.assertEqual(patched.count("{{/de_1_wave}}"), 1)
        self.assertIn('<div class="audio">{{word_audio}}</div>', patched)
        self.assertIn('<div class="after">content</div>', patched)

    def test_listening_back_uses_dedicated_wave_field(self):
        patched = patch_template(WAVE_BLOCK, "LISTENING", "Back")

        self.assertNotIn("word_wave", patched)
        self.assertEqual(patched.count("de_1_wave"), 3)
        self.assertEqual(patched.count('id="waveform"'), 1)

    def test_speaking_uses_side_specific_wave_field(self):
        front = patch_template(WAVE_BLOCK, "SPEAKING", "Front")
        back = patch_template(WAVE_BLOCK, "SPEAKING", "Back")

        self.assertNotIn("word_wave", front)
        self.assertNotIn("word_wave", back)
        self.assertEqual(front.count("de_1_speaking"), 3)
        self.assertEqual(back.count("de_1_wave"), 3)

    def test_word_templates_are_not_changed(self):
        self.assertEqual(patch_template(WAVE_BLOCK, "WORD", "Back"), WAVE_BLOCK)

    def test_word_front_removes_competing_autoplay(self):
        template = (
            '<div class="audio">{{word_audio}}</div>\n'
            'import { initPronunciationAutoplay } from "./_audioAutoplay.js";\n'
            'initPronunciationAutoplay({ selector: ".gv-pronunciation" });\n'
            + WAVE_BLOCK
        )

        patched = patch_template(template, "WORD", "Front")

        self.assertIn("{{word_audio}}", patched)
        self.assertNotIn("initPronunciationAutoplay", patched)
        self.assertNotIn("_audioAutoplay.js", patched)

    def test_wave_cards_keep_native_audio_without_competing_autoplay(self):
        template = (
            'import { initAudioReplay } from "./_audioReplay.js";\n'
            'import { initPronunciationAutoplay } from "./_audioAutoplay.js";\n'
            'initPronunciationAutoplay({ selector: ".sa2-audio-container" });\n'
            'initAudioReplay({ selector: ".sa2-audio-container", key: "9" });\n'
            + WAVE_BLOCK
        )

        patched = patch_template(template, "LISTENING", "Front")

        self.assertIn("initAudioReplay", patched)
        self.assertNotIn("initPronunciationAutoplay(", patched)
        self.assertIn("de_1_wave", patched)


if __name__ == "__main__":
    unittest.main()
