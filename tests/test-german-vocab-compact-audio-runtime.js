import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";

const read = (file) => fs.readFile(new URL(file, import.meta.url), "utf8");
const manifest = JSON.parse(await read("../tools/note-type-config.json"));
const model = manifest.note_types.vocab_german_v3;
const [modelCss, baseCss, playerCss, card] = await Promise.all([
  read("../note_types/" + model.package + "/" + model.styling_file),
  read("../note_types/german_vocab/styles/card-base.css"),
  read("../packages/wavesurfer_anki/src/_player.css"),
  read("../note_types/german_vocab/" + model.templates.find((entry) => entry.template_name === "WORD").front_template),
]);
const replay = '<a class="replay-button soundLink" href="#" aria-label="Replay audio"><svg viewBox="0 0 64 64" width="64" height="64"><circle cx="32" cy="32" r="31"/></svg></a>';
const player = card.slice(card.indexOf('<div id="playerContainer">'), card.lastIndexOf('<script type="module">'));
assert.match(player, /id="playPauseButton"/);

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const [width, nativeTarget, waveformTarget] of [[1200, 24, 26], [390, 32, 44]]) {
    await page.setViewportSize({ width, height: 800 });
    // The model CSS precedes the linked per-card and waveform assets in Anki.
    await page.setContent('<!doctype html><meta charset="utf-8"><style>' +
      modelCss + '</style><body class="card"><style>' +
      baseCss + '</style><style>' + playerCss + '</style>' +
      card.match(/<div class="gv-context-audio[^\n]+/)[0].replace("{{de_1_audio}}", replay) + player);
    const native = await page.getByRole("link", { name: "Replay audio" }).boundingBox();
    const icon = await page.locator(".replay-button svg").boundingBox();
    assert.equal(native.width, nativeTarget, "native control retains a usable target");
    assert.equal(native.height, nativeTarget);
    assert.deepEqual([icon.width, icon.height], [16, 16]);

    const play = await page.locator("#playPauseButton").boundingBox();
    assert.equal(play.height, waveformTarget, "waveform control is compact");
    assert.ok(play.width < 120, "Play/Pause does not fill the mobile column");
    if (width < 768) {
      const prev = await page.locator("#prevMarkButton").boundingBox();
      assert.ok(prev.height >= 58, "Prev Mark retains its original minimum touch target");
      assert.ok(play.x + play.width <= prev.x, "compact controls do not overlap");
    }
  }
} finally {
  await browser.close();
}
console.log("German vocab compact audio layout passed on desktop and mobile");