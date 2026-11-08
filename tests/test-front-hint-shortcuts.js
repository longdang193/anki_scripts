import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templates = [
  "note_types/german_vocab/german_vocab_card_1_01_front.html",
  "note_types/german_vocab/german_vocab_card_2_reversed_01_front.html",
  "note_types/german_vocab/german_vocab_card_5_01_front.html",
  "note_types/speaking_a2/ex_1_front.html",
  "note_types/speaking_a2/ex_1_front_reversed.html"
];

for (const relativePath of templates) {
  const template = fs.readFileSync(path.join(rootDir, relativePath), "utf8");

  assert.doesNotMatch(template, /Show Hint \(L\)|keyboardKey:\s*["']l["']/i,
    `${relativePath} must not advertise or bind hint reveal to L`);
}

for (const relativePath of templates.slice(0, 3)) {
  const template = fs.readFileSync(path.join(rootDir, relativePath), "utf8");

  assert.match(template, /keyboardKey:\s*["']8["']/,
    `${relativePath} must bind hint reveal to key 8`);
}

for (const relativePath of templates.slice(3)) {
  const template = fs.readFileSync(path.join(rootDir, relativePath), "utf8");

  assert.equal(
    (template.match(/keyboardKey:\s*["']8["']/g) || []).length,
    2,
    `${relativePath} must pass key 8 to both blur reveal initializers`
  );
}

console.log("Front hint shortcut contract tests passed");
