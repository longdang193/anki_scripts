"""Optional Langcloze desktop microphone permission bridge (Qt 6.8+)."""
import re
import aqt
from aqt import gui_hooks
from aqt.utils import askUser

TEMPLATE = re.compile(r"langcloze_reversed_clozeanything[1-5]\Z", re.I)


def eligible(reviewer):
    """Only a currently displayed reversed Langcloze question can request it."""
    try:
        card = reviewer.card
        template = card.template()
        if (aqt.mw.state == "review" and reviewer.state == "question"
                and card.note_type()["name"] == "langcloze"
                and TEMPLATE.fullmatch(template["name"])
                and "data-langcloze-record" in template["qfmt"]):
            return card.id
    except (AttributeError, KeyError, TypeError):
        pass
    return None


def local_origin(origin, page, mw):
    """The renderer must be Anki's own local media server, not a remote iframe."""
    url = page.url()
    port = mw.mediaServer.getPort()
    return (origin.scheme() == url.scheme() == "http"
            and origin.host() == url.host() == "127.0.0.1"
            and origin.port() == url.port() == port)


def handle_permission(permission, page):
    # Modern Qt audio capture permission is transient, not stored on disk.
    from aqt.qt import QWebEnginePermission
    if permission.permissionType() != QWebEnginePermission.PermissionType.MediaAudioCapture:
        return
    mw = aqt.mw
    reviewer = getattr(mw, "reviewer", None)
    if reviewer is None or reviewer.web.page() is not page:
        return
    card_id = eligible(reviewer)
    if card_id is None or not local_origin(permission.origin(), page, mw):
        return
    if not permission.isValid():
        return
    allowed = askUser(
        "Allow microphone access for this Langcloze recording? "
        "Recognition runs locally and no audio or transcript is saved.",
        parent=mw, defaultno=True, title="Langcloze microphone",
    )
    if not permission.isValid():
        return
    if (allowed and eligible(reviewer) == card_id
            and reviewer.web.page() is page
            and local_origin(permission.origin(), page, mw)):
        permission.grant()
    else:
        permission.deny()


def connect_permission(*_args):
    reviewer = getattr(aqt.mw, "reviewer", None)
    if reviewer is None:
        return
    page = reviewer.web.page()
    if getattr(page, "_langcloze_voice_permission_connected", False):
        return
    signal = getattr(page, "permissionRequested", None)
    if signal is None:
        return  # Older Qt: ordinary hints remain available.
    signal.connect(lambda permission: handle_permission(permission, page))
    page._langcloze_voice_permission_connected = True


gui_hooks.reviewer_did_show_question.append(connect_permission)
