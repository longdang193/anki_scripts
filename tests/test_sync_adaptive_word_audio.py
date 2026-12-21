import base64
import copy
import json
import unittest

from tools import sync_adaptive_word_audio as sync


def note_fields(**values):
    return {name: {"value": value} for name, value in values.items()}


class FakeCollection:
    def __init__(self):
        self.note = {
            "noteId": 721,
            "modelName": sync.MODEL,
            "fields": note_fields(
                meaning="X-rays",
                de_1_audio="[sound:example.mp3]",
                word_audio="[sound:pronunciation.ogg]",
                adaptive_word_audio_data="",
            ),
        }
        self.writes = []
        self.searches = []

    def __call__(self, action, **params):
        if action == "modelFieldNames":
            return list(self.note["fields"])
        if action == "findNotes":
            self.searches.append(params["query"])
            return [self.note["noteId"]]
        if action == "notesInfo":
            return [copy.deepcopy(self.note)]
        if action == "multi":
            for request in params["actions"]:
                assert request["version"] == 6
                self.writes.append(request)
                for key, value in request["params"]["note"]["fields"].items():
                    self.note["fields"][key]["value"] = value
            return [{"result": None, "error": None}] * len(params["actions"])
        raise AssertionError(action)


class AdaptiveWordAudioSyncTests(unittest.TestCase):
    def test_build_only_encodes_local_media_in_native_order(self):
        value = sync.build_payload(note_fields(
            meaning_2="alternate",
            de_1_audio="[sound:example.mp3] [sound:https://example.invalid/x.mp3]",
            word_audio="[sound:pronunciation 2.ogg] [sound:../external.ogg] [sound:picture.jpg]",
        ))
        self.assertNotIn("[sound:", value)
        self.assertEqual(json.loads(base64.b64decode(value)), ["example.mp3", "pronunciation 2.ogg"])
        self.assertEqual(sync.build_payload(note_fields(word_audio="[sound:pronunciation.ogg]")), "")

    def test_apply_only_updates_generated_metadata_and_is_idempotent(self):
        collection = FakeCollection()
        self.assertEqual(sync.sync_adaptive_word_audio(collection, query="nid:721")["would_change"], 1)
        self.assertEqual(collection.writes, [])
        self.assertIn("(nid:721)", collection.searches[0])
        self.assertEqual(sync.sync_adaptive_word_audio(collection, apply=True)["changed"], 1)
        self.assertEqual(sync.sync_adaptive_word_audio(collection, apply=True)["changed"], 0)
        self.assertEqual(len(collection.writes), 1)
        self.assertEqual(set(collection.writes[0]["params"]["note"]["fields"]), {sync.OUTPUT_FIELD})
        self.assertEqual(collection.note["fields"]["word_audio"]["value"], "[sound:pronunciation.ogg]")

    def test_removed_source_audio_clears_stale_metadata(self):
        collection = FakeCollection()
        sync.sync_adaptive_word_audio(collection, apply=True)
        for field in sync.AUDIO_FIELDS:
            collection.note["fields"][field]["value"] = ""
        self.assertEqual(sync.sync_adaptive_word_audio(collection, apply=True)["changed"], 1)
        self.assertEqual(collection.note["fields"][sync.OUTPUT_FIELD]["value"], "")
