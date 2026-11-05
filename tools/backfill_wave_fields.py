#!/usr/bin/env python3
"""Populate raw WaveSurfer filename fields from Anki sound fields."""

from __future__ import annotations

import argparse
import json
import re
import sys
from urllib.request import Request, urlopen


ANKICONNECT_URL = "http://127.0.0.1:8765"
SOUND_RE = re.compile(r"\[sound:([^\]]+)\]", re.IGNORECASE)
NOTE_BATCH_SIZE = 100


def extract_media_filename(audio_value: str) -> str:
    """Return the first Anki media filename from a sound field value."""
    match = SOUND_RE.search(audio_value or "")
    return match.group(1).strip() if match else ""


def invoke(action: str, **params):
    payload = json.dumps({"action": action, "version": 6, "params": params}).encode()
    request = Request(ANKICONNECT_URL, data=payload, headers={"Content-Type": "application/json"})
    with urlopen(request, timeout=30) as response:
        result = json.loads(response.read().decode("utf-8"))
    if result.get("error"):
        raise RuntimeError(result["error"])
    return result.get("result")


def backfill(model_name: str, audio_field: str, wave_field: str, dry_run: bool) -> int:
    note_ids = invoke("findNotes", query=f'note:"{model_name}" {wave_field}:') or []
    if not note_ids:
        print(f"No notes found for model: {model_name}")
        return 0

    updates = []
    for offset in range(0, len(note_ids), NOTE_BATCH_SIZE):
        notes = invoke("notesInfo", notes=note_ids[offset:offset + NOTE_BATCH_SIZE]) or []
        for note in notes:
            fields = note.get("fields", {})
            audio_value = fields.get(audio_field, {}).get("value", "")
            wave_value = fields.get(wave_field, {}).get("value", "").strip()
            media_filename = extract_media_filename(audio_value)
            if wave_value or not media_filename:
                continue
            updates.append((note["noteId"], media_filename))

    for note_id, media_filename in updates:
        if not dry_run:
            invoke("updateNoteFields", note={"id": note_id, "fields": {wave_field: media_filename}})

    action = "Would update" if dry_run else "Updated"
    print(f"{action} {len(updates)} note(s) in {model_name}: {wave_field} <- {audio_field}")
    for note_id, media_filename in updates:
        print(f"  {note_id}: {media_filename}")
    return len(updates)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", default="VOCAB (German) ver 3")
    parser.add_argument("--audio-field", default="word_audio")
    parser.add_argument("--wave-field", default="word_wave")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    try:
        backfill(args.model, args.audio_field, args.wave_field, args.dry_run)
    except Exception as error:
        print(f"AnkiConnect backfill failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
