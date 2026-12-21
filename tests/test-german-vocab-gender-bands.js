import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";

const read = file => fs.readFile(new URL("../" + file, import.meta.url), "utf8");
const { note_types: models } = JSON.parse(await read("tools/note-type-config.json"));
const css = await read("note_types/german_vocab/styles/card-components.css");
const links = new Set(models.vocab_german_v3.templates.map(t => t.back_template));
const colors = { der: "rgb(0, 29, 108)", die: "rgb(198, 40, 93)", das: "rgb(103, 58, 183)" };
const singulars = Object.keys(colors);
const cases = [
  ["die/der", "die", "der"], ["der/die", "der", "die"], ["der/das", "der", "das"],
  ["das/der", "das", "der"], ["die/das", "die", "das"], ["das/die", "das", "die"],
  [" Die / Der ", "die", "der"],
  ...singulars.map(article => [article, article]),
  ["plural", "plural"], ["die (Plural)", "plural"], ["unbekannt", "fallback"],
];
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const usedNormalizers = new Set();
  for (const file of links) {
    const template = await read("note_types/german_vocab/" + file);
    if (!template.includes("gv-gender-band")) continue;
    assert.ok(template.includes('_gv_card-components.css'), file + " must load the shared badge styles");
    const normalize = template.match(/document\.querySelectorAll\("\.gv-gender-band"\)\.forEach\(\(el\) => \{[\s\S]+?\n\s*\}\);/)?.[0];
    assert.ok(normalize, file + " must normalize the display text");
    usedNormalizers.add(normalize.trim().replace(/\s+/g, " "));
    await page.setContent(
      '<style>:root{--gv-color-accent: rgb(255, 170, 0);}' + css + "</style>" +
      cases.map(([label]) => '<span class="gv-gender-band" data-gender="' + label + '">' + label + "</span>").join("")
    );
    await page.addScriptTag({ content: normalize });
    const results = await page.locator(".gv-gender-band").evaluateAll(nodes => nodes.map(node => {
      const style = getComputedStyle(node);
      return [node.dataset.gender, style.backgroundColor, style.backgroundImage];
    }));
    for (const [i, [label, first, second]] of cases.entries()) {
      const [normalized, backgroundColor, backgroundImage] = results[i];
      assert.equal(normalized, label.toLowerCase().replace(/\s+/g, ""));
      if (second) {
        assert.equal(backgroundImage, "linear-gradient(to right, " + colors[first] + " 50%, " + colors[second] + " 50%)", file + ": " + label);
      } else {
        const color = colors[first] ?? (first === "plural" ? "rgb(69, 90, 100)" : "rgb(255, 170, 0)");
        assert.equal(backgroundImage, "none", file + ": " + label);
        assert.equal(backgroundColor, color, file + ": " + label);
      }
    }
  }
  assert.equal(usedNormalizers.size, 1, "the badge tests must cover the shared normalizer across card backs");
} finally {
  await browser.close();
}
console.log("All six ordered German gender pairs render as separate 50/50 colors");
