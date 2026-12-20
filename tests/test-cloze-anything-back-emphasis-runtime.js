
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright";

const read = path => fs.readFileSync(new URL("../" + path, import.meta.url), "utf8");
const runtime = name => read("packages/cloze_anything/" + name);
const modern = runtime("_cloze_anything_0.5.js");
const basic = runtime("_cloze_anything_0.4.js");
const blur = runtime("_cloze_anything_blur_0.1.js");
const sharedCss = read("src/styles/card-base-shared.css");
const tfCss = read("note_types/TF/styles/model.css").replace(/@import[^;]+;/g, "");
const tfBack = read("note_types/TF/TF_reversed_clozeanything1_02_back.html");
const gvFront = read("note_types/german_vocab/german_vocab_other_2_01_front.html");
const gvBack = read("note_types/german_vocab/german_vocab_other_2_02_back.html");
const example = '<p><i>Context</i> ((c1::first::a hint)), |(c2::<a href="#answer">second</a>|) and INSTARTc2::again::INEND.</p>' +
  'INSTARTc3::<p>Third paragraph</p>INEND';

function fillTemplate(source, fields) {
  return source
    .replace(/\{\{#wave\}\}[\s\S]*?\{\{\/wave\}\}/g, "")
    .replace(/<script\b[\s\S]*?<\/script>|<link\b[^>]*>/gi, "")
    .replace(/\{\{([^}]+)\}\}/g, (_match, field) => fields[field] ?? "");
}

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  // Older blur forks fetch this optional media file as a relative URL.
  await page.route("https://cloze.invalid/**", route => route.fulfill({
    status: 200, contentType: "text/html", body: "<!doctype html><html></html>",
  }));

  async function render(content, script, css = "") {
    await page.goto("https://cloze.invalid/card");
    await page.setContent("<style>" + sharedCss + css + "</style>" + content);
    if (script) await page.addScriptTag({ content: script });
  }

  async function styles(selector) {
    return page.locator(selector).evaluateAll(elements => elements.map(element => {
      const css = getComputedStyle(element);
      return [element.textContent.trim(), css.opacity, css.textDecorationLine];
    }));
  }

  async function assertBack() {
    assert.deepEqual(await styles("#cloze .current-cloze"), [
      ["second", "1", "underline"], ["again", "1", "underline"],
    ]);
    assert.deepEqual(await styles("#cloze .cloze-anything-other"), [
      ["first", "0.65", "none"], ["Third paragraph", "0.65", "none"],
    ]);
    assert.deepEqual(await styles("#cloze i"), [["Context", "1", "none"]]);
    assert.equal(await page.locator("#cloze .current-cloze a").getAttribute("href"), "#answer");
    assert.equal(await page.locator("#cloze div.cloze-anything-other > p").count(), 1);
    assert.doesNotMatch(await page.locator("#cloze").textContent(), /\[\.\.\.\]|a hint|INSTART|::/);
  }

  // Render the configured TF reverse-family back and the GV FrontSide pattern.
  assert.match(tfBack, /id="back"/);
  assert.match(tfBack, /src="_cloze_anything_0\.5\.js"/);
  await render(fillTemplate(tfBack, {
    Card: "TF_reversed_clozeanything2", nodeid: "test-tf-back", "edit:Q": example,
  }), modern, tfCss);
  await assertBack();

  // GV often uses inline content in its FrontSide and strips Anki's document wrappers.
  const gv = fillTemplate(gvFront, { Card: "OTHER_2", "edit:other_2": example })
    .replace(/<!doctype html>|<\/?(?:html|head|body)\b[^>]*>|<meta\b[^>]*>/gi, "");
  assert.match(gvBack, /id="back"/);
  assert.match(gvFront, /src="_cloze_anything_0\.5\.js"/);
  await render(fillTemplate(gvBack, { FrontSide: gv }), modern);
  await assertBack();

  const root = '<div id="cloze" data-card="Card 2" data-cloze-profile="basic">' + example + '</div>';
  for (const script of [basic, blur]) {
    await render('<div id="back">' + root + '</div>', script);
    await assertBack();
  }
  await render(root, modern);
  assert.equal(await page.locator(".cloze-anything-other").count(), 0, "question content must not be dimmed");
  assert.equal(await page.locator(".cloze-anything-unit--hidden").count(), 2);
  assert.equal(await page.locator("#cloze i").textContent(), "Context");
  await page.locator(".cloze-anything-controls button").click();
  assert.equal(await page.locator(".cloze-anything-unit--revealed").count(), 1);
  assert.equal(await page.locator(".cloze-anything-other").count(), 0, "progressive reveal still leaves other content alone");
  await page.locator(".cloze-anything-controls button").click();
  await page.locator(".cloze-anything-controls button").click();
  assert.equal(await page.locator("#cloze").getAttribute("data-cloze-phase"), "answer");
  await assertBack();


  // Test diagram rendering before and after the Cloze Anything runtime processes markers.
  // Emit identical labels in order to catch wrongly reused text rather than occurrence ownership.
  const mermaidStub = 'window.mermaid={initialize(){},async render(_id,source){return {svg:' +
    '\'<svg xmlns="http://www.w3.org/2000/svg"><g class="node"><foreignObject width="400" height="80"><div xmlns="http://www.w3.org/1999/xhtml"><span class="nodeLabel">\' + source + \'</span></div></foreignObject></g></svg>\'};}};';
  const diagram = '<div id="back"><div id="cloze" data-card="TF_clozeanything2" data-cloze-profile="tf">' +
    '<pre><code class="mermaid">INSTARTc1::same::INEND vs INSTARTc2::same::INEND</code></pre></div></div>';
  for (const script of [null, modern]) {
    await render(diagram, script);
    await page.addScriptTag({ content: mermaidStub });
    await page.addScriptTag({ content: read("src/mermaidRenderer.js") });
    await page.waitForSelector(".mermaid svg");
    assert.deepEqual(await styles(".mermaid .nodeLabel > span"), [
      ["same", "0.65", "none"], ["same", "1", "underline"],
    ]);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

console.log("Cloze Anything answer roles: TF, German Vocab, legacy, blur, and Mermaid passed.");
