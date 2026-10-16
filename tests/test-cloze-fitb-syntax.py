import importlib.util
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
MODULE_PATH = ROOT / "packages" / "cloze_anything" / "cloze_anything" / "fitb_syntax.py"
assert MODULE_PATH.exists(), f"missing implementation: {MODULE_PATH}"

spec = importlib.util.spec_from_file_location("fitb_syntax", MODULE_PATH)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


assert module.normalize_fitb_cloze("|(c1::answer|)") == "{{c1::answer}}"
assert module.normalize_fitb_cloze("|(c1::answer::hint|)") == "{{c1::answer::hint}}"
assert module.normalize_fitb_cloze("|(c1::one|) and {{c2::two}}") == "{{c1::one}} and {{c2::two}}"
assert module.normalize_fitb_cloze("|(c1::line 1\nline 2|)") == "{{c1::line 1\nline 2}}"
assert module.normalize_fitb_cloze("broken |(c1::answer)") == "broken |(c1::answer)"

native = "{{c1::answer}} {{c2::other}}"
assert module.normalize_fitb_cloze(native) == native
assert module.normalize_fitb_cloze(module.normalize_fitb_cloze(native)) == native

assert module.extract_cloze_numbers("|(c1::one|) {{c2::two}} ((c3::three))") == {1, 2, 3}
print("Cloze FITB syntax tests passed")
