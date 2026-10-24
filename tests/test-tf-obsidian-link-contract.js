import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templateDir = path.join(rootDir, "note_types", "TF");
const frontTemplates = [
  ["TF_clozeanything1_01_front.html", "Q"],
  ["TF_reversed_clozeanything1_01_front.html", "Q"],
  ["TF_reversed_clozeanything2_01_front.html", "Q"],
];
const sideQFrontTemplates = [
  ["TF_SideQ-clozeanything1_01_front.html", "side_Q"],
  ["TF_sideQ2_clozeanything1_01_front.html", "side_Q2"],
  ["TF_sideQ3-clozeanything1_01_front.html", "side_Q3"],
];
const backTemplates = [
  "TF_clozeanything1_02_back.html",
  "TF_reversed_clozeanything1_02_back.html",
  "TF_reversed_clozeanything2_02_back.html",
  "TF_SideQ-clozeanything1_02_back.html",
  "TF_sideQ2_clozeanything1_02_back.html",
  "TF_sideQ3-clozeanything1_02_back.html",
];

const read = (name) => fs.readFileSync(path.join(templateDir, name), "utf8");
const styling = read("TF_styling.html");

for (const [name, field] of frontTemplates) {
  const template = read(name);
  assert.match(template, /id=["']tf-front["']/,
    `${name} must scope front-side content for legacy Obsidian links`);
  assert.match(template, new RegExp(`\\{\\{edit:${field}\\}\\}`),
    `${name} must continue rendering the question field`);
}

for (const [name, field] of sideQFrontTemplates) {
  const template = read(name);
  assert.match(template, new RegExp(`\\{\\{edit:${field}\\}\\}`),
    `${name} must continue rendering its side question field`);
  assert.doesNotMatch(template, /\{\{Obsidian_Link\}\}/,
    `${name} must not render the dedicated Obsidian link field on the front`);
}

for (const name of backTemplates) {
  const template = read(name);
  assert.match(template, /\{\{#Obsidian_Link\}\}/,
    `${name} must render the dedicated field only when populated`);
  assert.match(template, /class=["']obsidian-link-field["']/,
    `${name} must use the shared Obsidian link field container`);
  assert.doesNotMatch(template, /style=["'][^"']*font-size:\s*15px/,
    `${name} must not use an unscoped inline font-size wrapper`);
}

assert.match(styling, /#tf-front\s+a\.obsidian-link[\s\S]*display:\s*none\s*!important/,
  "front styling must hide legacy links embedded in Q");
assert.match(styling, /#back\s+a\.obsidian-link[\s\S]*display:\s*block/,
  "back styling must make legacy links independently positionable");
assert.match(styling, /#back\s+a\.obsidian-link[\s\S]*font-size:\s*15px/,
  "back styling must set the legacy link font size");
assert.match(styling, /\.obsidian-link-field[\s\S]*margin-top:/,
  "dedicated field styling must expose vertical spacing control");

console.log("TF Obsidian link contract tests passed");
