import unittest

from tools.patch_tf_next_mark_templates import patch_template


class TfNextMarkPatchTests(unittest.TestCase):
    def test_removes_stale_next_mark_button_without_touching_controls(self):
        template = (
            '<div id="controls">\n'
            '  <button id="prevMarkButton" type="button">Prev Mark (h)</button>\n'
            '  <button id="nextMarkButton" type="button">Next Mark (j)</button>\n'
            '  <button id="playPauseButton" type="button">Play/Pause (k)</button>\n'
            '</div>\n'
        )

        patched = patch_template(template)

        self.assertNotIn('nextMarkButton', patched)
        self.assertNotIn('Next Mark', patched)
        self.assertIn('prevMarkButton', patched)
        self.assertIn('playPauseButton', patched)


if __name__ == '__main__':
    unittest.main()
