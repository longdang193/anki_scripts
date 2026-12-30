"""Native same-reviewer microphone lifecycle regression using synthetic audio.

Run on Windows with Anki 26.x installed:
    python tests/probe_langcloze_voice_qt.py [alternate bridge source]
Uses an isolated temporary Anki profile, no account, real Qt signal and fake
device; no personal collection, audio capture, model, or network provider.
"""
import importlib.util
import os
from pathlib import Path
import sys
import tempfile
import traceback
from contextlib import closing

if os.name == "nt":
    bundle = Path(os.environ["LOCALAPPDATA"]) / "Programs/Anki/app_packages"
    if bundle.is_dir():
        sys.path.insert(0, str(bundle))
os.environ["QT_QPA_PLATFORM"] = "offscreen"
os.environ["QTWEBENGINE_CHROMIUM_FLAGS"] = (
    "--use-fake-device-for-media-stream --autoplay-policy=no-user-gesture-required"
)
import aqt
from aqt.profiles import ProfileManager
from anki.collection import Collection
from anki.lang import set_lang
from aqt.qt import QTimer
from PyQt6.QtCore import QT_VERSION_STR

source = Path(sys.argv[1]) if len(sys.argv) > 1 else (
    Path(__file__).resolve().parents[1] / "packages/langcloze_voice/desktop_addon/__init__.py"
)
root = Path(tempfile.mkdtemp(prefix="anki-voice-permission-test-"))
label = "Voice permission regression"
set_lang("en")
pm = ProfileManager(root)
pm.setupMeta()
pm.create(label)
assert pm.load(label)
with closing(Collection(str(Path(pm.profileFolder()) / "collection.anki2"))) as col:
    note_type = col.models.new("langcloze")
    col.models.add_field(note_type, col.models.new_field("A"))
    template = col.models.new_template("langcloze_reversed_clozeanything1")
    template["qfmt"] = '<button data-langcloze-record>Record</button>{{A}}'
    template["afmt"] = "{{A}}"
    col.models.add_template(note_type, template)
    col.models.add(note_type)
    deck_id = col.decks.id(label)
    note = col.new_note(note_type)
    note["A"] = "Synthetic permission test."
    col.add_note(note, deck_id)
    card_id = note.cards()[0].id

spec = importlib.util.spec_from_file_location("voice_bridge", source)
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)
aqt.AnkiApp.secondInstance = lambda _: False
app = aqt._run(["anki", "-b", str(root), "-p", label, "-l", "en", "--safemode"], exec=False)

prompts = []
signals = []
page = None
results = []
states = ("answer", "question", "question", "answer", "question", "question")
denied = ("NotAllowedError", "AbortError")
expected = (denied, denied, ("granted",), denied, ("granted",), ("granted",))

def consent(*_args, **kwargs):
    assert kwargs["defaultno"]
    prompts.append(aqt.mw.reviewer.state)
    return len(prompts) > 1  # First eligible consent denied; next approved.

bridge.askUser = consent

def later(fn, ms=100):
    def run():
        try:
            fn()
        except Exception:
            traceback.print_exc()
            app.exit(1)
    QTimer.singleShot(ms, run)

def examine():
    mw = aqt.mw
    assert str(root).lower() in str(mw.col.path).lower()
    mw.col.decks.select(deck_id)
    mw.moveToState("review")
    later(lambda: wait_for_card(0))

def wait_for_card(i):
    global page
    reviewer = aqt.mw.reviewer
    if not reviewer.card or reviewer.card.id != card_id or reviewer.state != "question":
        assert i < 100
        later(lambda: wait_for_card(i + 1))
        return
    page = reviewer.web.page()
    # Actual WebEngine page, same origin and document throughout.
    # Anki renders successive cards in-place. Toggle the eligibility state
    # without navigation to exercise the permission cache directly.
    page.permissionRequested.connect(lambda p: signals.append(
        (reviewer.state, p.permissionType().name)))
    bridge.connect_permission()
    page.runJavaScript("""window.permProbe = {};
        window.askProbe = name => {
          permProbe[name] = 'pending';
          navigator.mediaDevices.getUserMedia({audio:true}).then(stream => {
            stream.getTracks().forEach(track=>track.stop());
            permProbe[name] = 'granted';
          }, error => { permProbe[name] = error.name; });
        };""", lambda _: request(0))

def request(index):
    reviewer = aqt.mw.reviewer
    assert reviewer.web.page() is page
    reviewer.state = states[index]
    # Simulate profile-close hook while retaining this test collection and
    # page; the following request must need fresh consent.
    if index == 5:
        bridge.clear_session_consent()
    bridge.connect_permission()
    page.runJavaScript(f"askProbe({index});", lambda _: later(lambda: poll(index, 0)))


def poll(index, attempt):
    def receive(value):
        if value in (None, "pending") and attempt < 50:
            later(lambda: poll(index, attempt + 1))
            return
        results.append(value)
        print(f"Qt {QT_VERSION_STR} request {index + 1} ({states[index]}): {value}; "
              f"prompts={prompts}; signals={signals}", flush=True)
        if index + 1 < len(states):
            request(index + 1)
            return
        success = (all(actual in wanted for actual, wanted in zip(results, expected))
                   and prompts == ["question", "question", "question"]
                   and signals == [(state, "MediaAudioCapture") for state in states])
        aqt.mw.unloadCollection(lambda: os._exit(0 if success else 1))
    page.runJavaScript(f"window.permProbe?.[{index}]", receive)


later(examine, 1200)
QTimer.singleShot(45000, lambda: os._exit(2))
sys.exit(app.exec())
