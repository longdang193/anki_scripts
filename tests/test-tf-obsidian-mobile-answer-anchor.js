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
    /<hr\s+id=["']answer["']\s*>\s*(?:\{\{#A\}\}\s*<b id=["']boolContainer["']>\s*\{\{edit:A\}\}<\/b>|<div id=["']boolContainer["']>\s*\{\{edit:A\}\}<\/div>)/,
    `${name} must place the mobile answer anchor immediately above {{A}}`,
  );
}

console.log("TF Obsidian mobile answer anchor tests passed");
