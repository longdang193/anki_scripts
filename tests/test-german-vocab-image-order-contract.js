import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const templateNames = [
  "german_vocab_card_1_02_back.html",
  "german_vocab_card_2_reversed_02_back.html",
  "german_vocab_card_5_02_back.html",
  "german_vocab_image_q_02_back.html",
  "german_vocab_other_1_02_back.html",
  "german_vocab_other_2_02_back.html",
  "german_vocab_other_3_02_back.html",
  "german_vocab_other_4_02_back.html",
  "german_vocab_other_5_02_back.html"
];

for (const filename of templateNames) {
  const template = fs.readFileSync(
    path.join(rootDir, "note_types", "german_vocab", filename),
    "utf8"
  );
  const imageStart = template.indexOf("{{#image}}");
  const imageEnd = template.indexOf("{{/image}}");
  const thinkStart = template.indexOf("{{#think}}");
  const thinkEnd = template.indexOf("{{/think}}");

  assert.ok(imageStart >= 0 && imageEnd > imageStart, `${filename} must retain its conditional image field`);
  assert.ok(thinkStart >= 0 && thinkEnd > thinkStart, `${filename} must retain its conditional THINK field`);
  assert.ok(imageStart > thinkEnd, `${filename} must render the image field after THINK`);
}

console.log("German vocab image ordering contract tests passed");
