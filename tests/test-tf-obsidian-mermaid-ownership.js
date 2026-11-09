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
  assert.equal(
    (template.match(/_mermaidRenderer_v2\.js/g) || []).length,
    1,
    `${name} must own one Mermaid renderer reference`,
  );
  assert.doesNotMatch(
    template,
    /_mermaid\.min\.js/,
    `${name} must not directly own the Mermaid runtime`,
  );
}

console.log("TF Obsidian Mermaid ownership tests passed");
