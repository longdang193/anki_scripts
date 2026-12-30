import importlib.util
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import Mock, patch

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

    def test_denial(self):
        self.prompt.return_value = False
        self.request()
        self.permission.grant.assert_not_called()
        self.permission.deny.assert_called_once()

    def test_card_changes_during_prompt(self):
        def confirm(*_args, **_kwargs):
            self.reviewer.card.id = 2
            return True
        self.prompt.side_effect = confirm
        self.request()
        self.permission.grant.assert_not_called()
        self.permission.deny.assert_called_once()

    def test_invalid_requests_never_prompt_or_grant(self):
        cases = [
            (self.permission.permissionType, "video"),
            (self.permission.origin, url(host="other.test")),
            (self.permission.origin, url(port=12346)),
            (self.permission.origin, url(scheme="https")),
            (self.permission.isValid, False),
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
        self.prompt.assert_not_called()
        self.permission.grant.assert_not_called()


if __name__ == "__main__":
    unittest.main()
