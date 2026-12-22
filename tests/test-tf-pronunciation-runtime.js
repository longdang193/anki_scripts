import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";

const read = path => fs.readFile(new URL(path, import.meta.url), "utf8");
const noteTypes = JSON.parse(await read("../tools/note-type-config.json")).note_types.tf_obsidian_v2;
for (const filename of new Set(noteTypes.templates.flatMap(card => [card.front_template, card.back_template]))) {
  assert.match(await read("../note_types/TF/" + filename), /initTfPronunciationTooltips\(\)/, filename);
}
const assets = new Map(await Promise.all(Object.entries({
  "_cloze_anything_0.5.js": "../packages/cloze_anything/_cloze_anything_0.5.js",
  "_tfPronunciationTooltips.js": "../src/tfPronunciationTooltips.js",
  "_pronunciationTooltips.js": "../src/pronunciationTooltips.js",
  "_domUtils.js": "../src/domUtils.js",
  "_audioReplay.js": "../src/audioReplay.js",
  "_matching_shared.js": "../packages/matching/_matching_shared.js",
  "_matching_front.js": "../packages/matching/_matching_front.js",
}).map(async ([name, file]) => [name, await read(file)])));
const front = await read("../note_types/TF/TF_clozeanything1_01_front.html");
const back = await read("../note_types/TF/TF_clozeanything1_02_back.html");
function render(template, fields) {
  const section = /\{\{([#^])(\w+)\}\}((?:(?!\{\{[#^/])[\s\S])*)\{\{\/\2\}\}/g;
  while (template.includes("{{/")) {
    const next = template.replace(section, (_, mode, name, contents) =>
      (mode === "#") === Boolean(fields[name]) ? contents : "");
    assert.notEqual(next, template);
    template = next;
  }
  return template.replace(/\{\{(?:edit:)?(\w+)\}\}/g, (_, name) => fields[name] ?? "");
}

const fields = {
  Card: "TF_clozeanything1", nodeid: "pronunciation-note",
  Q: "Visible [(vɪz)] INSTARTc1::answer [(secret-(ipa))]::INEND <pre><code>[(raw)]</code></pre>",
  A: "Answer detail [(a)]",
  E: "<strong>Explanation</strong> [(e)]",
};
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("https://tf-pronunciation.test/**", route => {
    const name = new URL(route.request().url()).pathname.slice(1);
    if (assets.has(name)) return route.fulfill({ contentType: "text/javascript", body: assets.get(name) });
    if (name.endsWith(".js")) return route.fulfill({ contentType: "text/javascript", body: "" });
    const data = name === "matching" ? { ...fields, Q: "Prompt", items: "Group [(g)]::Item [(i)]" } : fields;
    return route.fulfill({ contentType: "text/html; charset=utf-8", body: render(name === "back" ? back : front, data) });
  });
  await page.goto("https://tf-pronunciation.test/front");
  await page.locator("#cloze .pronunciation-tooltip").waitFor();
  assert.equal(await page.locator("#cloze .tooltiptext").count(), 1);
  assert.equal(await page.locator("#cloze code").textContent(), "[(raw)]");
  assert.doesNotMatch(await page.locator("#cloze").textContent(), /secret-\(ipa\)/);
  await page.locator(".cloze-anything-input").fill("answer");
  await page.goto("https://tf-pronunciation.test/back");
  await page.locator(".cloze-anything-input-answer--correct").waitFor();
  assert.equal(await page.locator("#cloze-question-source .tooltiptext").allTextContents().then(x=>x.join(" ")), "vɪz secret-(ipa)");
  await page.locator("[data-tf-pronunciation] .tooltiptext").first().waitFor({ state: "attached" });
  assert.equal(await page.locator("#cloze .tooltiptext").textContent(), "a");
  assert.deepEqual(await page.locator("[data-tf-pronunciation] .tooltiptext").allTextContents(), ["e"]);
  await page.goto("https://tf-pronunciation.test/matching");
  const chip = page.locator(".tf-chip");
  await chip.locator(".pronunciation-tooltip").waitFor();
  await chip.locator(".pronunciation-tooltip").click();
  assert.equal(await page.locator(".tf-col-drop .tf-chip").count(), 0, "tooltip tap must not assign item");
  assert.match(await page.locator("#tf-items-raw").textContent(), /Group \[\(g\)\]::Item \[\(i\)\]/);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
console.log("TF pronunciation renders on cloze and matching cards without exposing or grading IPA");
