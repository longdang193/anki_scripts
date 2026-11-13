import ast
import re
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def load_get_cloze_nums():
    source = (ROOT / "packages/cloze_anything/cloze_anything/__init__.py").read_text(
        encoding="utf-8"
    )
    tree = ast.parse(source)
    pattern = next(
        node for node in tree.body
        if isinstance(node, ast.Assign)
        and any(isinstance(target, ast.Name) and target.id == "CLOZE_PATTERN" for target in node.targets)
    )
    function = next(
        node for node in tree.body
        if isinstance(node, ast.FunctionDef) and node.name == "get_cloze_nums"
    )
    namespace = {"re": re}
    exec(compile(ast.Module(body=[pattern, function], type_ignores=[]), "__init__.py", "exec"), namespace)
    return namespace["get_cloze_nums"]


class ClozeAnythingParserTests(unittest.TestCase):
    def test_supported_marker_forms_and_multiline_content(self):
        get_cloze_nums = load_get_cloze_nums()

        content = (
            "((c1::one\ntwo)) |(c2::three|) "
            "INSTARTc3::four::INEND INSTARTc4::fiveINEND"
        )

        self.assertEqual(get_cloze_nums(content), {1, 2, 3, 4})


if __name__ == "__main__":
    unittest.main()
