"""Populate the generated, inert audio metadata for German adaptive WORD fronts."""

from __future__ import annotations

import argparse
import base64
import json
import re
from collections.abc import Callable

try:
    from .setup_note_types import invoke
except ImportError:  # Direct invocation from tools/.
    from setup_note_types import invoke

MODEL = "VOCAB (German) ver 3"
OUTPUT_FIELD = "adaptive_word_audio_data"
AUDIO_FIELDS = ("de_1_audio", "word_audio")
MEANING_FIELDS = ("meaning", "meaning_2", "meaning_3", "meaning_4")
SOUND = re.compile(r"\[sound:([^\]\r\n]+)]")
AUDIO_EXTENSION = re.compile(r"\.(?:mp3|wav|ogg|opus|m4a|aac|flac|webm|mp4)\Z", re.IGNORECASE)
UNSAFE_BASENAME = re.compile(r"[\x00-\x1f\x7f/\\:<>]")
MAX_TRACKS = 16
BATCH_SIZE = 200
MAX_PAYLOAD_LENGTH = 16_384


def build_payload(fields: dict) -> str:
    """Encode local audio basenames, never native [sound] tags or remote URLs."""
    def value(key):
        return fields.get(key, {}).get("value", "")

    if not any(value(field).strip() for field in MEANING_FIELDS):
        return ""  # The legacy non-adaptive front already uses native playback.
    clips = [
        match.group(1)
        for field in AUDIO_FIELDS
        for match in SOUND.finditer(value(field))
        if len(match.group(1).encode("utf-16-le")) <= 510
        and AUDIO_EXTENSION.search(match.group(1))
        and not UNSAFE_BASENAME.search(match.group(1))
    ]
    if not clips:
        return ""
    for end in range(min(len(clips), MAX_TRACKS), 0, -1):
        data = json.dumps(clips[:end], ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        payload = base64.b64encode(data).decode("ascii")
        if len(payload) <= MAX_PAYLOAD_LENGTH:
            return payload
    return ""


def sync_adaptive_word_audio(call: Callable = invoke, *, apply: bool = False, query: str = "") -> dict[str, int]:
    if OUTPUT_FIELD not in (call("modelFieldNames", modelName=MODEL) or []):
        raise RuntimeError(f"Add {OUTPUT_FIELD} to {MODEL} with note-type setup first.")
    search = f'note:"{MODEL}"' + (f" ({query})" if query else "")
    note_ids = call("findNotes", query=search) or []
    counts = {"scanned": 0, "would_change": 0, "changed": 0}
    for offset in range(0, len(note_ids), BATCH_SIZE):
        requested = note_ids[offset:offset + BATCH_SIZE]
        notes = call("notesInfo", notes=requested)
        if not isinstance(notes, list) or set(requested) != {note.get("noteId") for note in notes}:
            raise RuntimeError("Anki returned an incomplete note batch; rerun the sync.")
        updates = {}
        for note in notes:
            if note.get("modelName") != MODEL or OUTPUT_FIELD not in note.get("fields", {}):
                raise RuntimeError("A note type changed during sync; rerun the sync.")
            fields = note["fields"]
            counts["scanned"] += 1
            payload = build_payload(fields)
            if fields[OUTPUT_FIELD]["value"] != payload:
                updates[note["noteId"]] = payload
        counts["would_change"] += len(updates)
        if apply and updates:
            result = call("multi", actions=[
                {"action": "updateNoteFields", "version": 6, "params": {"note": {"id": nid, "fields": {OUTPUT_FIELD: payload}}}}
                for nid, payload in updates.items()
            ])
            if not isinstance(result, list) or len(result) != len(updates) or any(not isinstance(row, dict) or row.get("error") for row in result):
                raise RuntimeError("One or more metadata updates failed; rerun the sync.")
            verified = call("notesInfo", notes=list(updates))
            actual = {note["noteId"]: note["fields"][OUTPUT_FIELD]["value"] for note in verified}
            if actual != updates:
                raise RuntimeError("Metadata read-back did not match; rerun the sync.")
            counts["changed"] += len(updates)
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Update only the generated audio metadata field.")
    parser.add_argument("--query", default="", help="Optional Anki Browse search restricting which notes to process.")
    args = parser.parse_args()
    result = sync_adaptive_word_audio(apply=args.apply, query=args.query)
    print(json.dumps(result))


if __name__ == "__main__":
    main()
