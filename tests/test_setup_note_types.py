import copy
import io
import json
import runpy
import sys
import unittest
from unittest.mock import Mock, patch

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
        if action == "modelTemplateRename":
            old = params["oldTemplateName"]
            new = params["newTemplateName"]
            if old not in self.templates or new in self.templates:
                raise RuntimeError("invalid rename")
            self.templates = {new if key == old else key: value for key, value in self.templates.items()}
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
    def test_word_front_reuses_reverse_layout_without_new_field_or_sibling_gate(self):
        config = setup_note_types.load_note_type_config()["vocab_german_v3"]
        _, templates = setup_note_types.prepare_templates(config)
        word = templates["WORD"]["Front"]
        reverse = templates["WORD_(REVERSE)"]["Front"]
        shared = reverse.split("<!-- BEGIN shared-reverse-front -->", 1)[1]
        shared = shared.split("<!-- END shared-reverse-front -->", 1)[0].strip()
        self.assertIn(shared, word)
        self.assertNotIn("<!-- @include", word)
        self.assertNotIn("{{#show_reverse}}", word)
        self.assertNotIn("adaptive_word_gloss", word)
        fields = [field["name"] for field in config["fields"]]
        self.assertNotIn("adaptive_word_gloss", fields)
        self.assertNotIn("adaptive_word_audio_data", fields)
        self.assertNotIn("adaptive_word_audio_data", word)

    def adaptive_fixture(self):
        config = setup_note_types.load_note_type_config()["vocab_german_v3"]
        _, canonical = setup_note_types.prepare_templates(config)
        fake = FakeAnki()
        fake.fields = [field["name"] for field in config["fields"]]
        fake.templates = copy.deepcopy(canonical)
        fake.styling = setup_note_types.prepare_styling(config)
        return config, canonical, fake

    def test_existing_word_settings_survive_template_update_and_noop(self):
        config, canonical, fake = self.adaptive_fixture()
        local = (
            canonical["WORD"]["Front"]
            .replace("REVERSE_AFTER_DAYS = 60", "REVERSE_AFTER_DAYS = null")
            .replace("ADAPTIVE_WORD_AUTOPLAY = true", "ADAPTIVE_WORD_AUTOPLAY = false")
        )
        fake.templates["WORD"]["Front"] = local + "\n<!-- outdated -->"
        with patch.object(setup_note_types, "invoke", side_effect=fake.invoke):
            setup_note_types.update_note_type(config)
            setup_note_types.update_note_type(config)
        self.assertEqual(fake.update_attempts, 1)
        self.assertEqual(fake.templates["WORD"]["Front"], local)
        self.assertEqual(fake.templates["WORD_(REVERSE)"], canonical["WORD_(REVERSE)"])

    def langcloze_fixture(self):
        config = setup_note_types.load_note_type_config()["langcloze"]
        _, canonical = setup_note_types.prepare_templates(config)
        fake = FakeAnki()
        fake.fields = [field["name"] for field in config["fields"]]
        fake.templates = copy.deepcopy(canonical)
        fake.styling = setup_note_types.prepare_styling(config)
        return config, canonical, fake

    def legacy_langcloze_fixture(self):
        config, canonical, fake = self.langcloze_fixture()
        reverse = {t["template_name"]: t["legacy_template_name"] for t in config["templates"]
                   if "legacy_template_name" in t}
        self.assertEqual(len(reverse), 10)
        fake.templates = {reverse.get(name, name): value for name, value in fake.templates.items()}
        return config, canonical, fake

    def test_langcloze_renames_in_place_and_is_idempotent(self):
        config, canonical, fake = self.legacy_langcloze_fixture()
        before = list(fake.templates.values())
        with patch.object(setup_note_types, "invoke", side_effect=fake.invoke) as api:
            setup_note_types.update_note_type(config)
            setup_note_types.update_note_type(config)
        self.assertEqual(list(fake.templates.items()), list(canonical.items()))
        self.assertEqual(list(fake.templates.values()), before)
        actions = [call.args[0] for call in api.call_args_list]
        self.assertEqual(actions.count("modelTemplateRename"), 10)
        self.assertNotIn("modelTemplateAdd", actions)
        self.assertNotIn("modelTemplateRemove", actions)
        self.assertNotIn("updateModelTemplates", actions)

    def test_langcloze_rename_dry_run_and_partial_resume(self):
        config, canonical, fake = self.legacy_langcloze_fixture()
        fake.invoke("modelTemplateRename", oldTemplateName="TF_clozeanything1",
                    newTemplateName="langcloze_clozeanything1")
        initial = copy.deepcopy(fake.templates)
        with (patch.object(setup_note_types, "invoke", side_effect=fake.invoke) as api,
              patch("sys.stdout", new_callable=io.StringIO) as stdout):
            setup_note_types.update_note_type(config, dry_run=True)
        self.assertEqual(fake.templates, initial)
        self.assertEqual([call.args[0] for call in api.call_args_list],
                         ["modelFieldNames", "modelTemplates", "modelStyling"])
        self.assertEqual(stdout.getvalue().count("Would rename card template in place"), 9)
        with patch.object(setup_note_types, "invoke", side_effect=fake.invoke):
            setup_note_types.update_note_type(config)
        self.assertEqual(list(fake.templates.items()), list(canonical.items()))

    def test_langcloze_rename_rejects_collision_or_order_mismatch_before_mutation(self):
        for collision in (True, False):
            with self.subTest(collision=collision):
                config, canonical, fake = self.legacy_langcloze_fixture()
                if collision:
                    fake.templates["langcloze_clozeanything1"] = canonical["langcloze_clozeanything1"]
                else:
                    fake.templates = dict(reversed(list(fake.templates.items())))
                with patch.object(setup_note_types, "invoke", side_effect=fake.invoke) as api:
                    with self.assertRaisesRegex(ValueError, "collision|order or count"):
                        setup_note_types.update_note_type(config)
                self.assertEqual([call.args[0] for call in api.call_args_list],
                                 ["modelFieldNames", "modelTemplates", "modelStyling"])

    def test_langcloze_failed_rename_resumes_without_adding_cards(self):
        config, canonical, fake = self.legacy_langcloze_fixture()
        def interrupted(action, **params):
            if action == "modelTemplateRename" and params["oldTemplateName"] == "TF_clozeanything2":
                raise RuntimeError("interrupted")
            return fake.invoke(action, **params)
        with patch.object(setup_note_types, "invoke", side_effect=interrupted):
            with self.assertRaisesRegex(RuntimeError, "interrupted"):
                setup_note_types.update_note_type(config)
        self.assertIn("langcloze_clozeanything1", fake.templates)
        self.assertIn("TF_clozeanything2", fake.templates)
        with patch.object(setup_note_types, "invoke", side_effect=fake.invoke):
            setup_note_types.update_note_type(config)
        self.assertEqual(list(fake.templates.items()), list(canonical.items()))

    def test_existing_langcloze_settings_survive_setup_and_noop(self):
        config, canonical, fake = self.langcloze_fixture()
        name = "langcloze_reversed_clozeanything1"
        local = canonical[name]["Front"].replace(
            'data-langcloze-first-character-from-days="14"', 'data-langcloze-first-character-from-days="7"'
        ).replace('data-langcloze-full-from-days="31"', 'data-langcloze-full-from-days="21"').replace('data-langcloze-rating-weighted="true"', 'data-langcloze-rating-weighted="false"')
        fake.templates[name]["Front"] = local + "\n<!-- outdated -->"
        with patch.object(setup_note_types, "invoke", side_effect=fake.invoke):
            setup_note_types.update_note_type(config)
            setup_note_types.update_note_type(config)
        self.assertEqual(fake.update_attempts, 1)
        self.assertEqual(fake.templates[name]["Front"], local)
        self.assertEqual(fake.templates["langcloze_reversed_clozeanything2"], canonical["langcloze_reversed_clozeanything2"])

    def test_old_langcloze_default_migrates_all_five_and_preserves_custom_settings(self):
        config, canonical, fake = self.langcloze_fixture()
        for n in range(1, 6):
            name = f"langcloze_reversed_clozeanything{n}"
            fake.templates[name]["Front"] = canonical[name]["Front"].replace(
                ' data-langcloze-threshold-version="2"', ""
            ).replace('data-langcloze-full-from-days="31"', 'data-langcloze-full-from-days="32"')
        # A non-default pair is preserved, and a stamped 14/32 is an explicit choice.
        custom = "langcloze_reversed_clozeanything4"
        marked = "langcloze_reversed_clozeanything5"
        fake.templates[custom]["Front"] = fake.templates[custom]["Front"].replace(
            'data-langcloze-first-character-from-days="14"', 'data-langcloze-first-character-from-days="7"'
        ).replace('data-langcloze-rating-weighted="true"', 'data-langcloze-rating-weighted="false"')
        fake.templates[marked]["Front"] = canonical[marked]["Front"].replace(
            'data-langcloze-full-from-days="31"', 'data-langcloze-full-from-days="32"')
        with patch.object(setup_note_types, "invoke", side_effect=fake.invoke):
            setup_note_types.update_note_type(config)
            setup_note_types.update_note_type(config)
        self.assertEqual(fake.update_attempts, 1)
        for n in range(1, 4):
            name = f"langcloze_reversed_clozeanything{n}"
            self.assertEqual(fake.templates[name], canonical[name])
        self.assertEqual(fake.templates[custom]["Front"], canonical[custom]["Front"].replace(
            'data-langcloze-first-character-from-days="14"', 'data-langcloze-first-character-from-days="7"'
        ).replace('data-langcloze-full-from-days="31"', 'data-langcloze-full-from-days="32"'
        ).replace('data-langcloze-rating-weighted="true"', 'data-langcloze-rating-weighted="false"'))
        self.assertEqual(fake.templates[marked]["Front"], canonical[marked]["Front"].replace(
            'data-langcloze-full-from-days="31"', 'data-langcloze-full-from-days="32"'))

    def test_legacy_langcloze_front_uses_defaults_when_thresholds_absent(self):
        config, canonical, fake = self.langcloze_fixture()
        name = "langcloze_reversed_clozeanything1"
        fake.templates[name]["Front"] = canonical[name]["Front"].replace(
            'data-langcloze-first-character-from-days="14" data-langcloze-full-from-days="31"', ""
        )
        with patch.object(setup_note_types, "invoke", side_effect=fake.invoke):
            setup_note_types.update_note_type(config)
        self.assertEqual(fake.templates[name], canonical[name])

    def test_bad_langcloze_rating_setting_aborts(self):
        config, canonical, fake = self.langcloze_fixture()
        name = "langcloze_reversed_clozeanything1"
        fake.templates[name]["Front"] = canonical[name]["Front"].replace(
            'data-langcloze-rating-weighted="true"', 'data-langcloze-rating-weighted="yes"'
        )
        with patch.object(setup_note_types, "invoke", side_effect=fake.invoke) as api:
            with self.assertRaisesRegex(ValueError, "Langcloze rating setting"):
                setup_note_types.update_note_type(config)
        self.assertEqual([call.args[0] for call in api.call_args_list],
                         ["modelFieldNames", "modelTemplates", "modelStyling"])

    def test_bad_langcloze_settings_abort_before_any_mutation(self):
        for replacement in [
            'data-langcloze-first-character-from-days="32"',
            'data-langcloze-first-character-from-days="-1"',
            'data-langcloze-first-character-from-days="1.5"',
            'data-langcloze-first-character-from-days="abc"',
            'data-langcloze-first-character-from-days="14" data-langcloze-first-character-from-days="21"',
            "",
        ]:
            with self.subTest(replacement=replacement):
                config, canonical, fake = self.langcloze_fixture()
                name = "langcloze_reversed_clozeanything1"
                fake.templates[name]["Front"] = canonical[name]["Front"].replace(
                    'data-langcloze-first-character-from-days="14"', replacement
                )
                fake.fields.pop()
                with patch.object(setup_note_types, "invoke", side_effect=fake.invoke) as api:
                    with self.assertRaisesRegex(ValueError, "Langcloze interval thresholds"):
                        setup_note_types.update_note_type(config)
                self.assertEqual([call.args[0] for call in api.call_args_list],
                                 ["modelFieldNames", "modelTemplates", "modelStyling"])

    def test_bad_word_settings_abort_before_any_mutation(self):
        for replacement in [
            "const REVERSE_AFTER_DAYS = getPreference();",
            "let REVERSE_AFTER_DAYS = 61;",
            "/*\n    const REVERSE_AFTER_DAYS = 81;\n*/",
            "// const REVERSE_AFTER_DAYS = 61;",
            "const REVERSE_AFTER_DAYS = 60; const REVERSE_AFTER_DAYS = 90;",
        ]:
            with self.subTest(replacement=replacement):
                config, canonical, fake = self.adaptive_fixture()
                fake.templates["WORD"]["Front"] = canonical["WORD"]["Front"].replace(
                    "const REVERSE_AFTER_DAYS = 60;", replacement
                )
                fake.fields.pop()  # A mutation would otherwise be planned.
                with patch.object(setup_note_types, "invoke", side_effect=fake.invoke) as api:
                    with self.assertRaisesRegex(ValueError, "REVERSE_AFTER_DAYS"):
                        setup_note_types.update_note_type(config)
                self.assertEqual([call.args[0] for call in api.call_args_list],
                                 ["modelFieldNames", "modelTemplates", "modelStyling"])

    def test_dry_run_shows_preserved_candidate_without_writes(self):
        config, canonical, fake = self.adaptive_fixture()
        fake.templates["WORD"]["Front"] = (
            canonical["WORD"]["Front"].replace("REVERSE_AFTER_DAYS = 60", "REVERSE_AFTER_DAYS = 75")
            + "\n<!-- outdated -->"
        )
        with (
            patch.object(setup_note_types, "invoke", side_effect=fake.invoke) as api,
            patch("sys.stdout", new_callable=io.StringIO) as stdout,
        ):
            setup_note_types.update_note_type(config, dry_run=True)
        self.assertEqual([call.args[0] for call in api.call_args_list],
                         ["modelFieldNames", "modelTemplates", "modelStyling"])
        self.assertIn("Preserved WORD settings: REVERSE_AFTER_DAYS=75", stdout.getvalue())
        self.assertIn("-<!-- outdated -->", stdout.getvalue())
        self.assertIn("<!-- outdated -->", fake.templates["WORD"]["Front"])

    def test_legacy_word_front_uses_defaults_when_settings_are_absent(self):
        config, canonical, fake = self.adaptive_fixture()
        fake.templates["WORD"]["Front"] = "<div>{{word}}</div>"
        with patch.object(setup_note_types, "invoke", side_effect=fake.invoke):
            setup_note_types.update_note_type(config)
        self.assertEqual(fake.templates, canonical)

    def test_rollback_restores_previous_word_front_and_settings(self):
        config, canonical, fake = self.adaptive_fixture()
        fake.fail_update = True
        old_front = canonical["WORD"]["Front"].replace(
            "ADAPTIVE_WORD_AUTOPLAY = true", "ADAPTIVE_WORD_AUTOPLAY = false"
        ) + "\n<!-- old -->"
        fake.templates["WORD"]["Front"] = old_front
        with patch.object(setup_note_types, "invoke", side_effect=fake.invoke):
            with self.assertRaisesRegex(RuntimeError, "rolled back"):
                setup_note_types.update_note_type(config)
        self.assertEqual(fake.templates["WORD"]["Front"], old_front)

    def test_setup_cli_dry_run_reads_but_never_writes(self):
        config, canonical, fake = self.adaptive_fixture()
        fake.templates["WORD"]["Front"] += "\n<!-- outdated -->"
        actions = []

        def post(_url, *, data, timeout):
            request = json.loads(data)
            action = request["action"]
            actions.append(action)
            if action == "version":
                result = 6
            elif action == "modelNames":
                result = [config["name"]]
            else:
                result = fake.invoke(action, **request["params"])
            response = Mock()
            response.text = json.dumps({"result": result, "error": None})
            return response

        with (
            patch("requests.post", side_effect=post),
            patch.object(sys, "argv", ["setup_note_types.py", "vocab_german_v3", "--dry-run"]),
            patch("sys.stdout", new_callable=io.StringIO) as stdout,
        ):
            runpy.run_path(setup_note_types.__file__, run_name="__main__")
        self.assertEqual(actions, ["version", "modelNames", "modelFieldNames",
                                  "modelTemplates", "modelStyling"])
        self.assertIn("-<!-- outdated -->", stdout.getvalue())
        self.assertEqual(fake.update_attempts, 0)

    def test_matching_type_does_not_send_updates_or_read_back_again(self):
        fake = FakeAnki()
        fake.fields = ["de_1"]
        _, fake.templates = setup_note_types.prepare_templates(STYLED_CONFIG)
        fake.styling = setup_note_types.prepare_styling(STYLED_CONFIG)

        with patch.object(setup_note_types, "invoke", side_effect=fake.invoke) as api:
            setup_note_types.update_note_type(STYLED_CONFIG)

        self.assertEqual(
            [call.args[0] for call in api.call_args_list],
            ["modelFieldNames", "modelTemplates", "modelStyling"],
        )

    def test_bulk_setup_reads_config_and_probes_connection_once(self):
        names = ["Example 1", "Example 2", "Example 3", "Example 4"]
        configs = {name: {**STYLED_CONFIG, "name": name} for name in names}
        fake = FakeAnki()
        fake.fields = ["de_1"]
        _, fake.templates = setup_note_types.prepare_templates(STYLED_CONFIG)
        fake.styling = setup_note_types.prepare_styling(STYLED_CONFIG)

        def invoke(action, **params):
            if action == "version":
                return 6
            if action == "modelNames":
                return names
            return fake.invoke(action, **params)

        with (
            patch.object(setup_note_types, "load_note_type_config", return_value=configs) as load,
            patch.object(setup_note_types, "invoke", side_effect=invoke) as api,
            patch.object(setup_note_types, "prepare_templates", wraps=setup_note_types.prepare_templates) as templates,
            patch.object(setup_note_types, "prepare_styling", wraps=setup_note_types.prepare_styling) as css,
        ):
            setup_note_types.setup_all_note_types()

        load.assert_called_once()
        self.assertEqual(templates.call_count, 4)
        self.assertEqual(css.call_count, 4)
        self.assertEqual([call.args[0] for call in api.call_args_list],
                         ["version", "modelNames"] + ["modelFieldNames", "modelTemplates", "modelStyling"] * 4)

    def test_updates_only_changed_template(self):
        config = copy.deepcopy(CONFIG)
        config["templates"].append({
            **config["templates"][0],
            "template_name": "Existing match",
        })
        fake = FakeAnki()
        fake.fields = ["de_1"]
        _, expected = setup_note_types.prepare_templates(config)
        fake.templates["Existing match"] = expected["Existing match"]

        with patch.object(setup_note_types, "invoke", side_effect=fake.invoke) as api:
            setup_note_types.update_note_type(config)

        writes = [c.kwargs["model"]["templates"] for c in api.call_args_list
                  if c.args[0] == "updateModelTemplates"]
        self.assertEqual(writes, [{"Expression_1": expected["Expression_1"]}])
        self.assertEqual(fake.templates, expected)

    def test_lookup_failure_does_not_attempt_model_creation(self):
        def invoke(action, **params):
            if action == "version":
                return 6
            if action == "modelNames":
                raise RuntimeError("model names unavailable")
            self.fail(f"unexpected AnkiConnect action: {action}")

        with patch.object(setup_note_types, "get_note_type_config", return_value=CONFIG):
            with patch.object(setup_note_types, "invoke", side_effect=invoke):
                with self.assertRaisesRegex(RuntimeError, "model names unavailable"):
                    setup_note_types.create_or_update_note_type("example")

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
