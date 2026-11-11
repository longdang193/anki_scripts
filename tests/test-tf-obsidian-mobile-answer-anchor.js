import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templateDir = path.join(rootDir, "note_types", "TF");
const styling = fs.readFileSync(path.join(templateDir, "TF_styling.html"), "utf8");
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
    /<div class=["']tf-answer-block["']>\s*<hr\s+id=["']answer["']\s*>[\s\S]*?\{\{edit:A\}\}/,
    `${name} must keep the mobile answer divider and {{A}} in one answer block`,
  );
  assert.ok(
    template.indexOf("{{edit:Q}}") < template.indexOf('class="tf-answer-block"'),
    `${name} must preserve desktop question-before-answer source order`,
  );
}

assert.match(
  styling,
  /@media\s*\(pointer:\s*coarse\s*\)[\s\S]*#back\s+#cloze[\s\S]*display:\s*flex[\s\S]*tf-answer-block[\s\S]*order:\s*-1/,
  "mobile styling must move the answer block above the question only for coarse-pointer devices",
);
assert.doesNotMatch(
  styling,
  /@media\s*\(max-width:\s*767px\s*\)[\s\S]*tf-answer-block[\s\S]*order:\s*-1/,
  "answer ordering must not be enabled by desktop viewport width",
);

console.log("TF Obsidian mobile answer anchor tests passed");
