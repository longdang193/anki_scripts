import re


CUSTOM_CLOZE_RE = re.compile(r"\|\(c(\d+)::([\s\S]*?)\|\)")
NATIVE_CLOZE_RE = re.compile(r"\{\{c(\d+)::[\s\S]*?\}\}")
LEGACY_CLOZE_RE = re.compile(r"\(\(c(\d+)::[\s\S]*?\)\)")


def normalize_fitb_cloze(text: str) -> str:
    return CUSTOM_CLOZE_RE.sub(lambda match: "{{{{c{}::{}}}}}".format(match.group(1), match.group(2)), text)


def extract_cloze_numbers(text: str) -> set[int]:
    numbers = set()
    for pattern in (CUSTOM_CLOZE_RE, NATIVE_CLOZE_RE, LEGACY_CLOZE_RE):
        numbers.update(int(match.group(1)) for match in pattern.finditer(text))
    return numbers
