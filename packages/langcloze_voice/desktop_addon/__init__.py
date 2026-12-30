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


def resolve_capture(permission, allowed):
    """Settle this request, then forget the WebView's cached decision."""
    if allowed:
        permission.grant()
    else:
        permission.deny()
    # Although Mic permissions are non-persistent, Qt can retain a decision
    # for the lifetime of the document. Anki reuses that document for cards.
    # Reset *after* settling, so a later request must be assessed anew.
    permission.reset()


def handle_permission(permission, page):
    # Modern Qt audio capture permission is transient, not stored on disk.
    from aqt.qt import QWebEnginePermission
    if (not permission.isValid()
            or permission.permissionType() != QWebEnginePermission.PermissionType.MediaAudioCapture):
        return
    # Returning without a decision leaves a valid capture request pending
    # in Qt. On the shared reviewer WebView it can block the next card too.
    # Reject ineligible audio-only requests explicitly; leave other
    # permission types to their respective handlers.
    mw = aqt.mw
    reviewer = getattr(mw, "reviewer", None)
    if reviewer is None or reviewer.web.page() is not page:
        resolve_capture(permission, False)
        return
    card_id = eligible(reviewer)
    if card_id is None or not local_origin(permission.origin(), page, mw):
        resolve_capture(permission, False)
        return
    allowed = askUser(
        "Allow microphone access for this Langcloze recording? "
        "Recognition runs locally and no audio or transcript is saved.",
        parent=mw, defaultno=True, title="Langcloze microphone",
    )
    if not permission.isValid():
        return
    resolve_capture(permission, allowed and aqt.mw is mw
                    and getattr(mw, "reviewer", None) is reviewer
                    and eligible(reviewer) == card_id
                    and reviewer.web.page() is page
                    and local_origin(permission.origin(), page, mw))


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
