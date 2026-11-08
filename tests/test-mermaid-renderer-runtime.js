import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const renderer = fs.readFileSync(
  path.join(rootDir, "src", "mermaidRenderer.js"),
  "utf8"
);

const mermaidStub = `
  globalThis.__mermaidInitializeOptions = [];
  globalThis.mermaid = {
    initialize(options) {
      globalThis.__mermaidInitializeOptions.push(options);
    },
    render() {
      return Promise.resolve({
      svg: '<svg xmlns="http://www.w3.org/2000/svg"><g class="node"><g class="nodeLabel"><text>ANKI_CLOZE_1_</text></g></g></svg>'
      });
    }
  };
`;

async function setCard(page, content) {
  await page.setContent(`
    <base href="http://anki.test/">
    <main>${content}</main>
  `);
}

async function run() {
  const browser = await chromium.launch({ headless: true });
  try {
    const noDiagramPage = await browser.newPage();
    let noDiagramRequests = 0;
    await noDiagramPage.route("**/_mermaid.min.js", async (route) => {
      noDiagramRequests += 1;
      await route.fulfill({ contentType: "text/javascript", body: mermaidStub });
    });
    await setCard(noDiagramPage, "<p>No diagram on this card.</p>");
    await noDiagramPage.addScriptTag({ content: renderer });
    await noDiagramPage.waitForTimeout(100);
    assert.equal(noDiagramRequests, 0, "cards without Mermaid must not load the runtime");
    await noDiagramPage.close();

    const diagramPage = await browser.newPage();
    let diagramRequests = 0;
    await diagramPage.route("**/_mermaid.min.js", async (route) => {
      diagramRequests += 1;
      await route.fulfill({ contentType: "text/javascript", body: mermaidStub });
    });
    await setCard(diagramPage, '<div id="back"></div><pre><code class="mermaid">graph TD; A--&gt;B[|(c1::Node|)]</code></pre>');
    await diagramPage.locator("body").evaluate((body) => body.classList.add("nightMode"));
    await diagramPage.addScriptTag({ content: renderer });
    await diagramPage.waitForSelector(".mermaid svg");
    assert.equal(diagramRequests, 1, "diagram cards must load the runtime once");
    assert.equal(await diagramPage.locator(".mermaid").count(), 1);
    assert.equal(
      await diagramPage.locator(".anki-mermaid-cloze-text").count(),
      1,
      "only the cloze text should be highlighted"
    );
    assert.match(
      await diagramPage.locator(".anki-mermaid-cloze-text").getAttribute("style"),
      /(?:background-color|fill)/,
      "dark mode should apply text-level highlight styling"
    );
    await diagramPage.close();

    const retryPage = await browser.newPage();
    let retryRequests = 0;
    await retryPage.route("**/_mermaid.min.js", async (route) => {
      retryRequests += 1;
      if (retryRequests === 1) {
        await route.abort();
        return;
      }
      await route.fulfill({ contentType: "text/javascript", body: mermaidStub });
    });
    await setCard(retryPage, '<div id="back"></div><pre><code class="mermaid">graph TD; A--&gt;B[|(c1::Node|)]</code></pre>');
    await retryPage.addScriptTag({ content: renderer });
    await retryPage.waitForTimeout(150);
    assert.equal(await retryPage.locator(".mermaid svg").count(), 0, "failed render must preserve source");
    await retryPage.addScriptTag({ content: renderer });
    await retryPage.waitForSelector(".mermaid svg");
    assert.equal(retryRequests, 2, "a failed runtime must be retried once on the next render attempt");
    assert.equal(
      await retryPage.locator('script[data-anki-mermaid-runtime][data-anki-mermaid-runtime-state="failed"]').count(),
      0
    );
    await retryPage.close();

    const narrowPage = await browser.newPage({ viewport: { width: 360, height: 640 } });
    await narrowPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: mermaidStub });
    });
    await setCard(narrowPage, '<pre><code class="mermaid">graph LR; A--&gt;B[Readable node]</code></pre>');
    await narrowPage.addScriptTag({ content: renderer });
    await narrowPage.waitForSelector(".mermaid svg");
    assert.equal(
      await narrowPage.evaluate(() => globalThis.__mermaidInitializeOptions.at(-1).flowchart.useMaxWidth),
      false,
      "narrow cards should preserve Mermaid intrinsic width"
    );
    assert.equal(await narrowPage.locator(".mermaid").evaluate((element) => element.style.overflowX), "auto");
    assert.equal(await narrowPage.locator(".mermaid svg").evaluate((element) => element.style.maxWidth), "none");
    assert.equal(await narrowPage.locator(".mermaid svg").evaluate((element) => element.style.width), "auto");
    await narrowPage.close();
  } finally {
    await browser.close();
  }
}

await run();
console.log("Mermaid runtime tests passed");
