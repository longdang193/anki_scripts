import assert from "node:assert/strict";
import fs from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const clozeRuntime = fs.readFileSync(
  path.join(rootDir, "packages", "cloze_anything", "_cloze_anything_0.5.js"),
  "utf8"
);
const mermaidRenderer = fs.readFileSync(
  path.join(rootDir, "src", "mermaidRenderer.js"),
  "utf8"
);
const modelCss = fs.readFileSync(
  path.join(rootDir, "note_types", "TF", "styles", "model.css"),
  "utf8"
);
const reversedBackTemplate = fs.readFileSync(
  path.join(rootDir, "note_types", "TF", "TF_reversed_clozeanything1_02_back.html"),
  "utf8"
);

assert.match(reversedBackTemplate, /<div id="cloze"[^>]*>\s*\{\{edit:Q\}\}/);
assert.match(reversedBackTemplate, /\{\{edit:A\}\}\s*<\/div>\s*<\/div>/);

const mermaidStub = `
  globalThis.mermaid = {
    initialize() {},
    render(_id, source) {
      return Promise.resolve({
        svg: '<svg xmlns="http://www.w3.org/2000/svg"><g class="node"><foreignObject width="400" height="80"><div xmlns="http://www.w3.org/1999/xhtml"><span class="nodeLabel">' + source + '</span></div></foreignObject></g></svg>'
      });
    }
  };
`;

async function setCard(page, content) {
  await page.setContent(`<style>${modelCss}</style><main>${content}</main>`);
}

const browser = await chromium.launch({ headless: true });
const server = createServer((_request, response) => {
  response.writeHead(200, { "content-type": "text/html" });
  response.end("<!doctype html><html><body></body></html>");
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
try {
  const page = await browser.newPage();
  await page.goto(origin);
  await setCard(
    page,
    `<div id="cloze" data-card="TF_reversed_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id="reversed-regression"><pre><code class="mermaid">flowchart LR; A[INSTARTc1::diagram answer::INEND]</code></pre><hr><p>INSTARTc1::standard answer one::INEND and INSTARTc1::standard answer two::INEND</p></div>`
  );
  await page.addScriptTag({ content: clozeRuntime });
  await page.addScriptTag({ content: mermaidStub });
  await page.addScriptTag({ content: mermaidRenderer });
  await page.waitForSelector(".cloze-anything-input");
  await page.locator(".cloze-anything-input").nth(0).fill("TEST1234");
  await page.locator(".cloze-anything-input").nth(2).fill("TEST1234");

  await setCard(
    page,
    `<div id="back"></div>
     <div class="clozed-content">
       <div id="cloze" data-card="TF_reversed_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id="reversed-regression"><pre><code class="mermaid">flowchart LR; A[INSTARTc1::diagram answer::INEND]</code></pre><div class="tf-answer-block"><hr><hr id="answer"><div id="boolContainer"><p>INSTARTc1::standard answer one::INEND and INSTARTc1::standard answer two::INEND</p></div></div></div>
     </div>`
  );
  await page.addScriptTag({ content: clozeRuntime });
  await page.addScriptTag({ content: mermaidRenderer });
  await page.waitForTimeout(200);

  assert.equal(
    await page.locator("#cloze .cloze-anything-input-answer").count(),
    2,
    "reversed back must render typed answers in both cloze fields"
  );
  assert.equal(
    await page.locator("#cloze .mermaid .cloze-anything-input-answer").textContent(),
    "TEST1234",
    "reversed back diagrams must preserve the submitted answer text"
  );
  assert.equal(
    await page.locator("#cloze p .cloze-anything-input-answer").textContent(),
    "TEST1234",
    "reversed back standard clozes must preserve the submitted answer text"
  );

  assert.equal(
    await page.locator("#cloze .current-cloze").first().evaluate((element) => getComputedStyle(element).textDecorationLine),
    "underline",
    "standard back clozes must use the same underline treatment"
  );
  assert.equal(
    await page.locator("#cloze .mermaid .anki-mermaid-cloze-text").first().evaluate((element) => getComputedStyle(element).textDecorationColor),
    await page.locator("#cloze .current-cloze").first().evaluate((element) => getComputedStyle(element).textDecorationColor),
    "diagram and standard back clozes must use the same underline color"
  );
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

console.log("Reversed ClozeAnything regression tests passed");
