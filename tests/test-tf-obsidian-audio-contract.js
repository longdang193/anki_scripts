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
const frontTemplates = [
  "TF_clozeanything1_01_front.html",
  "TF_clozeanything2_01_front.html",
  "TF_clozeanything3_01_front.html",
  "TF_reversed_clozeanything1_01_front.html",
  "TF_reversed_clozeanything2_01_front.html",
  "TF_reversed_clozeanything3_01_front.html",
];

const config = JSON.parse(
  fs.readFileSync(path.join(rootDir, "tools", "note-type-config.json"), "utf8"),
);
const tfObsidian = config.note_types.tf_obsidian_v2;
assert.ok(tfObsidian, "T-F_Obsidian-v2 must be configured");
assert.deepEqual(
  tfObsidian.fields.find(({ name }) => name === "Q_AUDIO"),
  { name: "Q_AUDIO", ord: 37 },
  "T-F_Obsidian-v2 must define Q_AUDIO at the end of its field list",
);

for (const name of frontTemplates) {
  const template = fs.readFileSync(path.join(templateDir, name), "utf8");
  const clozeRoot = template.match(/<div id=["']cloze["'][^>]*>([\s\S]*?)<\/div>/);
  assert.ok(clozeRoot, `${name} must define the ClozeAnything root`);
  assert.doesNotMatch(
    clozeRoot[1],
    /\{\{(?:Q_)?AUDIO\}\}/,
    `${name} must keep native audio fields outside the ClozeAnything root that gets rerendered`,
  );
  assert.match(
    template,
    /<(?:div|span) id=["']q-audio["'][^>]*>\s*\{\{Q_AUDIO\}\}\s*<\/(?:div|span)>/,
    `${name} must render Q_AUDIO in the front audio container`,
  );
  assert.match(
    template,
    /<(?:div|span) id=["']audiomoney["'][^>]*>\s*\{\{AUDIO\}\}\s*<\/(?:div|span)>/,
    `${name} must render native AUDIO in the front audio container`,
  );
  assert.match(
    template,
    /import\s*\{\s*initAudioReplay\s*\}\s*from\s*["']\.\/\_audioReplay\.js["'];/,
    `${name} must import the shared audio replay helper`,
  );
  assert.match(
    template,
    /initAudioReplay\(\{\s*selector:\s*["']#audiomoney["'],\s*key:\s*["']9["']\s*\}\);/,
    `${name} must bind key 9 to native AUDIO replay`,
  );
}

for (const name of backTemplates) {
  const template = fs.readFileSync(path.join(templateDir, name), "utf8");

  assert.match(
    template,
    /<(?:div|span) id=["']audiomoney["'][^>]*>\s*\{\{AUDIO\}\}\s*<\/(?:div|span)>/,
    `${name} must render native AUDIO in the dedicated replay container`,
  );
  assert.match(
    template,
    /import\s*\{\s*initAudioReplay\s*\}\s*from\s*["']\.\/\_audioReplay\.js["'];/,
    `${name} must import the shared audio replay helper`,
  );
  assert.match(
    template,
    /initAudioReplay\(\{\s*selector:\s*["']#audiomoney["'],\s*key:\s*["']9["']\s*\}\);/,
    `${name} must bind key 9 to native audio replay`,
  );
}

console.log("TF Obsidian native audio contract tests passed");
