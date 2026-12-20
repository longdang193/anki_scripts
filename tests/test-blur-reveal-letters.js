import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "anki-blur-reveal-test-"));
let blurReveal;
try {
  await Promise.all([
    fs.copyFile(new URL("../src/blurReveal.js", import.meta.url), path.join(tempDir, "_blurReveal.js")),
    fs.copyFile(new URL("../src/domUtils.js", import.meta.url), path.join(tempDir, "_domUtils.js")),
    fs.writeFile(path.join(tempDir, "package.json"), '{"type":"module"}'),
  ]);
  blurReveal = await import(pathToFileURL(path.join(tempDir, "_blurReveal.js")).href);
} finally {
  await fs.rm(tempDir, { recursive: true, force: true });
}
const { countRevealableLetters, renderRevealableText } = blurReveal;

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
