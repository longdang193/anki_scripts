import importlib.util
import json
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch

ADDON = Path(__file__).resolve().parents[1] / "packages/adaptive_review/langcloze_rating_addon/__init__.py"
MARKUP = '<section data-gv-adaptive-word data-langcloze-front hidden data-langcloze-rating-weighted="true"></section>'
RATINGS = ("again", "hard", "good", "easy")
VALUES = {rating: f"1.0123456789abcdef.1.a:{i}" for i, rating in enumerate(RATINGS, 1)}


class State:
    def __init__(self, value=None):
        self.custom_data = value or ""
        self.scheduled_days = 7
        self.present = value is not None

    def HasField(self, name):
        assert name == "custom_data"
        return self.present


class Card:
    id = 1
    custom_data = '{"other":9}'
    model = "langcloze"
    card_template = "langcloze_reversed_clozeanything1"

    def note_type(self):
        return {"name": self.model}

    def template(self):
        return {"name": self.card_template}


class RatingAddonTests(unittest.TestCase):
    def setUp(self):
        self.card = Card()
        self.states = types.SimpleNamespace(**{rating: State('{"other":9}') for rating in RATINGS})
        self.reviewer = types.SimpleNamespace(card=self.card, state="question", _v3=types.SimpleNamespace(states=self.states))
        hooks = types.SimpleNamespace(**{name: [] for name in (
            "card_will_show", "webview_did_receive_js_message", "reviewer_will_answer_card",
            "reviewer_did_answer_card", "reviewer_will_end")})
        fake = types.SimpleNamespace(gui_hooks=hooks, mw=types.SimpleNamespace(reviewer=self.reviewer))
        spec = importlib.util.spec_from_file_location("weighted_addon_test", ADDON)
        self.mod = importlib.util.module_from_spec(spec)
        with patch.dict(sys.modules, {"aqt":fake}):
            spec.loader.exec_module(self.mod)
        self.capture = lambda token: self.mod.PREFIX + json.dumps({"token":token,"candidates":VALUES})

    def inject(self):
        markup = self.mod.inject(MARKUP,self.card,"reviewQuestion")
        self.assertIn("data-langcloze-rating-token",markup)
        return self.mod._active["token"]

    def test_selected_templates_only_and_preview(self):
        self.assertEqual(self.mod.inject(MARKUP,self.card,"previewQuestion"),MARKUP)
        self.card.card_template="langcloze_clozeanything1"
        self.assertEqual(self.mod.inject(MARKUP,self.card,"reviewQuestion"),MARKUP)
        self.card.card_template="langcloze_reversed_clozeanything2"
        self.card.model="T-F_Obsidian-v2"
        self.assertEqual(self.mod.inject(MARKUP,self.card,"reviewQuestion"),MARKUP)
        self.card.model="langcloze"
        disabled=MARKUP.replace('weighted="true"','weighted="false"')
        self.assertEqual(self.mod.inject(disabled,self.card,"reviewQuestion"),disabled)
        self.inject()

    def test_native_rating_branches_and_same_card_token(self):
        old = self.inject(); new = self.inject()
        self.mod.receive((False,None),self.capture(old),self.reviewer)
        self.mod.before_answer((True,2),self.reviewer,self.card)
        self.assertTrue(all(json.loads(getattr(self.states,r).custom_data)=={"other":9} for r in RATINGS))
        self.mod.receive((False,None),self.capture(new),self.reviewer)
        self.reviewer.state="answer"
        self.assertEqual(self.mod.before_answer((True,2),self.reviewer,self.card),(True,2))
        for rating in RATINGS:
            state=getattr(self.states,rating)
            self.assertEqual(json.loads(state.custom_data),{"other":9,"lcw":VALUES[rating]})
            self.assertEqual(state.scheduled_days,7)
        self.mod.after_answer(self.reviewer,self.card,2)
        self.assertIsNone(self.mod._active)

    def test_budget_and_other_state_data_preserved(self):
        self.assertIsNone(self.mod.merge_value('{"lcw":"foreign"}',VALUES['hard']))
        self.assertIsNone(self.mod.merge_value(json.dumps({"other":"x"*80}),VALUES['hard']))
        token=self.inject()
        self.mod.receive((False,None),self.capture(token),self.reviewer)
        self.states.easy.custom_data=json.dumps({"other":"x"*80})
        self.mod.before_answer((True,1),self.reviewer,self.card)
        self.assertTrue(all('lcw' not in json.loads(getattr(self.states,r).custom_data) for r in RATINGS))

    def test_unrelated_custom_state_changes_preserved(self):
        token=self.inject()
        self.mod.receive((False,None),self.capture(token),self.reviewer)
        self.states.hard.custom_data='{"other":10,"fsrs":2}'
        self.mod.before_answer((True,2),self.reviewer,self.card)
        self.assertEqual(json.loads(self.states.hard.custom_data),{"other":10,"fsrs":2,"lcw":VALUES['hard']})


if __name__ == '__main__':
    unittest.main()
