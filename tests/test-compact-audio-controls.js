import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium, devices } from "playwright";

const read = file => fs.readFile(new URL("../" + file, import.meta.url), "utf8");
const { note_types: models } = JSON.parse(await read("tools/note-type-config.json"));
const cssFile = "src/styles/card-base-shared.css";
const shared = await read(cssFile);
const sharedImport = /@import\s+url\(["']_card-base-shared\.css["']\)/;
const packages = {
  _gv_: "german_vocab",
  _ls2_: "listening_2",
  _sa2_: "speaking_a2",
};
let sides = 0;
const nativeRows = [];
for (const model of Object.values(models)) {
  const pkg = "note_types/" + model.package + "/";
  const style = model.styling_file ? await read(pkg + model.styling_file) : "";
  for (const card of model.templates) {
    for (const side of ["front_template", "back_template"]) {
      const file = card[side];
      if (!file) continue;
      const html = await read(pkg + file);
      const base = html.match(/href="(_(?:gv|ls2|sa2)_)card-base\.css"/)?.[1];
      assert.ok(sharedImport.test(style) || (base && sharedImport.test(
        await read("note_types/" + packages[base] + "/styles/card-base.css")
      )), pkg + file + " must load compact audio styles");
      sides++;
      if (model.package === "german_vocab" && html.includes("{{word_audio}}")) {
        const [row] = html.match(/<div class="gv-primary-audio">[^\r\n]+/) ?? [];
        assert.ok(row, pkg + file + " must group its primary clips");
        nativeRows.push(row);
      }
    }
  }
}

assert.equal(nativeRows.length, 10);
assert.equal(new Set(nativeRows).size, 1, "all primary replay pairs use the same markup");
const vocabCss = await read("note_types/german_vocab/styles/card-base.css");
const vocabComponents = await read("note_types/german_vocab/styles/card-components.css");
const wave = await read("packages/wavesurfer_anki/src/_player.css");
const listeningCss = await read("note_types/listening_2/styles/card-base.css");
// Anki Desktop's installed reviewer.css defines these native defaults. Use
// its actual stylesheet when supplied; the fixture keeps CI reproducible.
const reviewerCss = process.env.ANKI_REVIEWER_CSS
  ? await fs.readFile(process.env.ANKI_REVIEWER_CSS, "utf8")
  : "button{margin:1em .5em}.replay-button{text-decoration:none;display:inline-flex;vertical-align:middle;margin:3px}.replay-button svg{width:40px;height:40px}";
const browser = await chromium.launch();
try {
  for (const android of [false, true]) {
    const page = await browser.newPage(android ? devices["Pixel 7"] : { viewport: { width: 1200, height: 800 } });
    await page.setContent("<!doctype html><meta name='viewport' content='width=device-width, initial-scale=1'>" +
      "<style>" + shared + listeningCss.replace(/@import[^;]+;/g, "") + wave + "</style>" +
      '<div class="card nightMode">' +
      '<a class="replay-button soundLink" href="#" aria-label="Desktop replay"><svg width="40" height="40"></svg></a>' +
      '<a class="replaybutton" href="#" aria-label="Mobile replay">Play</a>' +
      '<button data-gv-audio-group="word" aria-label="Word audio"><svg width="18" height="18"></svg></button>' +
      '<button data-gv-audio-group="sentence" hidden>Hidden clip</button>' +
      '<div class="custom-player"><button id="playBtn">Play audio</button></div>' +
      '<div id="playerContainer"><button id="playPauseButton">Play/Pause (K)</button>' +
      '<button id="prevMarkButton">Previous</button></div></div>');
    const controls = page.locator("a, button").filter({ visible: true });
    const first = await page.locator("a").first().evaluate(node => getComputedStyle(node, "::before").maskImage);
    assert.ok(first.includes("%3Csvg") || first.includes("<svg"), "play glyph must be present");
    for (const node of await controls.all()) {
      if (await node.getAttribute("id") === "prevMarkButton") continue;
      const size = await node.evaluate(el => ({
        width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height,
        icon: getComputedStyle(el, "::before").width, glyph: getComputedStyle(el, "::before").maskImage,
        background: getComputedStyle(el).backgroundColor, color: getComputedStyle(el).color,
      }));
      const waveformPlay = await node.getAttribute("id") === "playPauseButton";
      if (android && waveformPlay) {
        const restart = await page.locator("#prevMarkButton").boundingBox();
        console.log("Mobile waveform Play/Restart geometry", size.width, size.height, restart.width, restart.height);
        assert.ok(Math.abs(size.width - restart.width) < 1, "waveform Play fills the same-width grid cell as Restart");
        assert.ok(Math.abs(size.height - restart.height) < 1 && size.height >= 58, "waveform Play and Restart have equal touch target heights");
        assert.equal(size.icon, "28px");
        assert.equal(await node.evaluate(el => getComputedStyle(el).borderTopWidth), "2px");
      } else {
        assert.deepEqual([size.width, size.height], android ? [44, 44] : [32, 32]);
        assert.equal(size.icon, "18px");
      }
      assert.equal(size.glyph, first);
      assert.equal(size.background, "rgba(0, 0, 0, 0)");
      assert.equal(size.color, "rgb(245, 245, 245)");
    }
    assert.equal(await page.locator("button[hidden]").isVisible(), false);
    await page.locator("#playBtn, #playPauseButton").evaluateAll(nodes => nodes.forEach(el => el.dataset.playing = "true"));
    for (const id of ["#playBtn", "#playPauseButton"]) {
      const pause = await page.locator(id).evaluate(node => getComputedStyle(node, "::before").maskImage);
      assert.notEqual(pause, first);
      assert.notEqual(pause, "none");
    }
    assert.notEqual(await page.locator("#prevMarkButton").evaluate(el => el.getBoundingClientRect().width), android ? 44 : 32);
    let nativeClicks = 0;
    await page.exposeFunction("recordReplay", () => { nativeClicks++; });
    await page.locator("a").first().evaluate(el => el.addEventListener("click", e => {
      e.preventDefault();
      recordReplay();
    }));
    await page.getByRole("link", { name: "Desktop replay" }).click();
    assert.equal(nativeClicks, 1, "the native replay target still receives the click");
    for (const fields of [[], ["de_1_audio"], ["word_audio"], ["de_1_audio", "word_audio"]]) {
      const row = nativeRows[0]
        .replace(/{{#(de_1_audio|word_audio)}}(.*?){{\/\1}}/g, (_match, field, body) => fields.includes(field) ? body : "")
        .replace(/{{(de_1_audio|word_audio)}}/g, (_match, field) => (
          '<a href="#" class="replay-button" aria-label="' + field + '">Play</a>'
        ));
      await page.setContent("<!doctype html><meta name='viewport' content='width=device-width, initial-scale=1'>" +
        "<style>" + reviewerCss + shared + vocabCss.replace(/@import[^;]+;/g, "") + vocabComponents + "</style>" +
        '<div class="card nightMode"><section class="gv-card">' + row + '</section>' +
        '<section class="gv-card"><div data-gv-play-forward-audio ' +
        (fields.includes("de_1_audio") ? 'data-sentence-audio="1" ' : '') +
        (fields.includes("word_audio") ? 'data-word-audio="1" ' : '') + '>' +
        fields.map(field => '<button data-gv-audio-group="' + (field === "de_1_audio" ? "sentence" : "word") + '"></button>').join("") +
        '</div></section></div>');
      const wrapper = page.locator(".gv-primary-audio");
      assert.equal(await wrapper.isVisible(), fields.length > 0);
      assert.equal(await wrapper.getByRole("link").count(), fields.length);
      const boxes = await wrapper.getByRole("link").evaluateAll(els => els.map(el => {
        const {x, y, width} = el.getBoundingClientRect();
        return [el.getAttribute("aria-label"), x, y, width];
      }));
      assert.deepEqual(boxes.map(box => box[0]), fields);
      if (boxes.length === 2) {
        assert.equal(boxes[0][2], boxes[1][2], "sentence and word controls belong on one row");
        assert.ok(boxes[1][1] > boxes[0][1]);
      }
      assert.ok(boxes.every(box => box[3] === (android ? 44 : 32)));
      const adaptiveBoxes = await page.locator("[data-gv-audio-group]").evaluateAll(els => els.map(el => {
        const {x, width} = el.getBoundingClientRect();
        return [x, width];
      }));
      assert.deepEqual(adaptiveBoxes, boxes.map(box => [box[1], box[3]]),
        "native back and adaptive front controls must have identical horizontal geometry under reviewer.css");
      if (boxes.length === 2) {
        assert.equal(boxes[1][1] - boxes[0][1], (android ? 44 : 32) + 2,
          "the row gap, not Anki's native margins, must determine center spacing");
      }
    }
    await page.close();
  }

  // The card model imports shared styles independently of the waveform media
  // link. Both link orders must keep the larger mobile Play target, including
  // light mode and narrow phones. A missing shared stylesheet retains text.
  const narrow = await browser.newPage({ ...devices["Pixel 7"], viewport: { width: 320, height: 640 } });
  for (const style of [shared + wave, wave + shared, wave]) {
    await narrow.setContent(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${style}</style>` +
      '<body class="card"><a class="replay-button" href="#">Replay</a><div id="playerContainer"><div id="controls">' +
      '<button id="playPauseButton" type="button">Play/Pause (k)</button><button id="prevMarkButton" type="button">Restart (h)</button></div></div></body>');
    const sizes = await narrow.evaluate(() => {
      const p = document.querySelector("#playPauseButton"), r = document.querySelector("#prevMarkButton");
      return {play:p.getBoundingClientRect().toJSON(),restart:r.getBoundingClientRect().toJSON(),
        font:getComputedStyle(p).fontSize, glyph:getComputedStyle(p,"::before").content,
        scrollWidth:document.documentElement.scrollWidth};
    });
    assert.ok(Math.abs(sizes.play.width-sizes.restart.width)<1);
    assert.ok(Math.abs(sizes.play.height-sizes.restart.height)<1);
    assert.equal(sizes.scrollWidth,320);
    assert.equal(sizes.font,style===wave?"22px":"0px");
    assert.equal(sizes.glyph,style===wave?"none":'""');
    if(style!==wave) assert.equal((await narrow.locator("a").boundingBox()).width,44);
  }
  await narrow.close();

  // Run the deployed Listening template's own player handler and hotkey.
  const listeningPage = await browser.newPage();
  const listeningFront = await read("note_types/listening_2/1-front.html");
  await listeningPage.route("https://listening.test/**", route => {
    const file = new URL(route.request().url()).pathname;
    if (file !== "/") return route.fulfill({ status: 404 });
    return route.fulfill({ contentType: "text/html; charset=utf-8", body:
      "<!doctype html><script>" +
      "var playing = false;" +
      "Object.defineProperty(HTMLMediaElement.prototype, 'paused', {get: () => !playing});" +
      "HTMLMediaElement.prototype.play = function() { playing = true; this.dispatchEvent(new Event('play')); return Promise.resolve(); };" +
      "HTMLMediaElement.prototype.pause = function() { playing = false; this.dispatchEvent(new Event('pause')); };" +
      "</script>" + listeningFront.replace(/\{\{[^}]+\}\}/g, "") });
  });
  await listeningPage.goto("https://listening.test");
  await listeningPage.waitForFunction(() => typeof document.querySelector("#playBtn")?.onclick === "function");
  await listeningPage.getByRole("button", { name: "Play audio" }).click();
  assert.equal(await listeningPage.getByRole("button", { name: "Pause audio" }).getAttribute("data-playing"), "true");
  await listeningPage.keyboard.press("j");
  assert.equal(await listeningPage.getByRole("button", { name: "Play audio" }).getAttribute("data-playing"), "false");

} finally {
  await browser.close();
}
console.log("Compact play styles load on " + sides + " configured front/back templates");
