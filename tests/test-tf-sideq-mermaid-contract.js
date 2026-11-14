import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templateDir = path.join(rootDir, "note_types", "TF");
const templates = [
  "TF_SideQ-clozeanything1_01_front.html",
  "TF_SideQ-clozeanything1_02_back.html",
  "TF_sideQ2_clozeanything1_01_front.html",
  "TF_sideQ2_clozeanything1_02_back.html",
  "TF_sideQ3-clozeanything1_01_front.html",
  "TF_sideQ3-clozeanything1_02_back.html",
  "TF_sideQ4-clozeanything1_01_front.html",
  "TF_sideQ4-clozeanything1_02_back.html",
  "TF_sideQ5-clozeanything1_01_front.html",
  "TF_sideQ5-clozeanything1_02_back.html",
  "TF_sideQ_clozeanything2_01_front.html",
  "TF_sideQ_clozeanything2_02_back.html",
  "TF_sideQ_clozeanything3_01_front.html",
  "TF_sideQ_clozeanything3_02_back.html",
];

for (const templateName of templates) {
  const template = fs.readFileSync(path.join(templateDir, templateName), "utf8");
  assert.equal(
    template.match(/<script defer src="_mermaidRenderer_v2\.js"><\/script>/g)?.length ?? 0,
    1,
    `${templateName} must load the Mermaid renderer exactly once`
  );
  assert.doesNotMatch(template, /_mermaidRenderer\.js/);
}

console.log("TF side-Q Mermaid template contract tests passed");
