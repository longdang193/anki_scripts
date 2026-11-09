import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  return fs.readFileSync(path.join(rootDir, relativePath), "utf8");
}

for (const template of ["note_types/listening_2/1-front.html", "note_types/listening_2/2-back.html"]) {
  const content = read(template);
  assert.equal(
    (content.match(/href="_ls2_card-base\.css"/g) || []).length,
    1,
    `${template} must load _ls2_card-base.css exactly once`
  );
  assert.equal(
    (content.match(/href="_ls2_card-components\.css"/g) || []).length,
    1,
    `${template} must load _ls2_card-components.css exactly once`
  );
}

const germanListening = read("note_types/german_vocab/german_vocab_card_5_01_front.html");
assert.match(germanListening, /<section id="gv-data-cache"[^>]*>[\s\S]*data-key="hide_1"[\s\S]*\{\{hide_1\}\}[\s\S]*<\/section>/,
  "German listening hide_1 must be owned by gv-data-cache");
assert.doesNotMatch(germanListening, /id="toHideData"/, "legacy toHideData must not remain active");

for (const index of [2, 3, 4, 5]) {
  for (const suffix of ["front", "back", "front_reversed", "back_reversed"]) {
    const relativePath = `note_types/speaking_a2/ex_${index}_${suffix}.html`;
    assert.ok(fs.existsSync(path.join(rootDir, relativePath)), `${relativePath} must exist`);
    assert.match(read(relativePath), new RegExp(`name: ex_${index}_${suffix}`),
      `${relativePath} must retain generated metadata ownership`);
  }
  const reversed = read(`note_types/speaking_a2/ex_${index}_front_reversed.html`);
  assert.match(reversed, new RegExp(`id="en-container"[\\s\\S]*\\{\\{edit:en_${index}\\}\\}`),
    `reversed speaking template ${index} must render its English expression in en-container`);
  assert.match(reversed, /const enContainer = document\.getElementById\("en-container"\)/,
    `reversed speaking template ${index} must initialize the English container`);
  assert.match(reversed, /const selectors = \["#en-container"\]/,
    `reversed speaking template ${index} must reveal the English container`);
}

console.log("Template ownership contract tests passed");
