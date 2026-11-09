import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templateDir = path.join(rootDir, "note_types", "TF");
const backTemplates = [
  "TF_clozeanything1_02_back.html",
  "TF_reversed_clozeanything1_02_back.html",
  "TF_reversed_clozeanything2_02_back.html",
  "TF_reversed_clozeanything3_02_back.html",
];

for (const name of backTemplates) {
  const template = fs.readFileSync(path.join(templateDir, name), "utf8");

  assert.match(
    template,
    /<div id=["']audiomoney["'][^>]*>\s*\{\{AUDIO\}\}\s*<\/div>/,
    `${name} must render native AUDIO in the dedicated replay container`,
  );
  assert.match(
    template,
    /import\s*\{\s*initAudioReplay\s*\}\s*from\s*["']\.\/\_audioAutoplay\.js["'];/,
    `${name} must import the shared audio replay helper`,
  );
  assert.match(
    template,
    /initAudioReplay\(\{\s*selector:\s*["']#audiomoney["'],\s*key:\s*["']9["']\s*\}\);/,
    `${name} must bind key 9 to native audio replay`,
  );
}

console.log("TF Obsidian native audio contract tests passed");
