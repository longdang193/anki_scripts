import copy
import unittest
from unittest.mock import patch

from tools import setup_note_types


CONFIG = {
    "name": "Example",
    "package": "speaking_a2",
    "fields": [{"name": "de_1", "ord": 0}],
    "templates": [{
        "template_name": "Expression_1",
        "front_template": "ex_1_front.html",
        "back_template": "ex_1_back.html",
    }],
}

STYLED_CONFIG = copy.deepcopy(CONFIG)
STYLED_CONFIG["styling_file"] = "styles/card-base.css"


class FakeAnki:
    def __init__(self, fail_update=False):
        self.fields = []
        self.templates = {
            "Expression_1": {"Front": "old front", "Back": "old back"},
        }
        self.styling = "old styling"
        self.fail_update = fail_update
        self.update_attempts = 0
        self.on_update_failure = None
        self.on_field_add = None

    def invoke(self, action, **params):
        if action == "modelFieldNames":
            return list(self.fields)
        if action == "modelTemplates":
            return copy.deepcopy(self.templates)
        if action == "modelStyling":
            return {"css": self.styling}
        if action == "modelFieldAdd":
            if self.on_field_add:
                self.on_field_add()
            if params["fieldName"] in self.fields:
                raise RuntimeError("field already exists")
            self.fields.append(params["fieldName"])
            return None
        if action == "modelFieldRemove":
            self.fields.remove(params["fieldName"])
            return None
        if action == "updateModelStyling":
            self.styling = params["model"]["css"]
            return None
        if action == "updateModelTemplates":
            self.update_attempts += 1
            if self.fail_update and self.update_attempts == 1:
                self.templates.update(copy.deepcopy(params["model"]["templates"]))
                if self.on_update_failure:
                    self.on_update_failure()
                raise RuntimeError("simulated template update failure")
            self.templates.update(copy.deepcopy(params["model"]["templates"]))
            return None
        if action == "modelTemplateAdd":
            template = params["template"]
            self.templates[template["Name"]] = {
                "Front": template["Front"],
                "Back": template["Back"],
            }
            return None
        if action == "modelTemplateRemove":
            self.templates.pop(params["templateName"])
            return None
        raise AssertionError(action)


class SetupNoteTypesTests(unittest.TestCase):
    def test_update_applies_configured_model_styling(self):
        fake = FakeAnki()

        with patch.object(setup_note_types, "invoke", side_effect=fake.invoke):
            setup_note_types.update_note_type(STYLED_CONFIG)

        expected = setup_note_types.read_template_file(
            setup_note_types.get_package_dir(STYLED_CONFIG) / STYLED_CONFIG["styling_file"]
        )
        self.assertEqual(fake.styling, expected)

    def test_preflight_reads_all_template_files_before_mutation(self):
        invalid = copy.deepcopy(CONFIG)
        invalid["templates"][0]["front_template"] = "does-not-exist.html"

        with self.assertRaises(FileNotFoundError):
            setup_note_types.validate_config(invalid)

    def test_update_rolls_back_fields_and_templates_after_failure(self):
        fake = FakeAnki(fail_update=True)
        before = {
            "fields": [],
            "templates": copy.deepcopy(fake.templates),
        }

        with patch.object(setup_note_types, "invoke", side_effect=fake.invoke):
            with self.assertRaisesRegex(RuntimeError, "rolled back"):
                setup_note_types.update_note_type(CONFIG)

        self.assertEqual(fake.fields, before["fields"])
        self.assertEqual(fake.templates, before["templates"])

    def test_rollback_preserves_concurrent_changes_and_reports_conflict(self):
        fake = FakeAnki(fail_update=True)

        def inject_concurrent_changes():
            fake.fields.append("ConcurrentField")
            fake.templates["ConcurrentTemplate"] = {
                "Front": "concurrent front",
                "Back": "concurrent back",
            }
            fake.templates["Expression_1"] = {
                "Front": "concurrent front update",
                "Back": "concurrent back update",
            }

        fake.on_update_failure = inject_concurrent_changes

        with patch.object(setup_note_types, "invoke", side_effect=fake.invoke):
            with self.assertRaisesRegex(RuntimeError, "rollback failed"):
                setup_note_types.update_note_type(CONFIG)

        self.assertIn("ConcurrentField", fake.fields)
        self.assertIn("ConcurrentTemplate", fake.templates)
        self.assertEqual(
            fake.templates["Expression_1"],
            {
                "Front": "concurrent front update",
                "Back": "concurrent back update",
            },
        )

    def test_rollback_does_not_remove_field_created_by_concurrent_writer(self):
        fake = FakeAnki(fail_update=True)
        fake.on_field_add = lambda: fake.fields.append("de_1")

        with patch.object(setup_note_types, "invoke", side_effect=fake.invoke):
            with self.assertRaisesRegex(RuntimeError, "rolled back"):
                setup_note_types.update_note_type(CONFIG)

        self.assertEqual(fake.fields, ["de_1"])


if __name__ == "__main__":
    unittest.main()
