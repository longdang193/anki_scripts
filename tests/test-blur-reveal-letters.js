import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../src/blurReveal.js", import.meta.url), "utf8")
  .replace(/^import .* from "\.\/_domUtils\.js";\s*/m, "");
const { countRevealableLetters, renderRevealableText } = await import(
  `data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`
);

globalThis.document = {
  createDocumentFragment: () => ({
    children: [],
    appendChild(node) { this.children.push(node); },
  }),
  createTextNode: (textContent) => ({ textContent }),
  createElement: (tag) => ({
    tag,
    classList: { add(name) { assert.equal(name, "blurred-rest"); } },
  }),
};

const excludes = new Set(["ich", "er"]);
const cases = [
  ["[(ich)] a", ["a"]],
  ["🙂ich gehe [(weise)]", ["g", "e", "h", "e"]],
  ["𐐀[(ich)]", ["𐐀"]],
  ["[(ich)][(er)] ja!", ["j", "a"]],
  ["ich [(Offen", ["O", "f", "f", "e", "n"]],
  ["Ich gehe.", ["g", "e", "h", "e"]],
  ["!🙂\n", []],
];

const failures = [];
for (const [source, expected] of cases) {
  for (const [label, check] of [
    ["count", () => assert.equal(countRevealableLetters(source, excludes), expected.length)],
    ["partial reveal", () => {
      for (let revealed = 0; revealed <= expected.length; revealed++) {
        const { children } = renderRevealableText(source, revealed, excludes);
        assert.equal(children.map((node) => node.textContent).join(""), source);
        assert.deepEqual(children.filter((node) => node.tag).map((node) => node.textContent), expected.slice(revealed));
      }
    }],
  ]) {
    try { check(); }
    catch (error) { failures.push(`${label} for ${JSON.stringify(source)}: ${error.message}`); }
  }
}
assert.deepEqual(failures, []);

console.log("Blur/reveal letter accounting tests passed");
