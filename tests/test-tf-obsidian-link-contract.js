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
const tfBannerFrontTemplates = [
  "TF_clozeanything1_01_front.html",
  "TF_reversed_clozeanything1_01_front.html",
  "TF_reversed_clozeanything2_01_front.html",
  "TF_reversed_clozeanything3_01_front.html",
];
const sideQFrontTemplates = [
  ["TF_SideQ-clozeanything1_01_front.html", "side_Q"],
  ["TF_sideQ2_clozeanything1_01_front.html", "side_Q2"],
  ["TF_sideQ3-clozeanything1_01_front.html", "side_Q3"],
  ["TF_sideQ4-clozeanything1_01_front.html", "side_Q4"],
  ["TF_sideQ5-clozeanything1_01_front.html", "side_Q5"],
];
const backTemplates = [
  "TF_clozeanything1_02_back.html",
  "TF_reversed_clozeanything1_02_back.html",
  "TF_reversed_clozeanything2_02_back.html",
  "TF_reversed_clozeanything3_02_back.html",
  "TF_SideQ-clozeanything1_02_back.html",
  "TF_sideQ2_clozeanything1_02_back.html",
  "TF_sideQ3-clozeanything1_02_back.html",
  "TF_sideQ4-clozeanything1_02_back.html",
  "TF_sideQ5-clozeanything1_02_back.html",
];
const matchingTemplates = [
  ["TF_clozeanything1_01_front.html", "TF_clozeanything1_02_back.html", "items"],
  ["TF_SideQ-clozeanything1_01_front.html", "TF_SideQ-clozeanything1_02_back.html", "side_items"],
  ["TF_sideQ2_clozeanything1_01_front.html", "TF_sideQ2_clozeanything1_02_back.html", "side_items2"],
  ["TF_sideQ3-clozeanything1_01_front.html", "TF_sideQ3-clozeanything1_02_back.html", "side_items3"],
  ["TF_sideQ4-clozeanything1_01_front.html", "TF_sideQ4-clozeanything1_02_back.html", "side_items4"],
  ["TF_sideQ5-clozeanything1_01_front.html", "TF_sideQ5-clozeanything1_02_back.html", "side_items5"],
];

const read = (name) => fs.readFileSync(path.join(templateDir, name), "utf8");
const styling = fs.readFileSync(path.join(templateDir, "styles", "model.css"), "utf8");

for (const [name, field] of frontTemplates) {
  const template = read(name);
  assert.match(template, /id=["']tf-front["']/,
    `${name} must scope front-side content for legacy Obsidian links`);
  assert.match(template, new RegExp(`\\{\\{edit:${field}\\}\\}`),
    `${name} must continue rendering the question field`);
}

for (const name of tfBannerFrontTemplates) {
  assert.doesNotMatch(read(name), /TRUE or FALSE\? \/ MC/,
    `${name} must not render the TF type banner`);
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

for (const [frontName, backName, field] of matchingTemplates) {
  const front = read(frontName);
  const back = read(backName);

  assert.match(front, new RegExp(`\\{\\{${field}\\}\\}`),
    `${frontName} must render the matching field ${field}`);
  assert.match(front, /id=["']tf-items-raw["']/,
    `${frontName} must expose the matching raw-items container`);
  assert.match(front, /_matching_front\.js/,
    `${frontName} must load the matching front script`);
  assert.match(back, new RegExp(`\\{\\{${field}\\}\\}`),
    `${backName} must render the matching field ${field}`);
  assert.match(back, /id=["']tf-items-solution-raw["']/,
    `${backName} must expose the matching solution container`);
  assert.match(back, /_matching_back\.js/,
    `${backName} must load the matching back script`);
}

assert.match(read("TF_reversed_clozeanything3_01_front.html"), /\{\{#reversed_3\}\}/,
  "TF-reversed-clozeanything3 front must use reversed_3");
assert.match(read("TF_reversed_clozeanything3_02_back.html"), /\{\{edit:A\}\}/,
  "TF-reversed-clozeanything3 back must render the answer");

assert.match(styling, /#tf-front\s+a\.obsidian-link[\s\S]*display:\s*none\s*!important/,
  "front styling must hide legacy links embedded in Q");
assert.match(styling, /#back\s+a\.obsidian-link[\s\S]*display:\s*block/,
  "back styling must make legacy links independently positionable");
assert.match(styling, /#back\s+a\.obsidian-link[\s\S]*font-size:\s*15px/,
  "back styling must set the legacy link font size");
assert.match(styling, /\.obsidian-link-field[\s\S]*margin-top:/,
  "dedicated field styling must expose vertical spacing control");

console.log("TF Obsidian link contract tests passed");
