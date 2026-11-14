import unittest

from tools.patch_vocab_shortcuts import (
    has_vocab_native_audio,
    patch_front_hint_shortcut,
    patch_listening_front,
    patch_vocab_back,
)


class VocabShortcutPatchTests(unittest.TestCase):
    def test_patches_listening_shortcuts(self):
        template = (
            '<button>Show Hint (L)</button>\n'
            'import { initPronunciationAutoplay } from "./_audioAutoplay.js";\n'
            'keyboardKey: "l",\n'
            'initPronunciationAutoplay({ selector: ".sa2-audio-container" });\n'
        )

        patched = patch_listening_front(template)

        self.assertIn('Show Hint (8)', patched)
        self.assertIn('keyboardKey: "8"', patched)
        self.assertIn('import { initAudioReplay } from "./_audioReplay.js";', patched)
        self.assertIn('initAudioReplay({ selector: ".sa2-audio-container", key: "9" });', patched)

    def test_patches_any_hint_reveal_front_to_key_8(self):
        template = (
            '<button>Show Hint (L)</button>\n'
            'import { initHintReveal } from "./_gv_hintReveal.js";\n'
            'keyboardKey: "l"\n'
        )

        patched = patch_front_hint_shortcut(template)

        self.assertIn('Show Hint (8)', patched)
        self.assertIn('keyboardKey: "8"', patched)

    def test_leaves_front_without_hint_reveal_unchanged(self):
        template = 'import initPlayer from "./_player.js";\n'

        self.assertEqual(patch_front_hint_shortcut(template), template)

    def test_patches_back_replay_to_first_native_audio_container(self):
        template = (
            'import { initPronunciationAutoplay } from "./_gv_audioAutoplay.js";\n'
            'initAudioReplay({ selector: ".gv-pronunciation", key: "9" });\n'
        )

        patched = patch_vocab_back(template)

        self.assertIn('import { initAudioReplay } from "./_audioReplay.js";', patched)
        self.assertIn('initAudioReplay({ selector: ".gv-context-audio, .gv-pronunciation", key: "9" });', patched)

    def test_native_audio_scope_excludes_speaking_back_without_word_audio(self):
        speaking_back = (
            '<div class="sa2-audio-container">{{de_1_speaking}}</div>\n'
            'import { initAudioReplay } from "./_audioReplay.js";\n'
        )
        native_audio_back = (
            '<div class="gv-context-audio">{{de_1_audio}}</div>\n'
            '<section class="gv-pronunciation">{{word_audio}}</section>\n'
            'initAudioReplay({ selector: ".gv-pronunciation", key: "9" });\n'
        )

        self.assertFalse(has_vocab_native_audio(speaking_back))
        self.assertTrue(has_vocab_native_audio(native_audio_back))


if __name__ == '__main__':
    unittest.main()
