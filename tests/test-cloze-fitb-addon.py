import sys
import types
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "packages" / "cloze_anything"))

aqt = types.ModuleType("aqt")
aqt.gui_hooks = types.SimpleNamespace()
aqt_editor = types.ModuleType("aqt.editor")
aqt_utils = types.ModuleType("aqt.utils")
aqt_qt = types.ModuleType("aqt.qt")
anki = types.ModuleType("anki")
anki_consts = types.ModuleType("anki.consts")
anki_hooks = types.ModuleType("anki.hooks")


class Qt:
    AltModifier = 1


class Editor:
    onBridgeCmd = lambda *args, **kwargs: None


aqt_editor.Editor = Editor
aqt_qt.Qt = Qt
aqt_utils.tooltip = lambda message: None
anki_consts.MODEL_CLOZE = 0
anki_hooks.addHook = lambda *args: None
anki_hooks.wrap = lambda old, new, mode: old

sys.modules.update({
    "aqt": aqt,
    "aqt.editor": aqt_editor,
    "aqt.qt": aqt_qt,
    "aqt.utils": aqt_utils,
    "anki": anki,
    "anki.consts": anki_consts,
    "anki.hooks": anki_hooks,
})

import cloze_anything  # noqa: E402


class Media:
    @staticmethod
    def escape_media_filenames(value):
        return value


class Collection:
    media = Media()


class App:
    @staticmethod
    def keyboardModifiers():
        return 0


class MainWindow:
    app = App()
    col = Collection()


class Note:
    fields = ["answer"]

    @staticmethod
    def model():
        return {
            "name": "Cloze (FITB)",
            "tmpls": [{"qfmt": "{{edit:fill-blanks:cloze:Text}}"}],
            "flds": [{"name": "Text", "ord": 0}],
        }

    @staticmethod
    def items():
        return [("Text", "answer")]


class Web:
    commands = []

    def evalWithCallback(self, command, callback):
        self.commands.append(command)
        callback(None)

    @staticmethod
    def eval(command):
        return command


class EditorInstance:
    note = Note()
    currentField = 0
    addMode = True
    mw = MainWindow()
    web = Web()


editor = EditorInstance()
tooltip_messages = []
cloze_anything.tooltip = tooltip_messages.append
cloze_anything.onCloze(editor)
assert editor.web.commands == ["wrap('|(c1::', '|)');"]
assert tooltip_messages == []
assert cloze_anything.get_cloze_nums("|(c1::answer|) {{c2::native}}") == {1, 2}


class BridgeNote(Note):
    fields = ["|(c1::answer|)"]


bridge_editor = EditorInstance()
bridge_editor.note = BridgeNote()
bridge_editor.web = Web()
forwarded = []
cloze_anything.onBridgeCmd(
    bridge_editor,
    "blur:0::|(c1::answer|)",
    _old=lambda self, command: forwarded.append(command),
)
assert bridge_editor.note.fields == ["{{c1::answer}}"]
assert forwarded == ["blur:0::{{c1::answer}}"]
print("Cloze FITB add-on tests passed")
