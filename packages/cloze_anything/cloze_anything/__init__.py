# Copyright 2019 Matthew Hayes

# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at

#     http://www.apache.org/licenses/LICENSE-2.0

# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

import json
import re

from aqt import gui_hooks
from anki.consts import MODEL_CLOZE
from anki.hooks import addHook, wrap
from aqt.editor import Editor
from aqt.qt import *
from aqt.utils import tooltip

# ---- Customization for generic numeric toggle fields ----
# Any field whose name matches r".*_clozeanything(\d+)$" (case-insensitive) will be treated as a
# cloze toggle field for that number, in addition to the legacy pattern "<ClozeFieldName><num>".
CLOZE_TOGGLE_MARKER = "_clozeanything"
CLOZE_PATTERN = re.compile(
    r"(?:\(\(c(\d+)::([\s\S]*?)\)\)|"
    r"\|\(c(\d+)::([\s\S]*?)\|\)|"
    r"INSTARTc(\d+)::([\s\S]*?)::INEND|"
    r"INSTARTc(\d+)::([\s\S]*?)INEND)"
)


def _base_numeric_toggle_regex(cloze_field_name: str) -> re.Pattern:
    # Legacy: "<ClozeFieldName><num>"
    return re.compile(r"^" + re.escape(cloze_field_name) + r"(\d+)$")


def _marker_numeric_toggle_regex() -> re.Pattern:
    # New: ".*_clozeanything<num>" (case-insensitive)
    return re.compile(r".*" + re.escape(CLOZE_TOGGLE_MARKER) + r"(\d+)$", re.IGNORECASE)


def get_cloze_nums(content):
    """
    Search content for cloze references and return as a set.

    For example, for the content

        ((c1::I)) ((c2::am)) hungry.

    or

        |(c1::I|) |(c2::am|) hungry.

    This would return {1, 2}.
    """
    return {
        int(number)
        for match in CLOZE_PATTERN.finditer(content)
        for number in (match.group(1), match.group(3), match.group(5), match.group(7))
        if number
    }


def get_set_fields_command(editor, *, field_overrides=None):
    """
    Get data for note fields and create JavaScript command that will set the fields in the UI.

    This is based on editor.loadNote, however it only sets the fields, rather than everything
    else.

    field_overrides can be set to override the current value for a field, thus ignoring whatever
    value is found in the note.  This is needed in some cases because the note data may be stale
    compared to the UI.  The UI has the most up to date field value, which may not yet be persisted
    in the note.
    """

    data = []
    for fld, val in editor.note.items():
        if field_overrides and fld in field_overrides:
            val = field_overrides[fld]
        data.append((fld, editor.mw.col.media.escape_media_filenames(val)))

    return "setFields({});".format(
        json.dumps(data)
    )


def update_cloze_fields(self, *, cloze_nums, cloze_field_name, model) -> int:
    """
    Updates the numeric cloze fields for a particular note based on the content of the cloze field.

    The cloze_field_name is the name of the note that has a cloze string.  For example, suppose there
    is a cloze field named ClozeExpression with content:

        ((c1::I)) ((c2::am)) hungry.

    cloze_nums in this case would be {1, 2}.

    This method would then update fields ClozeExpression1 and ClozeExpression2 with value 1 to generate
    the cloze cards.  If there are any other fields with cloze numbers not in this set, such as ClozeExpression3,
    then these will be set to empty so that no cloze card is generated.

    Arguments:
    - cloze_nums:       The set of cloze numbers present int the cloze field.
    - cloze_field_name: The name of the field with the clozed content.
    - model:            The model for the note.

    Returns: A set of the clozes that were found.  For example, if ((c1::blah)) and ((c2::blah)) were in the string
             then this would return {1, 2}.
    """

    base_re = _base_numeric_toggle_regex(cloze_field_name)
    marker_re = _marker_numeric_toggle_regex()

    found_cloze_nums = set()
    for f in model["flds"]:
        name = f["name"]
        match = base_re.match(name) or marker_re.match(name)
        if match:
            cloze_num = int(match.group(1))
            found_cloze_nums.add(cloze_num)
            field_content = "1" if cloze_num in cloze_nums else "<br>"

            if self.note.fields[f["ord"]].strip() in {"1", ""}:
                self.note.fields[f["ord"]] = self.mungeHTML(field_content)

    return found_cloze_nums


def onCloze(editor):
    model = editor.note.model()
    # This should do nothing for the standard cloze note type.
    if not re.search('{{(.*:)*cloze:', model['tmpls'][0]['qfmt']):
        # Check if field is non-empty, in which case it can be clozed.
        if editor.note.fields[editor.currentField]:
            current_field_name = model["flds"][editor.currentField]["name"]
            if current_field_name.endswith("Cloze"):
                content = editor.note.fields[editor.currentField]
                cloze_nums = get_cloze_nums(content)

                # Determine what cloze number the currently highlighted text should get.
                if cloze_nums:
                    next_cloze_num = max(cloze_nums)
                    # Unless we are reusing, then increment to the next greatest cloze number.
                    if not editor.mw.app.keyboardModifiers() & Qt.AltModifier:
                        next_cloze_num += 1
                else:
                    next_cloze_num = 1

                wrap_command = "wrap('((c{}::', '))');".format(next_cloze_num)

                cloze_nums.add(next_cloze_num)

                found_cloze_nums = update_cloze_fields(editor, cloze_nums=cloze_nums, cloze_field_name=current_field_name,
                                                       model=model)

                if not editor.addMode:
                    editor._save_current_note()

                missing_cloze_num = cloze_nums - found_cloze_nums

                # There doesn't seem to be an easy way to programmatically update the editor with some arbitrary content
                # due to how this is set up in OldEditorAdapter.svelte.
                # It seems the best way is to call setField with all the note data, which is basically like reloading the
                # editor with all the note content.  The downside is that the focus is reset to the beginning of the field.
                def callback(arg):
                    editor.web.eval(get_set_fields_command(editor))

                editor.web.evalWithCallback(wrap_command, callback)

                if missing_cloze_num:
                    tooltip("Not enough cloze fields.  Missing: {}".format(", ".join(
                        current_field_name + str(n) for n in sorted(missing_cloze_num))))
            else:
                tooltip("Cannot cloze unless field ends in name Cloze")
        else:
            # If the field is empty, then to be helpful we can check if it ends in Cloze and in that case
            # copy from another field without Cloze.  For example, when ExpressionCloze is the current
            # field and it is empty, we will copy from the Expression field.

            current_field_name = model["flds"][editor.currentField]["name"]
            if current_field_name.endswith("Cloze"):
                other_field_name = current_field_name[:-len("Cloze")]
                other_field_name_ord = next(
                    (f["ord"] for f in model["flds"] if f["name"] == other_field_name), None)
                if other_field_name_ord is not None:
                    content = editor.note.fields[other_field_name_ord]
                    editor.web.eval(
                        "setFormat('inserthtml', {});".format(json.dumps(content)))
                else:
                    tooltip("Cannot populate empty field {} because other field {} was not found to copy from".format(
                            current_field_name, other_field_name))
            else:
                tooltip("Cannot populate empty field {} because name does not end in Cloze".format(
                    current_field_name))


def onBridgeCmd(*args, **kwargs):
    """
    Wrapper for Anki's onBridgeCmd that ensures that the numeric cloze fields are updated to be consistent
    with the cloze field.
    """

    self = args[0]
    old = kwargs['_old']
    cmd = args[1]

    try:
        # Update the numeric cloze fields to be consistent with the current state
        # whenever a blur or key event occurs on the clozed expression field.
        if self.note and (cmd.startswith("blur:") or cmd.startswith("key:")):
            parts = cmd.split(":", 3)
            if len(parts) != 4:
                raise ValueError("bridge command must contain four fields")
            _, field_idx_text, nid_text, content = parts
            field_idx = int(field_idx_text)
            nid = int(nid_text) if nid_text else None

            if nid and nid == self.note.id:
                model = self.note.model()
                current_field_name = model["flds"][field_idx]["name"]
                if current_field_name.endswith("Cloze"):
                    cloze_nums = get_cloze_nums(content)
                    update_cloze_fields(
                        self,
                        cloze_nums=cloze_nums,
                        cloze_field_name=current_field_name,
                        model=model,
                    )
                    if cmd.startswith("blur:"):
                        self.web.eval(get_set_fields_command(
                            self, field_overrides={current_field_name: content}))
    except (IndexError, KeyError, TypeError, ValueError) as error:
        tooltip("Cloze Anything bridge sync failed: {}".format(error))

    old(self, cmd)


def auto_cloze(browser):
    """
    Checks for Cloze fields that are empty and fills each from its corresponding source field.  This is useful
    for content where you want the entire field to be a cloze.  It is easier to select many cards and cloze them
    in batch in this way rather than doing it individually.
    """

    nids = browser.selectedNotes()
    if nids:
        update_count = 0
        browser.mw.checkpoint("{} ({} {})".format(
            "Auto-cloze", len(nids),
            "notes" if len(nids) > 1 else "note"))
        browser.model.beginReset()
        for nid in nids:
            note = browser.mw.col.getNote(nid)
            model = note.model()
            for f in model["flds"]:
                field_name = f["name"]
                field_ord = f["ord"]
                # Fields ending with Cloze that are empty can be automatically filled in
                if field_name.endswith("Cloze") and not note.fields[field_ord].strip():
                    other_field_name = field_name[:-len("Cloze")]
                    other_field_name_ord = next((f["ord"] for f in model["flds"] if f["name"] == other_field_name),
                                                None)

                    # prefer legacy "<FieldName>1", otherwise accept any "*_clozeanything1"
                    base_re = _base_numeric_toggle_regex(field_name)
                    marker_re = _marker_numeric_toggle_regex()

                    field_name1_ord = next(
                        (f["ord"] for f in model["flds"]
                         if f["name"] == field_name + "1"),
                        None
                    )
                    if field_name1_ord is None:
                        field_name1_ord = next(
                            (f["ord"] for f in model["flds"]
                             if (m := marker_re.match(f["name"])) and int(m.group(1)) == 1),
                            None
                        )

                    # Automatically copy from other field without the Cloze suffix
                    if other_field_name_ord is not None and field_name1_ord is not None and \
                            not note.fields[field_name1_ord].strip():
                        content = note.fields[other_field_name_ord]
                        note.fields[field_ord] = "((c1::" + content + "))"
                        note.fields[field_name1_ord] = "1"
                        note.flush()
                        update_count += 1
        if update_count:
            browser.mw.requireReset()
        tooltip("Updated {} {}".format(update_count,
                "notes" if update_count != 1 else "note"))
        browser.model.endReset()
    else:
        tooltip("You must select some cards first")


def create_missing(browser):
    """
    Fills in the apropriate cloze-card-generating fields based on cloze deletions present in a Cloze field.
    For example, if ExpressionCloze has content "((c1::Foo)) ((c2::Bar))" then this will ensure ExpressionCloze1
    and ExpressionCloze2 each have the value 1 so that the two cards are generated, but ExpressionCloze3 would
    be made empty.

    This generally should not be necessary as we ensure the fields are updated as the cloze content is changed.
    It would only be needed if cards are edited manually before the plugin is installed.  This action can be used
    to ensure the fields are in sync.
    """

    nids = browser.selectedNotes()
    if nids:
        update_count = 0
        browser.mw.checkpoint("{} ({} {})".format(
            "Create Missing Cloze Cards", len(nids),
            "notes" if len(nids) > 1 else "note"))
        browser.model.beginReset()
        for nid in nids:
            note = browser.mw.col.getNote(nid)
            model = note.model()
            for f in model["flds"]:
                field_name = f["name"]
                field_ord = f["ord"]
                # Fields ending with Cloze that are empty can be automatically filled in
                if field_name.endswith("Cloze"):
                    cloze_nums = get_cloze_nums(note.fields[field_ord])

                    base_re = _base_numeric_toggle_regex(field_name)
                    marker_re = _marker_numeric_toggle_regex()

                    updated = False
                    for f2 in model["flds"]:
                        name2 = f2["name"]
                        match = base_re.match(name2) or marker_re.match(name2)
                        if match:
                            cloze_num = int(match.group(1))
                            field_content = "1" if cloze_num in cloze_nums else ""
                            if note.fields[f2["ord"]] != field_content:
                                note.fields[f2["ord"]] = field_content
                                updated = True
                    if updated:
                        note.flush()
                        update_count += 1
        if update_count:
            browser.mw.requireReset()
        tooltip("Updated {} {}".format(update_count,
                "notes" if update_count != 1 else "note"))
        browser.model.endReset()
    else:
        tooltip("You must select some cards first")


def setup_menus(browser):
    menu = browser.form.menuEdit
    menu.addSeparator()
    submenu = menu.addMenu("Cloze Anything")
    action = submenu.addAction("Auto-cloze Full Field")
    action.triggered.connect(
        lambda _: auto_cloze(browser))
    action = submenu.addAction("Create Missing Cards")
    action.triggered.connect(
        lambda _: create_missing(browser))


def setup_editor_buttons(buttons, editor):
    # TODO find a way to hide the button if the note hasn't been set up for Cloze Anything

    def on_activated():
        onCloze(editor)

    shortcut_key_seq = "Ctrl+Shift+W"
    alt_shortcut_key_seq = "Ctrl+Alt+Shift+W"

    new_button = editor.addButton(
        func=onCloze,
        icon="text_cloze",
        cmd="cloze_anything",
        tip=f"Cloze Anything ({shortcut_key_seq})")

    # cloze shortcut
    QShortcut(  # type: ignore
        QKeySequence(shortcut_key_seq),   # type: ignore
        editor.widget,
        activated=on_activated,
    )

    # cloze shortcut, reusing highest cloze number
    QShortcut(  # type: ignore
        QKeySequence(alt_shortcut_key_seq),   # type: ignore
        editor.widget,
        activated=on_activated,
    )

    return buttons + [new_button]


def setup():
    Editor.onBridgeCmd = wrap(Editor.onBridgeCmd, onBridgeCmd, "around")

    addHook("browser.setupMenus", setup_menus)
    addHook("setupEditorButtons", setup_editor_buttons)
