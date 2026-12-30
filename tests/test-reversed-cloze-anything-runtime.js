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
const reversedFrontTemplates = [1, 2, 3].map((index) => ({
  card: `TF_reversed_clozeanything${index}`,
  source: fs.readFileSync(
    path.join(rootDir, "note_types", "TF", `TF_reversed_clozeanything${index}_01_front.html`),
    "utf8"
  ),
}));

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

function renderTemplate(template, { card, question, answer, nodeid }) {
  return template
    .replace(/\{\{#wave\}\}[\s\S]*?\{\{\/wave\}\}/g, "")
    .replace(/\{\{#[^}]+\}\}|\{\{\/[^}]+\}\}/g, "")
    .replace(/\{\{edit:Q\}\}/g, question)
    .replace(/\{\{edit:A\}\}/g, answer)
    .replace(/\{\{Card\}\}/g, card)
    .replace(/\{\{nodeid\}\}/g, nodeid)
    .replace(/\{\{[^}]+\}\}/g, "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<link\b[^>]*>/gi, "");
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
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error));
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

  for (const { card, source: frontTemplate } of reversedFrontTemplates) {
    const clozeNum = card.at(-1);
    const question = `<pre><code class="mermaid">flowchart LR; A[INSTARTc${clozeNum}::diagram answer::INEND]</code></pre>`;
    const answer = `<p>INSTARTc${clozeNum}::standard answer one::INEND and INSTARTc${clozeNum}::standard answer two::INEND</p>`;
    const values = { card, question, answer, nodeid: `canonical-${clozeNum}` };

    assert.match(frontTemplate, /\{\{edit:Q\}\}/, `${card} front must own Q`);
    assert.match(frontTemplate, /\{\{edit:A\}\}/, `${card} front must own A`);
    await setCard(page, renderTemplate(frontTemplate, values));
    await page.addScriptTag({ content: clozeRuntime });
    await page.addScriptTag({ content: mermaidStub });
    await page.addScriptTag({ content: mermaidRenderer });
    await page.waitForSelector(".cloze-anything-input");
    await page.locator(".cloze-anything-input").nth(0).fill("TEST1234");
    await page.locator(".cloze-anything-input").nth(2).fill("TEST1234");

    await setCard(page, renderTemplate(reversedBackTemplate, values));
    await page.addScriptTag({ content: clozeRuntime });
    await page.addScriptTag({ content: mermaidRenderer });
    await page.waitForSelector("#cloze .mermaid svg");
    await page.waitForSelector("#cloze .cloze-anything-input-answer");
    assert.equal(
      await page.locator("#cloze .mermaid .cloze-anything-input-answer").textContent(),
      "TEST1234",
      `${card} shared back must preserve the submitted diagram answer`
    );
    assert.equal(
      await page.locator("#cloze p .cloze-anything-input-answer").first().textContent(),
      "TEST1234",
      `${card} shared back must preserve the submitted standard answer`
    );
  }
  for (const {card,source:frontTemplate} of reversedFrontTemplates.slice(0,2)) {
    const n=Number(card.at(-1));
    const answer=n===1
      ? "INSTART-<i>c1</i>::avoid INSTART-c2::<b>duration</b>-based::<i>c2</i>-INEND timers::c1-INEND"
      : "<i>INSTART-</i>c1::avoid INSTART-<b>c2::<i>duration</i></b>-based::<i>c2-</i>INEND timers::c1-INEND";
    const values={card,question:"Prompt",answer,nodeid:`numbered-${n}`};
    await setCard(page,renderTemplate(frontTemplate,values));
    await page.addScriptTag({content:clozeRuntime});
    await page.waitForSelector(".cloze-anything-input",{timeout:1000});
    assert.equal(await page.locator(".cloze-anything-input").count(),1);
    const questionText=await page.locator("#cloze").innerText();
    assert.doesNotMatch(questionText,/duration|INSTART|-INEND/);
    if (n===1) assert.doesNotMatch(questionText,/avoid|timers/);
    else assert.match(questionText,/avoid\s+timers/);
    await page.locator(".cloze-anything-input").fill(n===1?"avoid duration-based timers":"duration-based");
    await setCard(page,renderTemplate(reversedBackTemplate,values));
    await page.addScriptTag({content:clozeRuntime});
    assert.equal(await page.locator("#cloze .current-cloze").textContent(),n===1?"avoid duration-based timers":"duration-based");
    assert.equal(await page.locator("#cloze .current-cloze b").textContent(),"duration");
    if (n===2) assert.equal(await page.locator("#cloze .current-cloze b i").textContent(),"duration");
    assert.equal(await page.locator("#cloze .cloze-anything-input-answer--correct").count(),1);
  }
  const literal="INSTART-c1::outer ((c2::inside)) missing";
  const {card,source:frontTemplate}=reversedFrontTemplates[1];
  await setCard(page,renderTemplate(frontTemplate,{card,question:"Prompt",answer:literal,nodeid:"malformed-numbered"}));
  await page.addScriptTag({content:clozeRuntime});
  assert.equal(await page.locator(".cloze-anything-input").count(),0);
  assert.ok((await page.locator("#cloze").innerText()).includes(literal));
  const recovered=literal+"::c3-INEND INSTART-c2::independent::c2-INEND";
  await setCard(page,renderTemplate(frontTemplate,{card,question:"Prompt",answer:recovered,nodeid:"recovered-numbered"}));
  await page.addScriptTag({content:clozeRuntime});
  assert.equal(await page.locator(".cloze-anything-input").count(),1);
  const recoveredText=await page.locator("#cloze").innerText();
  assert.ok(recoveredText.includes(literal+"::c3-INEND"));
  assert.doesNotMatch(recoveredText,/independent/);
  assert.deepEqual(pageErrors, [], "canonical reversed templates must not emit browser page errors");

  const duplicateProcessedPage = await browser.newPage();
  const duplicatePageErrors = [];
  duplicateProcessedPage.on("pageerror", (error) => duplicatePageErrors.push(error));
  await duplicateProcessedPage.goto(origin);
  await setCard(
    duplicateProcessedPage,
    `<div id="back"></div><div id="cloze" data-card="TF_clozeanything1"><pre><code class="mermaid">flowchart LR; A[<span class="cloze-anything-input-answer cloze-anything-input-answer--incorrect" data-cloze-input-index="4">same answer</span>] --&gt; B[<span class="current-cloze">same answer</span>]</code></pre></div>`
  );
  await duplicateProcessedPage.addScriptTag({ content: `
    globalThis.mermaid = {
      initialize() {},
      render(_id, source) {
        const labels = [...source.matchAll(/([AB])\\[([^\\]]+)\\]/g)].reverse();
        const nodes = labels.map(([, id, text]) =>
          '<g class="node" data-source-id="' + id + '"><foreignObject width="300" height="80"><div xmlns="http://www.w3.org/1999/xhtml"><span class="nodeLabel">' + text + '</span></div></foreignObject></g>'
        ).join('');
        return Promise.resolve({ svg: '<svg xmlns="http://www.w3.org/2000/svg">' + nodes + '</svg>' });
      }
    };
  ` });
  await duplicateProcessedPage.addScriptTag({ content: mermaidRenderer });
  await duplicateProcessedPage.waitForSelector(".mermaid svg");
  assert.equal(
    await duplicateProcessedPage.locator('.mermaid [data-source-id="A"] .cloze-anything-input-answer').evaluate((element) => element.classList.contains("cloze-anything-input-answer--incorrect")),
    true,
    "same-text processed answers must retain their answer role and styling"
  );
  assert.equal(
    await duplicateProcessedPage.locator('.mermaid [data-source-id="B"] .anki-mermaid-cloze-text').textContent(),
    "same answer",
    "same-text processed clozes must retain their separate occurrence"
  );
  assert.equal(
    await duplicateProcessedPage.locator(".mermaid .cloze-anything-input-answer").count(),
    1,
    "same-text answers must consume only their own Mermaid node occurrence"
  );
  assert.equal(
    await duplicateProcessedPage.locator(".mermaid .anki-mermaid-cloze-text").count(),
    1,
    "same-text clozes must retain the second Mermaid node occurrence"
  );
  assert.deepEqual(duplicatePageErrors, [], "duplicate processed clozes must not emit browser page errors");
  await duplicateProcessedPage.close();
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

console.log("Reversed ClozeAnything regression tests passed");
