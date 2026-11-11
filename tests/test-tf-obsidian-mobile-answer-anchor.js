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
    /<div class=["']tf-answer-block["']>\s*<hr>\s*<hr\s+id=["']answer["']\s*>[\s\S]*?\{\{edit:A\}\}/,
    `${name} must keep separate desktop and mobile answer dividers with {{A}} in one answer block`,
  );
  assert.ok(
    template.indexOf("{{edit:Q}}") < template.indexOf('class="tf-answer-block"'),
    `${name} must preserve desktop question-before-answer source order`,
  );
}

assert.match(
  styling,
  /\.mobile\s+#back\s+#cloze[\s\S]*display:\s*flex[\s\S]*\.mobile\s+#back\s+#cloze\s*>\s*\.tf-answer-block[\s\S]*order:\s*-1/,
  "mobile styling must move the answer block above the question on AnkiDroid",
);
assert.match(
  styling,
  /(?:^|\n)#back\s+#cloze\s*>\s*\.tf-answer-block\s*>\s*hr:first-child\s*\{[^}]*display:\s*block\s*;/m,
  "desktop styling must show the plain answer divider",
);
assert.match(
  styling,
  /(?:^|\n)#back\s+#cloze\s*>\s*\.tf-answer-block\s*>\s*#answer\s*\{[^}]*display:\s*none\s*;/m,
  "desktop styling must hide the mobile-only answer divider",
);
for (const platform of ["iphone", "ipad", "android"]) {
  assert.match(
    styling,
    new RegExp(
      `\\.${platform}\\s+#back\\s+#cloze[\\s\\S]*display:\\s*flex[\\s\\S]*\\.${platform}\\s+#back\\s+#cloze\\s*>\\s*\\.tf-answer-block[\\s\\S]*order:\\s*-1`,
    ),
    `${platform} styling must move the answer block above the question on mobile`,
  );
}
const mobileAnswerRule = styling.match(
  /(?:^|\n)(\.mobile\s+#back\s+#cloze\s*>\s*\.tf-answer-block\s*>\s*hr:first-child\s*,[\s\S]*?\.android\s+#back\s+#cloze\s*>\s*\.tf-answer-block\s*>\s*hr:first-child\s*\{[^}]*display:\s*none\s*;[\s\S]*?\.mobile\s+#back\s+#cloze\s*>\s*\.tf-answer-block\s*>\s*#answer\s*,[\s\S]*?\.android\s+#back\s+#cloze\s*>\s*\.tf-answer-block\s*>\s*#answer\s*\{[^}]*display:\s*block\s*;)/m,
);
assert.ok(mobileAnswerRule, "mobile styling must hide the plain divider and show the mobile answer divider");
for (const platform of ["mobile", "iphone", "ipad", "android"]) {
  assert.match(
    mobileAnswerRule[1],
    new RegExp(`\\.${platform}\\s+#back\\s+#cloze\\s*>\\s*\\.tf-answer-block\\s*>\\s*hr:first-child`),
    `${platform} styling must hide the plain answer divider on mobile`,
  );
  assert.match(
    mobileAnswerRule[1],
    new RegExp(`\\.${platform}\\s+#back\\s+#cloze\\s*>\\s*\\.tf-answer-block\\s*>\\s*#answer`),
    `${platform} styling must show the answer divider on mobile`,
  );
}
assert.doesNotMatch(
  styling,
  /@media\s*\([^)]*\)[\s\S]*tf-answer-block[\s\S]*order:\s*-1/,
  "answer ordering must not be enabled by viewport or input media features",
);

console.log("TF Obsidian mobile answer anchor tests passed");
