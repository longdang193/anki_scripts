import importlib.util
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import Mock, call, patch

SOURCE = Path(__file__).resolve().parents[1] / "packages/langcloze_voice/desktop_addon/__init__.py"


def url(host="127.0.0.1", port=12345, scheme="http"):
    return types.SimpleNamespace(host=lambda: host, port=lambda: port, scheme=lambda: scheme)


class PermissionTests(unittest.TestCase):
    def setUp(self):
        self.page = Mock()
        self.page.url.return_value = url()
        self.page._langcloze_voice_permission_connected = False
        card = types.SimpleNamespace(id=1, template=lambda: {
            "name": "langcloze_reversed_clozeanything1",
            "qfmt": "<button data-langcloze-record>Record</button>",
        }, note_type=lambda: {"name": "langcloze"})
        self.reviewer = types.SimpleNamespace(state="question", card=card, web=Mock())
        self.reviewer.web.page.return_value = self.page
        self.mw = types.SimpleNamespace(state="review", reviewer=self.reviewer,
                                        mediaServer=types.SimpleNamespace(getPort=lambda: 12345))
        self.prompt = Mock(return_value=True)
        aqt = types.ModuleType("aqt")
        aqt.mw = self.mw
        aqt.gui_hooks = types.SimpleNamespace(reviewer_did_show_question=[])
        utils = types.ModuleType("aqt.utils")
        utils.askUser = self.prompt
        qt = types.ModuleType("aqt.qt")
        qt.QWebEnginePermission = types.SimpleNamespace(
            PermissionType=types.SimpleNamespace(MediaAudioCapture="audio"))
        self.modules = patch.dict(sys.modules, {"aqt": aqt, "aqt.utils": utils, "aqt.qt": qt})
        self.modules.start()
        self.addCleanup(self.modules.stop)
        spec = importlib.util.spec_from_file_location("voice_bridge_test", SOURCE)
        self.bridge = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.bridge)
        self.permission = Mock()
        self.permission.permissionType.return_value = "audio"
        self.permission.origin.return_value = url()
        self.permission.isValid.return_value = True

    def request(self):
        self.bridge.handle_permission(self.permission, self.page)

    def test_explicit_approval_and_single_connection(self):
        self.bridge.connect_permission()
        self.bridge.connect_permission()
        self.page.permissionRequested.connect.assert_called_once()
        self.request()
        self.prompt.assert_called_once()
        self.assertTrue(self.prompt.call_args.kwargs["defaultno"])
        self.permission.grant.assert_called_once()
        self.permission.deny.assert_not_called()
        self.permission.reset.assert_called_once()

    def test_denial(self):
        self.prompt.return_value = False
        self.request()
        self.permission.grant.assert_not_called()
        self.permission.deny.assert_called_once()
        self.permission.reset.assert_called_once()

    def test_card_changes_during_prompt(self):
        def confirm(*_args, **_kwargs):
            self.reviewer.card.id = 2
            return True
        self.prompt.side_effect = confirm
        self.request()
        self.permission.grant.assert_not_called()
        self.permission.deny.assert_called_once()
        self.permission.reset.assert_called_once()

    def test_invalid_or_non_audio_requests_are_ignored(self):
        for method, val in [(self.permission.permissionType, "video"),
                            (self.permission.isValid, False)]:
            previous = method.return_value
            method.return_value = val
            self.request()
            method.return_value = previous
        self.prompt.assert_not_called()
        self.permission.grant.assert_not_called()
        self.permission.deny.assert_not_called()
        self.permission.reset.assert_not_called()

    def test_ineligible_audio_is_denied_then_reset(self):
        cases = [
            (self.permission.origin, url(host="other.test")),
            (self.permission.origin, url(port=12346)),
            (self.permission.origin, url(scheme="https")),
        ]
        for method, val in cases:
            with self.subTest(val=val):
                previous = method.return_value
                method.return_value = val
                self.request()
                method.return_value = previous
        self.reviewer.state = "answer"
        self.request()
        self.reviewer.state = "question"
        self.reviewer.card.template = lambda: {"name": "other", "qfmt": "data-langcloze-record"}
        self.request()
        self.reviewer.card.template = lambda: {"name": "langcloze_reversed_clozeanything1", "qfmt": ""}
        self.request()
        self.reviewer.web.page.return_value = Mock()
        self.request()
        self.mw.reviewer = None
        self.request()
        self.prompt.assert_not_called()
        self.permission.grant.assert_not_called()
        self.assertEqual(self.permission.deny.call_count, 8)
        self.assertEqual(self.permission.reset.call_count, 8)

    def test_same_webview_decisions_do_not_leak_between_cards(self):
        # Model the actual Qt cache: the handler must resolve every audio
        # request and forget both grants and denials before the next card.
        def decisions():
            return [c for c in self.permission.mock_calls
                    if c[0] in ("grant", "deny", "reset")]
        self.bridge.connect_permission()
        self.reviewer.state = "answer"
        self.request()
        self.assertEqual(decisions(), [call.deny(), call.reset()])
        self.reviewer.state = "question"
        self.reviewer.card.id = 2
        self.prompt.return_value = False
        self.request()
        self.prompt.return_value = True
        self.request()
        self.reviewer.state = "answer"
        self.request()
        self.assertEqual(decisions(), [call.deny(), call.reset(),
                                      call.deny(), call.reset(),
                                      call.grant(), call.reset(),
                                      call.deny(), call.reset()])
        self.assertEqual(self.prompt.call_count, 2)
        self.page.permissionRequested.connect.assert_called_once()

    def test_permission_invalidated_during_prompt(self):
        def confirm(*_args, **_kwargs):
            self.permission.isValid.return_value = False
            return True
        self.prompt.side_effect = confirm
        self.request()
        self.permission.grant.assert_not_called()
        self.permission.deny.assert_not_called()
        self.permission.reset.assert_not_called()

    def test_reviewer_replaced_during_prompt(self):
        def confirm(*_args, **_kwargs):
            self.mw.reviewer = None
            return True
        self.prompt.side_effect = confirm
        self.request()
        self.permission.grant.assert_not_called()
        self.permission.deny.assert_called_once()
        self.permission.reset.assert_called_once()


if __name__ == "__main__":
    unittest.main()
