import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templateDir = path.join(rootDir, "note_types", "Cloze (FITB)");
const front = fs.readFileSync(path.join(templateDir, "cloze.front.html"), "utf8");
const back = fs.readFileSync(path.join(templateDir, "cloze.back.html"), "utf8");

for (const template of [front, back]) {
  assert.match(template, /_player\.css/);
  assert.match(template, /Audio_wave/);
  assert.match(template, /Timestamps/);
  assert.match(template, /_player\.js/);
  assert.match(template, /keyboard:\s*\{\s*playPause:\s*["']9["']\s*\}/);
  assert.match(template, /\{\{\^Audio_wave\}\}/);
  assert.match(template, /\{\{edit:Audio\}\}/);
  assert.doesNotMatch(template, /_cloze_anything_0\.5\.js/);
}

assert.match(front, /\{\{edit:fill-blanks:cloze:Text\}\}/);
assert.match(back, /\{\{edit:cloze:Text\}\}/);
console.log("Cloze FITB template tests passed");
