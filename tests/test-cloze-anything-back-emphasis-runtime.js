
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

  async function assertSubtleUnderline(selector) {
    const marks = await page.locator(selector).evaluateAll(elements => elements.map(element => [
      getComputedStyle(element).color,
      getComputedStyle(element.parentElement).color,
      getComputedStyle(element).textDecorationColor,
    ]));
    assert.ok(marks.length > 0);
    for (const [text, parent, underline] of marks) {
      assert.equal(text, parent, "inactive clozes keep the normal text color");
      assert.equal(underline, "rgba(255, 204, 0, 0.4)", "only the underline is muted");
    }
  }

  async function assertBack() {
    assert.deepEqual(await styles("#cloze .current-cloze"), [
      ["second", "1", "underline"], ["again", "1", "underline"],
    ]);
    assert.deepEqual(await styles("#cloze .cloze-anything-other"), [
      ["first", "1", "underline"], ["Third paragraph", "1", "underline"],
    ]);
    assert.deepEqual(await styles("#cloze i"), [["Context", "1", "none"]]);
    await assertSubtleUnderline("#cloze .cloze-anything-other");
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


  // Mermaid may put B before A in its output despite A preceding B in the source.
  // Both clozes have identical text; only their occurrence identity distinguishes them.
  const reorderedMermaidStub = String(function () {
    window.mermaid = {
      initialize() {},
      async render(_id, source) {
        const labels = [...source.matchAll(/([AB])\[([^\]]+)\]/g)].reverse();
        const nodes = labels.map(([, id, text]) => {
          // Split the current label across text nodes to exercise Range replacement as well.
          const label = id === "B" && window.__splitCurrent ? text.replace("same", "<tspan>sa</tspan><tspan>me</tspan>") : text;
          return '<g class="node" data-source-id="' + id + '"><text class="nodeLabel">' + label + '</text></g>';
        }).join("");
        return { svg: '<svg xmlns="http://www.w3.org/2000/svg">' + nodes + '</svg>' };
      },
    };
  });
  const diagram = '<div id="back"><div id="cloze" data-card="TF_clozeanything2" data-cloze-profile="tf">' +
    '<pre><code class="mermaid">flowchart LR; A[INSTARTc1::same::INEND] --&gt; B[INSTARTc2::same::INEND]</code></pre></div></div>';
  const mixed = diagram.replace("INSTARTc2::same::INEND", '<span class="current-cloze">same</span>');
  for (const [content, script, split] of [
    [diagram, null, false],
    [diagram, modern, false],
    [diagram, modern, true],
    [mixed, null, true],
  ]) {
    await render(content, script);
    await page.addScriptTag({ content: "window.__splitCurrent=" + split + ";(" + reorderedMermaidStub + ")();" });
    await page.addScriptTag({ content: read("src/mermaidRenderer.js") });
    await page.waitForSelector(".mermaid svg");
    assert.deepEqual(await page.locator(".mermaid [data-source-id]").evaluateAll(
      nodes => nodes.map(node => node.getAttribute("data-source-id")),
    ), ["B", "A"], "fixture must reorder the rendered nodes");
    assert.deepEqual(await styles('.mermaid [data-source-id="A"] .cloze-anything-other'), [["same", "1", "underline"]]);
    await assertSubtleUnderline(".mermaid .cloze-anything-other");
    assert.deepEqual(await styles('.mermaid [data-source-id="B"] .anki-mermaid-cloze-text'), [["same", "1", "underline"]]);
    assert.equal(await page.locator(".mermaid .nodeLabel").allTextContents().then(labels => labels.join("|")), "same|same");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

console.log("Cloze Anything answer roles: TF, German Vocab, legacy, blur, and Mermaid passed.");
