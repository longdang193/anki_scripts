import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applySeparators } from "../src/separators.js";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(rootDir, "src", "separators.js"), "utf8");
assert.doesNotMatch(source, /querySelector|createElement|insertBefore|replaceWith/,
  "legacy compatibility export must not traverse or mutate the card");
assert.equal(applySeparators({ selector: "[data-separators]", itemClass: "gv-separator-item" }), undefined);
function assertNoImports(dir) {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) assertNoImports(file);
    else if (file.endsWith(".html")) assert.doesNotMatch(fs.readFileSync(file, "utf8"), /applySeparators|_\w*separators\.js/, file);
  }
}
assertNoImports(path.join(rootDir, "note_types"));
console.log("Native line break and legacy no-op separator contract passed");
