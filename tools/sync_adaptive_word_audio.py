"""Build the adaptive WORD audio index in Anki media without editing notes."""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import re
import unicodedata
from collections.abc import Callable
from html.parser import HTMLParser

try:
    from .setup_note_types import invoke
except ImportError:  # Direct invocation from tools/.
    from setup_note_types import invoke

MODEL = "VOCAB (German) ver 3"
INDEX_FILE = "_gv_adaptive_word_audio.json"
AUDIO_FIELDS = ("de_1_audio", "word_audio")
MEANING_FIELDS = ("meaning", "meaning_2", "meaning_3", "meaning_4")
SOUND = re.compile(r"\[sound:([^\]\r\n]+)]")
AUDIO_EXTENSION = re.compile(r"\.(?:mp3|wav|ogg|opus|m4a|aac|flac|webm|mp4)\Z", re.IGNORECASE)
UNSAFE_BASENAME = re.compile(r"[\x00-\x1f\x7f/\\:<>]")
MAX_TRACKS = 16
BATCH_SIZE = 200
MAX_INDEX_BYTES = 8 * 1024 * 1024


class _TextContent(HTMLParser):
    """Match the actual card DOM's textContent, not rendered line breaks."""
    ignored = frozenset({"script", "style", "template"})

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack: list[str] = []
        self.parts: list[str] = []

    def handle_starttag(self, tag, _attrs):
        if tag in self.ignored:
            self.stack.append(tag)

    def handle_endtag(self, tag):
        if self.stack and tag == self.stack[-1]:
            self.stack.pop()

    def handle_startendtag(self, _tag, _attrs):
        pass

    def handle_data(self, data):
        if not self.stack:
            self.parts.append(data)


def normalized_text(html: str) -> str:
    parser = _TextContent()
    parser.feed(html)
    parser.close()
    return " ".join(unicodedata.normalize("NFC", "".join(parser.parts)).replace("\ufeff", " ").split())


def note_audio_identity(fields: dict) -> tuple[str, list[list[str]]] | None:
    def value(key):
        return fields.get(key, {}).get("value", "")

    # Skip native-only notes, which already play their normal question sounds.
    if not any(value(field).strip() for field in MEANING_FIELDS):
        return None
    word = normalized_text(value("word"))
    if not word:
        return None
    identity = [
        word, normalized_text(value("de_1")), normalized_text(value("meaning")),
        *(bool(value(field).strip()) for field in AUDIO_FIELDS),
    ]
    content = json.dumps(identity, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    key = hashlib.sha256(content).hexdigest()
    clips = [
        [
            match.group(1)
            for match in SOUND.finditer(value(field))
            if len(match.group(1).encode("utf-16-le")) <= 510
            and AUDIO_EXTENSION.search(match.group(1))
            and not UNSAFE_BASENAME.search(match.group(1))
        ][:MAX_TRACKS]
        for field in AUDIO_FIELDS
    ]
    return key, clips


def find_candidate_notes(call: Callable, *, full_scan: bool) -> list[int]:
    model_query = f'note:"{MODEL}"'
    if not full_scan:
        # Keep every note that could share a lookup key with playable audio.
        # Nonempty but unsupported audio still counts for ambiguity detection.
        meanings = " or ".join(f"{field}:_*" for field in MEANING_FIELDS)
        audio = " or ".join(f"{field}:_*" for field in AUDIO_FIELDS)
        try:
            candidates = call("findNotes", query=f"{model_query} ({meanings}) ({audio})")
        except Exception:
            candidates = None
        if isinstance(candidates, list) and candidates and all(type(nid) is int for nid in candidates):
            return candidates
        # A legacy, failed, or unexpectedly empty search must not empty the media index.
    return call("findNotes", query=model_query)


def sync_adaptive_word_audio(
    call: Callable = invoke, *, apply: bool = False, full_scan: bool = False
) -> dict[str, int]:
    note_ids = find_candidate_notes(call, full_scan=full_scan)
    if not isinstance(note_ids, list) or not note_ids:
        raise RuntimeError(f"No {MODEL} notes found; no media file was changed.")
    entries: dict[str, list[list[str]]] = {}
    ambiguous: set[str] = set()
    for offset in range(0, len(note_ids), BATCH_SIZE):
        requested = note_ids[offset:offset + BATCH_SIZE]
        notes = call("notesInfo", notes=requested)
        if not isinstance(notes, list) or len(notes) != len(requested) or set(requested) != {
            note.get("noteId") for note in notes
        }:
            raise RuntimeError("Anki returned an incomplete note batch; no media file was changed.")
        for note in notes:
            if note.get("modelName") != MODEL or not isinstance(note.get("fields"), dict):
                raise RuntimeError("A note type changed during sync; no media file was changed.")
            row = note_audio_identity(note["fields"])
            if row is None:
                continue
            key, clips = row
            if key in ambiguous:
                continue
            if key in entries and entries[key] != clips:
                entries.pop(key)
                ambiguous.add(key)
            else:
                entries[key] = clips

    playable = {key: clips for key, clips in entries.items() if any(clips)}
    raw = json.dumps({"version": 1, "entries": playable}, ensure_ascii=False, sort_keys=True).encode("utf-8")
    if len(raw) > MAX_INDEX_BYTES:
        raise RuntimeError("Audio index exceeds its supported size; no media file was changed.")
    changed = False
    if apply:
        payload = base64.b64encode(raw).decode("ascii")
        if call("retrieveMediaFile", filename=INDEX_FILE) != payload:
            name = call("storeMediaFile", filename=INDEX_FILE, data=payload, deleteExisting=True)
            if name != INDEX_FILE or call("retrieveMediaFile", filename=INDEX_FILE) != payload:
                raise RuntimeError("Audio-index media read-back failed; rerun the sync.")
            changed = True
    return {"scanned": len(note_ids), "indexed": len(playable), "ambiguous": len(ambiguous), "media_updated": int(changed)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help=f"Update the generated {INDEX_FILE} media file only.")
    parser.add_argument("--full-scan", action="store_true", help="Read every note instead of using Anki's field search.")
    args = parser.parse_args()
    print(json.dumps(sync_adaptive_word_audio(apply=args.apply, full_scan=args.full_scan)))


if __name__ == "__main__":
    main()
