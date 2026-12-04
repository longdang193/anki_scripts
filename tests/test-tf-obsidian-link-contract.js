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
  ["TF_reversed_clozeanything4_01_front.html", "Q"],
  ["TF_reversed_clozeanything5_01_front.html", "Q"],
];
const tfBannerFrontTemplates = [
  "TF_clozeanything1_01_front.html",
  "TF_reversed_clozeanything1_01_front.html",
  "TF_reversed_clozeanything2_01_front.html",
  "TF_reversed_clozeanything3_01_front.html",
  "TF_reversed_clozeanything4_01_front.html",
  "TF_reversed_clozeanything5_01_front.html",
];
const sideQFrontTemplates = [
  ["TF_SideQ-clozeanything1_01_front.html", "side_Q"],
  ["TF_sideQ2_clozeanything1_01_front.html", "side_Q2"],
  ["TF_sideQ3-clozeanything1_01_front.html", "side_Q3"],
  ["TF_sideQ4-clozeanything1_01_front.html", "side_Q4"],
  ["TF_sideQ5-clozeanything1_01_front.html", "side_Q5"],
];
const clozeVariantFrontTemplates = [
  ["TF_clozeanything2_01_front.html", "Q_cloze2"],
  ["TF_clozeanything3_01_front.html", "Q_cloze3"],
  ["TF_sideQ_clozeanything2_01_front.html", "side_Q_cloze2"],
  ["TF_sideQ_clozeanything3_01_front.html", "side_Q_cloze3"],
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
  "TF_clozeanything2_02_back.html",
  "TF_clozeanything3_02_back.html",
  "TF_sideQ_clozeanything2_02_back.html",
  "TF_sideQ_clozeanything3_02_back.html",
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

for (const [name, field] of clozeVariantFrontTemplates) {
  const template = read(name);
  assert.match(template, new RegExp(`\\{\\{#${field}\\}\\}`),
    `${name} must be gated by ${field}`);
  const renderedField = field.startsWith("side_") ? "side_Q" : field;
  assert.match(template, new RegExp(`\\{\\{edit:${renderedField}\\}\\}`),
    `${name} must render ${renderedField}`);
  if (renderedField !== field) {
    assert.doesNotMatch(template, new RegExp(`\\{\\{edit:${field}\\}\\}`),
      `${name} must not render ${field}`);
  }
  const clozeBody = template.match(/<div id="cloze"[^>]*>([\s\S]*?)<\/div>/)?.[1] || "";
  if (field.startsWith("side_")) {
    assert.doesNotMatch(template, /\{\{edit:side_A\}\}/,
      `${name} must not render side_A on the front`);
  } else {
    assert.doesNotMatch(template, /\{\{edit:A\}\}/,
      `${name} must not render A on the front`);
    assert.match(clozeBody, new RegExp(`\\{\\{edit:${field}\\}\\}`),
      `${name} must process ${field} inside the ClozeAnything boundary`);
  }
}

for (const name of [
  "TF_reversed_clozeanything1_01_front.html",
  "TF_reversed_clozeanything2_01_front.html",
  "TF_reversed_clozeanything3_01_front.html",
  "TF_reversed_clozeanything4_01_front.html",
  "TF_reversed_clozeanything5_01_front.html",
]) {
  assert.match(read(name), /\{\{edit:A\}\}/,
    `${name} must render A on the reversed front`);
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

for (const [name, field] of [
  ["TF_reversed_clozeanything1_01_front.html", "reversed"],
  ["TF_reversed_clozeanything2_01_front.html", "reversed_2"],
  ["TF_reversed_clozeanything3_01_front.html", "reversed_3"],
  ["TF_reversed_clozeanything4_01_front.html", "reversed_4"],
  ["TF_reversed_clozeanything5_01_front.html", "reversed_5"],
]) {
  assert.match(read(name), new RegExp(`\\{\\{#${field}\\}\\}`),
    `${name} must use ${field}`);
}
assert.match(read("TF_reversed_clozeanything1_02_back.html"), /\{\{edit:A\}\}/,
  "reversed cloze back must render the answer");

const config = JSON.parse(fs.readFileSync(path.join(rootDir, "tools", "note-type-config.json"), "utf8"));
const tfObsidian = Object.values(config.note_types).find(({ name }) => name === "T-F_Obsidian-v2");
assert.ok(tfObsidian, "T-F_Obsidian-v2 must be configured");
for (const field of [
  "reversed_4",
  "reversed_5",
  "Q_cloze2",
  "Q_cloze3",
  "side_Q_cloze2",
  "side_Q_cloze3",
]) {
  assert.ok(tfObsidian.fields.some((definition) => definition.name === field),
    `T-F_Obsidian-v2 must define ${field}`);
}
for (const template of [
  ["TF_reversed_clozeanything4", "TF_reversed_clozeanything4_01_front.html", "TF_reversed_clozeanything1_02_back.html"],
  ["TF_reversed_clozeanything5", "TF_reversed_clozeanything5_01_front.html", "TF_reversed_clozeanything1_02_back.html"],
]) {
  assert.deepEqual(
    tfObsidian.templates.find(({ template_name }) => template_name === template[0]),
    { template_name: template[0], front_template: template[1], back_template: template[2] },
    `${template[0]} must be configured with its canonical files`
  );
}
for (const template of [
  ["TF_clozeanything2", "TF_clozeanything2_01_front.html", "TF_clozeanything2_02_back.html"],
  ["TF_clozeanything3", "TF_clozeanything3_01_front.html", "TF_clozeanything3_02_back.html"],
  ["TF_sideQ_clozeanything2", "TF_sideQ_clozeanything2_01_front.html", "TF_sideQ_clozeanything2_02_back.html"],
  ["TF_sideQ_clozeanything3", "TF_sideQ_clozeanything3_01_front.html", "TF_sideQ_clozeanything3_02_back.html"],
]) {
  assert.deepEqual(
    tfObsidian.templates.find(({ template_name }) => template_name === template[0]),
    { template_name: template[0], front_template: template[1], back_template: template[2] },
    `${template[0]} must be configured with its canonical files`
  );
}
assert.match(read("TF_clozeanything2_02_back.html"), /\{\{edit:A\}\}/,
  "TF_clozeanything2 back must render A");
assert.match(read("TF_clozeanything3_02_back.html"), /\{\{edit:A\}\}/,
  "TF_clozeanything3 back must render A");
assert.match(read("TF_sideQ_clozeanything2_02_back.html"), /\{\{edit:side_A\}\}/,
  "TF_sideQ_clozeanything2 back must render side_A");
assert.match(read("TF_sideQ_clozeanything3_02_back.html"), /\{\{edit:side_A\}\}/,
  "TF_sideQ_clozeanything3 back must render side_A");
for (const name of [
  "TF_sideQ_clozeanything2_01_front.html",
  "TF_sideQ_clozeanything3_01_front.html",
]) {
  assert.doesNotMatch(read(name), /\{\{edit:side_A\}\}/,
    `${name} must not render side_A on the front`);
}
for (const [name, field] of [
  ["TF_sideQ_clozeanything2_02_back.html", "side_Q_cloze2"],
  ["TF_sideQ_clozeanything3_02_back.html", "side_Q_cloze3"],
]) {
  const template = read(name);
  assert.match(template, /\{\{edit:side_Q\}\}/,
    `${name} must render side_Q`);
  assert.doesNotMatch(template, new RegExp(`\\{\\{edit:${field}\\}\\}`),
    `${name} must not render ${field}`);
}

assert.match(styling, /#tf-front\s+a\.obsidian-link[\s\S]*display:\s*none\s*!important/,
  "front styling must hide legacy links embedded in Q");
assert.match(styling, /#back\s+a\.obsidian-link[\s\S]*display:\s*block/,
  "back styling must make legacy links independently positionable");
assert.match(styling, /#back\s+a\.obsidian-link[\s\S]*font-size:\s*15px/,
  "back styling must set the legacy link font size");
assert.match(styling, /\.obsidian-link-field[\s\S]*margin-top:/,
  "dedicated field styling must expose vertical spacing control");
assert.match(styling, /\.obsidian-link-field\s*\{[^}]*display:\s*inline-block/,
  "dedicated Obsidian link container must fit its content width");

console.log("TF Obsidian link contract tests passed");
