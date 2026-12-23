"""Langcloze rating bridge: only custom_data, never scheduling intervals."""
import html
import json
import re
import secrets

import aqt
from aqt import gui_hooks

KEY = "lcw"
RATINGS = ("again", "hard", "good", "easy")
MAX_BYTES = 100
TEMPLATE = re.compile(r"langcloze_reversed_clozeanything[1-5]\Z", re.I)
# The explicit marker is required even if a template's name matches.
ROOT = re.compile(r'<section\b[^>]*\bdata-langcloze-front\b[^>]*\bdata-langcloze-rating-weighted="true"[^>]*>', re.I)
VALUE = re.compile(r"1\.([0-9a-f]{16})\.([0-9a-z]{1,11})\.((?:[0-9a-z]{1,7}:[1-4](?:,[0-9a-z]{1,7}:[1-4]){0,3})?)\Z")
PREFIX = "langcloze-rating:"
_active = None


def load_data(raw):
    try:
        data = json.loads(raw or "{}")
        return data if isinstance(data, dict) else None
    except (TypeError, ValueError):
        return None


def serialize(data):
    try:
        return json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    except (TypeError, ValueError):
        return None


def valid_value(value):
    if not isinstance(value, str):
        return None
    match = VALUE.fullmatch(value)
    if not match or int(match[2], 36) >= 2**53:
        return None
    ids = [part.split(":")[0] for part in match[3].split(",") if part]
    if len(set(ids)) != len(ids):
        return None
    return match[1], match[2]


def rating_budget(data):
    if KEY in data and not valid_value(data[KEY]):
        return 0
    empty = serialize({**data, KEY: ""})
    return max(0, MAX_BYTES - len(empty.encode("utf-8"))) if empty else 0


def merge_value(raw, value):
    data = load_data(raw)
    if data is None or not valid_value(value) or len(value) > rating_budget(data):
        return None
    result = serialize({**data, KEY: value})
    return result if result and len(result.encode("utf-8")) <= MAX_BYTES else None


def eligible(card):
    try:
        return card.note_type()["name"] == "langcloze" and bool(TEMPLATE.fullmatch(card.template()["name"]))
    except (AttributeError, KeyError, TypeError):
        return False


def inject(text, card, kind):
    global _active
    if kind != "reviewQuestion":
        return text
    _active = None
    # No collection or template lookup on unrelated cards.
    if not ROOT.search(text) or not eligible(card):
        return text
    reviewer = getattr(aqt.mw, "reviewer", None)
    if getattr(getattr(reviewer, "card", None), "id", None) != card.id:
        return text
    data = load_data(card.custom_data)
    if data is None or rating_budget(data) < 22:
        return text
    token = secrets.token_hex(8)
    _active = {"card": card.id, "token": token, "prior": data.get(KEY), "candidates": None}
    attrs = (f' data-langcloze-rating-token="{token}"'
             f' data-langcloze-rating-prior="{html.escape(serialize(data.get(KEY)), quote=True)}"'
             f' data-langcloze-rating-budget="{rating_budget(data)}"')
    # Add attributes to the exact section without breaking the existing ticket hook.
    return ROOT.sub(lambda match: match[0][:-1] + attrs + ">", text, count=1)


def receive(handled, message, context):
    if not isinstance(message, str) or not message.startswith(PREFIX):
        return handled
    reviewer = getattr(aqt.mw, "reviewer", None)
    if context is not reviewer or not _active or getattr(getattr(reviewer, "card", None), "id", None) != _active["card"]:
        return True, None
    if getattr(reviewer, "state", None) not in ("question", "answer") or len(message) > 1024:
        return True, None
    try:
        payload = json.loads(message[len(PREFIX):])
        candidates = payload["candidates"]
        if payload["token"] != _active["token"] or set(candidates) != set(RATINGS):
            return True, None
        identities = [valid_value(value) for value in candidates.values()]
        if any(identity is None for identity in identities) or len(set(identities)) != 1:
            return True, None
        _active["candidates"] = candidates
    except (KeyError, TypeError, ValueError, AttributeError):
        pass
    return True, None


def before_answer(result, reviewer, card):
    # Native pre-answer hook runs for pointer AND keyboard grades. Prepare all
    # candidate branches; the native scheduler commits only the chosen one.
    # No extra database write means native Undo restores our state too.
    if not result[0] or not _active or _active["card"] != card.id or not _active["candidates"]:
        return result
    states = getattr(getattr(reviewer, "_v3", None), "states", None)
    if states is None or not eligible(card):
        return result
    current = load_data(card.custom_data)
    if current is None or current.get(KEY) != _active["prior"]:
        return result
    merges = []
    for rating in RATINGS:
        state = getattr(states, rating, None)
        if state is None:
            return result
        try:
            raw = state.custom_data if state.HasField("custom_data") else card.custom_data
        except (AttributeError, ValueError):
            return result
        branch_data=load_data(raw)
        if branch_data is None or branch_data.get(KEY) != _active["prior"]:
            return result
        value = merge_value(raw, _active["candidates"][rating])
        if value is None:
            return result  # Atomic across candidate branches; never truncate other add-ons' data.
        merges.append((state, value))
    for state, value in merges:
        state.custom_data = value
    return result


def after_answer(reviewer, card, ease):
    global _active
    if _active and _active["card"] == card.id:
        _active = None


def cleanup(*args):
    global _active
    _active = None


gui_hooks.card_will_show.append(inject)
gui_hooks.webview_did_receive_js_message.append(receive)
gui_hooks.reviewer_will_answer_card.append(before_answer)
gui_hooks.reviewer_did_answer_card.append(after_answer)
gui_hooks.reviewer_will_end.append(cleanup)
