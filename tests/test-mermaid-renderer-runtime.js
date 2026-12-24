import assert from "node:assert/strict";
import fs from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const renderer = fs.readFileSync(
  path.join(rootDir, "src", "mermaidRenderer.js"),
  "utf8"
);
const realMermaidRuntime = fs.readFileSync(
  path.join(rootDir, "packages", "mermaid_anki", "src", "_mermaid.min.js"),
  "utf8"
);
const clozeAnythingRuntime = fs.readFileSync(
  path.join(rootDir, "packages", "cloze_anything", "_cloze_anything_0.5.js"),
  "utf8"
);

const mermaidStub = `
  globalThis.__mermaidInitializeOptions = [];
  globalThis.mermaid = {
    initialize(options) {
      globalThis.__mermaidInitializeOptions.push(options);
    },
    render(_id, source) {
      const token = source.match(/ANKI_CLOZE_\\d+_[A-Z]*/)?.[0] || source.match(/\\[([^\\]]+)\\]/)?.[1] || "...";
      return Promise.resolve({
      svg: '<svg xmlns="http://www.w3.org/2000/svg"><g class="node"><g class="nodeLabel"><text>' + token + '</text></g></g></svg>'
      });
    }
  };
`;

const processedPlaceholderMermaidStub = `
  globalThis.mermaid = {
    initialize() {},
    render(_id, source) {
      const label = source.includes("ANKI_CLOZE_1_P") ? "ANKI_CLOZE_1_P" : "...";
      return Promise.resolve({
        svg: '<svg xmlns="http://www.w3.org/2000/svg"><g class="node"><g class="nodeLabel"><text>' + label + '</text></g></g></svg>'
      });
    }
  };
`;

const cleanupRegressionMermaidStub = `
  globalThis.__mermaidRenderCount = 0;
  globalThis.mermaid = {
    initialize() {},
    render(id, source) {
      globalThis.__mermaidRenderCount += 1;
      if (source.includes("FAIL")) return Promise.reject(new Error("synthetic render failure"));
      return Promise.resolve({
        svg: '<svg id="' + id + '" xmlns="http://www.w3.org/2000/svg"><g class="node"><g class="nodeLabel"><text>Stable diagram</text></g></g></svg>'
      });
    }
  };
`;

const clippingMermaidStub = `
  globalThis.mermaid = {
    initialize() {},
    render(_id, source) {
      const token = source.match(/ANKI_CLOZE_\\d+_[A-Z]*/)?.[0] || "ANKI_CLOZE_1_";
      return Promise.resolve({
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 120"><g class="node" transform="translate(150,60)"><rect class="label-container" x="-80" y="-30" width="160" height="60"></rect><g class="label" transform="translate(-50,-12)"><foreignObject width="100" height="24"><div xmlns="http://www.w3.org/1999/xhtml" style="display:table;white-space:break-spaces;line-height:1.5;max-width:90px;text-align:center;width:90px"><span class="nodeLabel"><p>' + token + '</p></span></div></foreignObject></g></g></svg>'
      });
    }
  };
`;

const ownershipMermaidStub = `
  globalThis.__mermaidSources = [];
  globalThis.mermaid = {
    initialize() {},
    render(_id, source) {
      globalThis.__mermaidSources.push(source);
      const tokens = [...source.matchAll(/ANKI_CLOZE_\\d+_[A-Z]*/g)].map((match) => match[0]);
      const labels = (tokens.length ? tokens : [...source.matchAll(/\\[([^\\]]+)\\]/g)].map((match) => match[1])).map((token) =>
        '<g class="node"><g class="nodeLabel"><text>' + token + '</text></g></g>'
      ).join('');
      return Promise.resolve({
        svg: '<svg xmlns="http://www.w3.org/2000/svg">' + labels + '</svg>'
      });
    }
  };
`;

const syntaxSafeMermaidStub = `
  globalThis.__syntaxSafeSources = [];
  globalThis.mermaid = {
    initialize() {},
    render(_id, source) {
      globalThis.__syntaxSafeSources.push(source);
      const marker = source.match(/\\u2060[\\u2061\\u2062]+\\u2060/)?.[0] || "";
      const visible = marker + "Closing ] bracket | quote \\\" ampersand &" + marker;
      return Promise.resolve({
        svg: '<svg xmlns="http://www.w3.org/2000/svg"><g class="node"><g class="nodeLabel"><text>' + visible + '</text></g></g></svg>'
      });
    }
  };
`;

const fallbackLabelMermaidStub = `
  globalThis.mermaid = {
    initialize() {},
    render() {
      return Promise.resolve({
        svg: '<svg xmlns="http://www.w3.org/2000/svg">' +
          '<g class="node"><g class="nodeLabel"><text>Node label</text></g></g>' +
          '<g class="cluster"><g class="cluster-label"><text>Cluster label</text></g></g>' +
          '</svg>'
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
  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html" });
    response.end("<!doctype html><html><body></body></html>");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const mobileOrigin = `http://127.0.0.1:${server.address().port}`;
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

    const uninitializedRuntimePage = await browser.newPage();
    let uninitializedRuntimeRequests = 0;
    await uninitializedRuntimePage.route("**/_mermaid.min.js", async (route) => {
      uninitializedRuntimeRequests += 1;
      await route.fulfill({
        contentType: "text/javascript",
        body: uninitializedRuntimeRequests === 1 ? "/* loaded, but no runtime exported */" : mermaidStub,
      });
    });
    await setCard(uninitializedRuntimePage, '<pre><code class="mermaid">flowchart LR; A[Retry]</code></pre>');
    await uninitializedRuntimePage.addScriptTag({ content: renderer });
    await uninitializedRuntimePage.evaluate(() => window.__ankiMermaidRendererState.promise);
    assert.equal(await uninitializedRuntimePage.locator("pre code").count(), 1, "failed loads must keep the original diagram source");
    await uninitializedRuntimePage.evaluate(() => document.dispatchEvent(new Event("anki:cloze-content-updated")));
    await uninitializedRuntimePage.waitForSelector(".mermaid svg", { timeout: 3000 });
    assert.equal(uninitializedRuntimeRequests, 2, "the next render request must retry an uninitialized runtime");
    await uninitializedRuntimePage.close();

    const lightHighlightPage = await browser.newPage();
    await lightHighlightPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: mermaidStub });
    });
    await setCard(lightHighlightPage, '<div id="back"></div><pre><code class="mermaid">graph TD; A--&gt;B[|(c1::Node|)]</code></pre>');
    await lightHighlightPage.addScriptTag({ content: renderer });
    await lightHighlightPage.waitForSelector(".mermaid svg");
    assert.equal(
      await lightHighlightPage.locator(".anki-mermaid-cloze-text").evaluate((element) => {
        const styles = getComputedStyle(element);
        return element.namespaceURI === "http://www.w3.org/2000/svg" ? styles.fill : styles.color;
      }),
      "rgb(255, 69, 0)",
      "revealed Mermaid clozes must use the TF orange-red accent in light mode"
    );
    await lightHighlightPage.close();

    const frontBreakTagPage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await frontBreakTagPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    await setCard(
      frontBreakTagPage,
      '<div id="cloze" data-card="TF_clozeanything2"><pre><code class="mermaid">flowchart LR; A[INSTARTc1::Validate supplier&lt;br&gt;info&lt;br/&gt;ETA&lt;br /&gt;material::INEND] --&gt; B[INSTARTc2::Identify recovery::INEND]</code></pre></div>'
    );
    await frontBreakTagPage.addScriptTag({ content: renderer });
    await frontBreakTagPage.waitForSelector(".mermaid svg");
    assert.equal(
      await frontBreakTagPage.locator(".mermaid .nodeLabel br").count(),
      3,
      "front-side non-owned cloze break tags must remain Mermaid line breaks"
    );
    assert.doesNotMatch(
      await frontBreakTagPage.locator(".mermaid").innerText(),
      /<br\s*\/?\s*>/i,
      "front-side Mermaid labels must not show literal break tags"
    );
    await frontBreakTagPage.close();

    const backBreakTagPage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await backBreakTagPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    await setCard(
      backBreakTagPage,
      '<div id="back"><div id="cloze" data-card="TF_clozeanything2"><pre><code class="mermaid">flowchart LR; A[INSTARTc2::Identify recovery&lt;br&gt;options&lt;br/&gt;Expedite&lt;br /&gt;alternatives::INEND]</code></pre></div></div>'
    );
    await backBreakTagPage.addScriptTag({ content: renderer });
    await backBreakTagPage.waitForSelector(".mermaid svg");
    assert.equal(
      await backBreakTagPage.locator(".mermaid .anki-mermaid-cloze-text br").count(),
      3,
      "back-side owned cloze break tags must remain Mermaid line breaks"
    );
    assert.doesNotMatch(
      await backBreakTagPage.locator(".mermaid").innerText(),
      /<br\s*\/?\s*>/i,
      "back-side Mermaid labels must not show literal break tags"
    );
    assert.equal(
      await backBreakTagPage.locator(".mermaid .anki-mermaid-cloze-text").evaluate((mark) => {
        const foreignObject = mark.closest("foreignObject");
        const cell = mark.closest(".node")?.querySelector("rect, polygon, path");
        const markBottom = mark.getBoundingClientRect().bottom;
        return (!foreignObject || foreignObject.getBoundingClientRect().bottom >= markBottom) &&
          (!cell || cell.getBoundingClientRect().bottom >= markBottom);
      }),
      true,
      "back-side Mermaid cloze text must remain inside its measured label and node"
    );
    await backBreakTagPage.close();

    const sequenceBackBreakTagPage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await sequenceBackBreakTagPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    await setCard(
      sequenceBackBreakTagPage,
      '<div id="back"><div id="cloze" data-card="TF_clozeanything2"><pre><code class="mermaid">sequenceDiagram\nAlice-&gt;&gt;Bob: INSTARTc2::one&lt;br&gt;two&lt;br/&gt;three&lt;br /&gt;four::INEND\nBob-&gt;&gt;Alice: INSTARTc2::Next::INEND</code></pre></div></div>'
    );
    await sequenceBackBreakTagPage.addScriptTag({ content: renderer });
    await sequenceBackBreakTagPage.waitForSelector(".mermaid svg");
    assert.equal(await sequenceBackBreakTagPage.locator(".anki-mermaid-cloze-text").count(),2,
      "a split multiline occurrence and a complete occurrence both use the safe replacement path");
    assert.equal(await sequenceBackBreakTagPage.locator(".anki-mermaid-cloze-text").last().textContent(),"Next");
    assert.equal(
      await sequenceBackBreakTagPage.locator(".mermaid .anki-mermaid-cloze-text tspan").count(),
      4,
      "back-side SVG cloze break tags must become separate Mermaid text lines"
    );
    assert.deepEqual(
      await sequenceBackBreakTagPage.locator(".mermaid .anki-mermaid-cloze-text tspan").evaluateAll((lines) =>
        [...new Set(lines.map((line) => line.getAttribute("x")))]
      ),
      ["174"],
      "back-side SVG cloze lines must share the Mermaid message x coordinate"
    );
    assert.equal(
      await sequenceBackBreakTagPage.locator(".mermaid text.messageText").getAttribute("y"),
      "175",
      "back-side SVG multiline cloze content must leave following messages below it"
    );
    assert.doesNotMatch(
      await sequenceBackBreakTagPage.locator(".mermaid").innerText(),
      /<br\s*\/?\s*>/i,
      "back-side SVG Mermaid labels must not show literal break tags"
    );
    await sequenceBackBreakTagPage.close();

    const processedPlaceholderPage = await browser.newPage();
    await processedPlaceholderPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: processedPlaceholderMermaidStub });
    });
    await setCard(
      processedPlaceholderPage,
      '<div id="cloze" data-card="clozeanything1"><pre><code class="mermaid">flowchart LR; A[Answer [...]]</code></pre></div>'
    );
    await processedPlaceholderPage.addScriptTag({ content: renderer });
    await processedPlaceholderPage.waitForSelector(".mermaid svg");
    assert.equal(
      await processedPlaceholderPage.locator(".anki-mermaid-cloze-placeholder").count(),
      1,
      "processed front-side cloze placeholders must be marked inside Mermaid SVG"
    );
    assert.equal(
      await processedPlaceholderPage.locator(".anki-mermaid-cloze-placeholder").textContent(),
      "...",
      "processed front-side cloze placeholders must keep Mermaid-safe ellipsis text"
    );
    assert.match(
      await processedPlaceholderPage.locator(".anki-mermaid-cloze-placeholder").getAttribute("style"),
      /fill:\s*rgb\(176,\s*0,\s*32\)/,
      "processed front-side cloze placeholders must use the TF dark-red color"
    );
    await processedPlaceholderPage.close();

    const rawMarkerPage = await browser.newPage();
    await rawMarkerPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: mermaidStub });
    });
    await setCard(
      rawMarkerPage,
      '<div id="back"></div><pre><code class="hljs mermaid language-mermaid">flowchart LR; A[INSTARTc1::No<span class="hljs-title">de</span>::Hint::INEND] --&gt; B[Customer Success]</code></pre>'
    );
    await rawMarkerPage.addScriptTag({ content: renderer });
    await rawMarkerPage.waitForSelector(".mermaid svg");
    assert.equal(
      await rawMarkerPage.locator("pre > code.mermaid").count(),
      0,
      "raw Mermaid-safe clozes must be rendered before ClozeAnything runs"
    );
    assert.equal(
      await rawMarkerPage.locator(".anki-mermaid-cloze-text").count(),
      1,
      "the raw Mermaid-safe cloze must be highlighted in the rendered label"
    );
    assert.equal(
      await rawMarkerPage.locator(".anki-mermaid-cloze-text").textContent(),
      "Node",
      "only cloze content, not its hint, should be highlighted"
    );
    await rawMarkerPage.close();

    const syntaxSafePage = await browser.newPage();
    await syntaxSafePage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: syntaxSafeMermaidStub });
    });
    await setCard(
      syntaxSafePage,
      '<div id="back"></div><pre><code class="mermaid">flowchart LR; A[INSTARTc1::Closing ] bracket | quote " ampersand &amp;::INEND] --&gt; B[Node]</code></pre>'
    );
    await syntaxSafePage.addScriptTag({ content: renderer });
    await syntaxSafePage.waitForSelector(".mermaid svg");
    const syntaxSafeSource = await syntaxSafePage.evaluate(() => globalThis.__syntaxSafeSources.at(-1));
    assert.doesNotMatch(
      syntaxSafeSource,
      /Closing \] bracket \| quote "/,
      "Mermaid source must not expose cloze grammar characters directly"
    );
    assert.match(syntaxSafeSource, /#93;|#124;|#34;|#38;/, "Mermaid source must encode cloze grammar characters");
    assert.equal(
      await syntaxSafePage.locator(".anki-mermaid-cloze-text").textContent(),
      "Closing ] bracket | quote \" ampersand &",
      "syntax-safe layout input must preserve the original rendered cloze text"
    );
    await syntaxSafePage.close();

    const frontSyntaxSafePage = await browser.newPage();
    await frontSyntaxSafePage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: syntaxSafeMermaidStub });
    });
    await setCard(
      frontSyntaxSafePage,
      '<div id="cloze" data-card="clozeanything1"><pre><code class="mermaid">flowchart LR; A[INSTARTc2::Closing ] bracket | quote " ampersand &amp;::INEND] --&gt; B[Node]</code></pre></div>'
    );
    await frontSyntaxSafePage.addScriptTag({ content: renderer });
    await frontSyntaxSafePage.waitForSelector(".mermaid svg");
    const frontSyntaxSafeSource = await frontSyntaxSafePage.evaluate(() => globalThis.__syntaxSafeSources.at(-1));
    assert.doesNotMatch(
      frontSyntaxSafeSource,
      /Closing \] bracket \| quote "/,
      "non-current front-side clozes must not expose Mermaid grammar characters"
    );
    assert.match(frontSyntaxSafeSource, /#93;|#124;|#34;|#38;/,
      "non-current front-side clozes must use the same Mermaid-safe encoding as the back side");
    await frontSyntaxSafePage.close();

    const fallbackLabelPage = await browser.newPage();
    await fallbackLabelPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: fallbackLabelMermaidStub });
    });
    await setCard(
      fallbackLabelPage,
      '<div id="cloze" data-card="clozeanything1"><pre><code class="mermaid">flowchart LR; A[INSTARTc2::visible::INEND] B[<span class="current-cloze">Cluster label</span>]</code></pre></div>'
    );
    await fallbackLabelPage.addScriptTag({ content: renderer });
    await fallbackLabelPage.waitForSelector(".mermaid svg");
    assert.equal(
      await fallbackLabelPage.locator(".cluster-label .anki-mermaid-cloze-text").count(),
      1,
      "fallback cloze highlighting must include Mermaid cluster labels"
    );
    await fallbackLabelPage.close();

    const ownershipFrontPage = await browser.newPage();
    await ownershipFrontPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: ownershipMermaidStub });
    });
    await setCard(
      ownershipFrontPage,
      '<div id="cloze" data-card="TF-reversed-clozeanything3"><pre><code class="mermaid">flowchart TD; A[INSTARTc1::First::INEND]--&gt;B[INSTARTc2::Second::INEND]--&gt;C[INSTARTc3::Third::INEND]</code></pre></div>'
    );
    await ownershipFrontPage.addScriptTag({ content: renderer });
    await ownershipFrontPage.waitForSelector(".mermaid svg");
    const frontSource = await ownershipFrontPage.evaluate(() => globalThis.__mermaidSources.at(-1));
    assert.match(frontSource, /A\[First\]/, "clozeanything3 must leave c1 content visible");
    assert.match(frontSource, /B\[Second\]/, "clozeanything3 must leave c2 content visible");
    assert.match(frontSource, /C\[ANKI_CLOZE_1_P\]/, "clozeanything3 must hide only c3 content");
    assert.equal(
      await ownershipFrontPage.locator(".anki-mermaid-cloze-placeholder").count(),
      1,
      "the hidden cloze placeholder must be an explicit text span"
    );
    assert.equal(
      await ownershipFrontPage.locator(".anki-mermaid-cloze-placeholder").textContent(),
      "...",
      "the hidden cloze placeholder must contain only the ellipsis"
    );
    assert.equal(
      await ownershipFrontPage.locator(".anki-mermaid-cloze-placeholder").evaluate((element) => {
        const styles = getComputedStyle(element);
        return element.namespaceURI === "http://www.w3.org/2000/svg" ? styles.fill : styles.color;
      }),
      "rgb(176, 0, 32)",
      "hidden cloze placeholders must use the dark-red accent"
    );
    await ownershipFrontPage.close();

    const ownershipBackPage = await browser.newPage();
    await ownershipBackPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: ownershipMermaidStub });
    });
    await setCard(
      ownershipBackPage,
      '<div id="back"></div><div id="cloze" data-card="TF-reversed-clozeanything3"><pre><code class="mermaid">flowchart TD; A[INSTARTc1::First::INEND]--&gt;B[INSTARTc2::Second::INEND]--&gt;C[INSTARTc3::Third::INEND]</code></pre></div>'
    );
    await ownershipBackPage.addScriptTag({ content: renderer });
    await ownershipBackPage.waitForSelector(".mermaid svg");
    assert.equal(
      await ownershipBackPage.locator(".anki-mermaid-cloze-text").count(),
      1,
      "only the active cloze number must be highlighted on the back"
    );
    assert.equal(
      await ownershipBackPage.locator(".anki-mermaid-cloze-text").textContent(),
      "Third",
      "clozeanything3 must own only c3 on the back"
    );
    await ownershipBackPage.close();

    const mixedOwnershipPage = await browser.newPage();
    await mixedOwnershipPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: ownershipMermaidStub });
    });
    await setCard(
      mixedOwnershipPage,
      '<div id="back"></div><div id="cloze" data-card="clozeanything1"><pre><code class="mermaid">flowchart LR; A[INSTARTc1::Raw owned::INEND] --&gt; B[<span class="current-cloze">Processed owned</span>] --&gt; C[Processed owned]</code></pre></div>'
    );
    await mixedOwnershipPage.addScriptTag({ content: renderer });
    await mixedOwnershipPage.waitForSelector(".mermaid svg");
    assert.equal(
      await mixedOwnershipPage.locator(".anki-mermaid-cloze-text").count(),
      2,
      "mixed raw and processed clozes must both be highlighted"
    );
    assert.equal(
      await mixedOwnershipPage.locator(".node").nth(2).locator(".anki-mermaid-cloze-text").count(),
      0,
      "repeated text outside the processed cloze owner must remain unhighlighted"
    );
    await mixedOwnershipPage.close();

    const mixedSuccessPage = await browser.newPage();
    await mixedSuccessPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: cleanupRegressionMermaidStub });
    });
    await setCard(
      mixedSuccessPage,
      '<pre><code class="mermaid">flowchart LR; A[Stable]</code></pre>' +
        '<pre><code class="mermaid">flowchart LR; A[FAIL]</code></pre>'
    );
    await mixedSuccessPage.addScriptTag({ content: renderer });
    await mixedSuccessPage.waitForSelector(".mermaid svg");
    assert.equal(
      await mixedSuccessPage.locator(".mermaid svg").count(),
      1,
      "a later failed block must not remove an earlier successful diagram"
    );
    await mixedSuccessPage.close();

    const repeatedRenderPage = await browser.newPage();
    await repeatedRenderPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: cleanupRegressionMermaidStub });
    });
    await setCard(repeatedRenderPage, '<pre><code class="mermaid">flowchart LR; A[Stable]</code></pre>');
    await repeatedRenderPage.addScriptTag({ content: renderer });
    await repeatedRenderPage.waitForSelector(".mermaid svg");
    await repeatedRenderPage.addScriptTag({ content: renderer });
    await repeatedRenderPage.waitForTimeout(50);
    assert.equal(
      await repeatedRenderPage.locator(".mermaid svg").count(),
      1,
      "re-running the renderer must preserve an already-rendered diagram"
    );
    await repeatedRenderPage.close();

    const detachedRenderPage = await browser.newPage();
    const detachedPageErrors = [];
    detachedRenderPage.on("pageerror", (error) => detachedPageErrors.push(error));
    await setCard(
      detachedRenderPage,
      '<div id="cloze"><pre><code class="mermaid">flowchart LR; A[Pending]</code></pre><pre><code class="mermaid">flowchart LR; A[Discarded]</code></pre></div>'
    );
    await detachedRenderPage.addScriptTag({ content: `
      globalThis.__resolvePendingMermaid = null;
      globalThis.__renderedMermaidSources = [];
      globalThis.mermaid = {
        initialize() {},
        render(_id, source) {
          globalThis.__renderedMermaidSources.push(source);
          if (!source.includes("Pending")) {
            return Promise.resolve({ svg: '<svg><text>Current</text></svg>' });
          }
          return new Promise((resolve) => {
            globalThis.__resolvePendingMermaid = () => resolve({
              svg: '<svg xmlns="http://www.w3.org/2000/svg"><g class="node"><g class="nodeLabel"><text>Pending</text></g></g></svg>'
            });
          });
        }
      };
    ` });
    await detachedRenderPage.addScriptTag({ content: renderer });
    await detachedRenderPage.waitForFunction(() => typeof globalThis.__resolvePendingMermaid === "function");
    await detachedRenderPage.evaluate(() => {
      document.getElementById("cloze").remove();
      document.querySelector("main").innerHTML = '<pre><code class="mermaid">flowchart LR; A[Current]</code></pre>';
      document.dispatchEvent(new Event("anki:cloze-content-updated"));
      globalThis.__resolvePendingMermaid();
    });
    await detachedRenderPage.waitForSelector(".mermaid svg");
    assert.deepEqual(
      await detachedRenderPage.evaluate(() => globalThis.__renderedMermaidSources),
      ["flowchart LR; A[Pending]", "flowchart LR; A[Current]"],
      "only the already running diagram and the current card should use Mermaid"
    );
    assert.equal(await detachedRenderPage.locator(".mermaid").innerText(), "Current");
    assert.deepEqual(detachedPageErrors, [], "a detached pending render must not emit browser errors");
    await detachedRenderPage.close();

    const cachePage = await browser.newPage();
    await cachePage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: cleanupRegressionMermaidStub });
    });
    const repeatedBlocks = Array.from({ length: 2 }, () => '<pre><code class="mermaid">flowchart LR; A[Stable]</code></pre>').join("");
    const uniqueBlocks = Array.from({ length: 24 }, (_, index) => `<pre><code class="mermaid">flowchart LR; A[Unique ${index}]</code></pre>`).join("");
    await setCard(cachePage, repeatedBlocks + uniqueBlocks);
    await cachePage.addScriptTag({ content: renderer });
    await cachePage.waitForFunction(() => document.querySelectorAll(".mermaid svg").length === 26);
    assert.equal(
      await cachePage.evaluate(() => globalThis.__mermaidRenderCount),
      26,
      "each Mermaid diagram must render independently"
    );
    assert.equal(
      await cachePage.evaluate(() => "renderCache" in globalThis.__ankiMermaidRendererState),
      false,
      "renderer state must not retain static Mermaid DOM"
    );
    await cachePage.close();

    const realCacheIdentityPage = await browser.newPage();
    await realCacheIdentityPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    await setCard(
      realCacheIdentityPage,
      '<pre><code class="mermaid">flowchart LR; A[Stable]</code></pre>'.repeat(2)
    );
    await realCacheIdentityPage.addScriptTag({ content: renderer });
    await realCacheIdentityPage.waitForFunction(
      () => document.querySelectorAll(".mermaid svg").length === 2
    );
    const realSvgIds = await realCacheIdentityPage.locator(".mermaid svg").evaluateAll(
      (svgs) => svgs.map((svg) => svg.id)
    );
    assert.ok(realSvgIds.every(Boolean), "real Mermaid diagrams must have SVG IDs");
    assert.equal(
      new Set(realSvgIds).size,
      realSvgIds.length,
      "cached real Mermaid diagrams must not duplicate SVG IDs"
    );
    await realCacheIdentityPage.close();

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

    const realFailurePage = await browser.newPage();
    await realFailurePage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    await setCard(realFailurePage, '<pre><code class="mermaid">flowchart LR; A[</code></pre>');
    await realFailurePage.addScriptTag({ content: renderer });
    await realFailurePage.waitForTimeout(150);
    assert.equal(
      await realFailurePage.locator('svg[id^="anki-mermaid-"]').count(),
      0,
      "failed renders must remove Mermaid error SVGs from the document"
    );
    assert.equal(
      await realFailurePage.locator('[id^="danki-mermaid-"]').count(),
      0,
      "failed renders must remove their Mermaid error wrappers"
    );
    await realFailurePage.addScriptTag({ content: renderer });
    await realFailurePage.waitForTimeout(150);
    assert.equal(
      await realFailurePage.locator('svg[id^="anki-mermaid-"]').count(),
      0,
      "repeated failed renders must not accumulate Mermaid error SVGs"
    );
    await realFailurePage.close();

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
    assert.equal(
      await narrowPage.evaluate(() => globalThis.__mermaidInitializeOptions.at(-1).flowchart.htmlLabels),
      true,
      "Mermaid cloze labels should use inline HTML controls"
    );
    assert.equal(await narrowPage.locator(".mermaid").evaluate((element) => element.style.overflowX), "auto");
    assert.equal(await narrowPage.locator(".mermaid svg").evaluate((element) => element.style.maxWidth), "none");
    assert.equal(await narrowPage.locator(".mermaid svg").evaluate((element) => element.style.width), "auto");
    await narrowPage.close();

    const intrinsicSizePage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await intrinsicSizePage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: clippingMermaidStub });
    });
    await setCard(intrinsicSizePage, '<pre><code class="mermaid">flowchart TD; A[Readable node]</code></pre>');
    await intrinsicSizePage.addScriptTag({ content: renderer });
    await intrinsicSizePage.waitForSelector(".mermaid svg");
    assert.equal(
      await intrinsicSizePage.locator(".mermaid svg").evaluate((element) => element.style.width),
      "300px",
      "desktop diagrams should preserve their intrinsic SVG width instead of stretching to the card width"
    );
    await intrinsicSizePage.close();

    const clozeSizingPage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await clozeSizingPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    await setCard(
      clozeSizingPage,
      '<div id="back"></div><div id="cloze" data-card="TF_clozeanything1"><pre><code class="mermaid">flowchart LR; A[INSTARTc1::Node::INEND] --&gt; B[Node]</code></pre></div>'
    );
    await clozeSizingPage.addScriptTag({ content: renderer });
    await clozeSizingPage.waitForSelector(".mermaid svg");
    const clozeNodeWidths = await clozeSizingPage.evaluate(() =>
      [...document.querySelectorAll(".mermaid .node")].map((node) => node.getBoundingClientRect().width)
    );
    const clozeLabelOverflow = await clozeSizingPage.evaluate(() =>
      [...document.querySelectorAll(".anki-mermaid-cloze-text")].map((mark) => ({
        scrollWidth: mark.scrollWidth,
        clientWidth: mark.clientWidth,
      }))
    );
    assert.ok(
      Math.abs(clozeNodeWidths[0] - clozeNodeWidths[1]) <= 1,
      "back-side cloze nodes must use the actual text width for Mermaid layout"
    );
    assert.ok(
      clozeLabelOverflow.every(({ scrollWidth, clientWidth }) => scrollWidth <= clientWidth + 1),
      "back-side highlighted cloze text must fit its Mermaid label box"
    );
    await clozeSizingPage.close();

    const processedClozeSizingPage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await processedClozeSizingPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    await setCard(
      processedClozeSizingPage,
      '<div id="back"></div><div id="cloze" data-card="TF_clozeanything1"><pre><code class="mermaid">flowchart LR; A[<span class="current-cloze">Node</span>] --&gt; B[Node]</code></pre></div>'
    );
    await processedClozeSizingPage.addScriptTag({ content: renderer });
    await processedClozeSizingPage.waitForSelector(".mermaid svg");
    const processedClozeNodeWidths = await processedClozeSizingPage.evaluate(() =>
      [...document.querySelectorAll(".mermaid .node")].map((node) => node.getBoundingClientRect().width)
    );
    assert.ok(
      Math.abs(processedClozeNodeWidths[0] - processedClozeNodeWidths[1]) <= 1,
      "processed back-side cloze nodes must use the actual text width for Mermaid layout"
    );
    await processedClozeSizingPage.close();

    const partialSizingPage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await partialSizingPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    await setCard(
      partialSizingPage,
      '<div id="back"></div><div id="cloze" data-card="TF_clozeanything1"><pre><code class="mermaid">flowchart LR; A[Find INSTARTc1::consistent patterns::INEND] --&gt; B[Find consistent patterns]</code></pre></div>'
    );
    await partialSizingPage.addScriptTag({ content: renderer });
    await partialSizingPage.waitForSelector(".mermaid svg");
    const partialNodeRects = await partialSizingPage.evaluate(() =>
      [...document.querySelectorAll(".mermaid .node")].map((node) => {
        const rect = node.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      })
    );
    assert.equal(partialNodeRects.length, 2, "partial-label geometry fixture must render both nodes");
    assert.ok(
      Math.abs(partialNodeRects[0].width - partialNodeRects[1].width) <= 1 &&
        Math.abs(partialNodeRects[0].height - partialNodeRects[1].height) <= 1,
      "highlighting a partial cloze must not change Mermaid node dimensions"
    );
    await partialSizingPage.close();

    const graphPage = await browser.newPage({ viewport: { width: 1836, height: 980 } });
    await graphPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    await setCard(
      graphPage,
      `<div id="back"></div><div id="cloze" data-card="TF_clozeanything1"><pre><code class="mermaid">flowchart TD
    A[INSTARTc1::Difficult carbon-data problem::INEND] --&gt; B[INSTARTc1::Climatiq infrastructure::INEND]
    B --&gt; C[INSTARTc1::Business systems and workflows::INEND]
    D[INSTARTc2::APIs and data::INEND] --&gt; E[INSTARTc2::Technical problem-solving::INEND]
    F[INSTARTc2::Customer needs::INEND] --&gt; G[INSTARTc2::Clear communication::INEND]
    E --&gt; H[Customer Success fit]
    G --&gt; H
    F --&gt; G
    H --&gt; I[My product analytics background]</code></pre></div>`
    );
    await graphPage.addScriptTag({ content: renderer });
    await graphPage.waitForSelector(".mermaid svg");
    const graphGeometry = await graphPage.evaluate(() => {
      const svg = document.querySelector(".mermaid svg");
      const svgRect = svg.getBoundingClientRect();
      const nodes = [...document.querySelectorAll(".mermaid .node")].map((node) => {
        const rect = node.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      });
      return {
        nodeCount: nodes.length,
        minLeft: Math.min(...nodes.map((node) => node.left)),
        maxRight: Math.max(...nodes.map((node) => node.right)),
        minTop: Math.min(...nodes.map((node) => node.top)),
        maxBottom: Math.max(...nodes.map((node) => node.bottom)),
        clozeCenters: [...document.querySelectorAll(".mermaid .node")]
          .map((node) => {
            const mark = node.querySelector(".anki-mermaid-cloze-text");
            if (!mark) return null;
            const nodeRect = node.getBoundingClientRect();
            const markRect = mark.getBoundingClientRect();
            return {
              nodeCenter: (nodeRect.left + nodeRect.right) / 2,
              markCenter: (markRect.left + markRect.right) / 2,
              nodeLeft: nodeRect.left,
              nodeRight: nodeRect.right,
              markLeft: markRect.left,
              markRight: markRect.right,
            };
          })
          .filter(Boolean),
        svg: { left: svgRect.left, right: svgRect.right, top: svgRect.top, bottom: svgRect.bottom },
      };
    });
    assert.equal(graphGeometry.nodeCount, 9, "all graph cells must survive Mermaid rendering");
    assert.ok(graphGeometry.minLeft >= graphGeometry.svg.left - 1, "left graph cells must remain inside the SVG viewport");
    assert.ok(graphGeometry.maxRight <= graphGeometry.svg.right + 1, "right graph cells must remain inside the SVG viewport");
    assert.ok(graphGeometry.minTop >= graphGeometry.svg.top - 1, "top graph cells must remain inside the SVG viewport");
    assert.ok(graphGeometry.maxBottom <= graphGeometry.svg.bottom + 1, "bottom graph cells must remain inside the SVG viewport");
    assert.ok(
      graphGeometry.clozeCenters.every(({ nodeCenter, markCenter }) => Math.abs(nodeCenter - markCenter) <= 2),
      "cloze labels must be centered within their Mermaid nodes"
    );
    assert.ok(
      graphGeometry.clozeCenters.every(({ nodeLeft, nodeRight, markLeft, markRight }) =>
        markLeft >= nodeLeft - 1 && markRight <= nodeRight + 1
      ),
      "cloze labels must remain inside their Mermaid nodes"
    );
    await graphPage.close();

    const phrasePage = await browser.newPage({ viewport: { width: 612, height: 400 } });
    await phrasePage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    await setCard(
      phrasePage,
      '<div id="back"></div><div id="cloze" data-card="TF_clozeanything3"><pre><code class="mermaid">flowchart LR; A[INSTARTc3::Prioritize product opportunities::INEND]</code></pre></div>'
    );
    await phrasePage.addScriptTag({ content: renderer });
    await phrasePage.waitForSelector(".mermaid svg");
    const phraseGeometry = await phrasePage.evaluate(() => {
      const mark = document.querySelector(".anki-mermaid-cloze-text");
      const foreignObject = mark.closest("foreignObject");
      const markRect = mark.getBoundingClientRect();
      const foreignObjectRect = foreignObject.getBoundingClientRect();
      return {
        text: mark.textContent,
        mark: { right: markRect.right, bottom: markRect.bottom },
        foreignObject: { right: foreignObjectRect.right, bottom: foreignObjectRect.bottom },
      };
    });
    assert.equal(phraseGeometry.text, "Prioritize product opportunities");
    assert.ok(phraseGeometry.mark.right <= phraseGeometry.foreignObject.right + 1, "long cloze text must not be clipped horizontally");
    assert.ok(phraseGeometry.mark.bottom <= phraseGeometry.foreignObject.bottom + 1, "long cloze text must not be clipped vertically");
    await phrasePage.close();

    const processedClozePage = await browser.newPage({ viewport: { width: 512, height: 400 } });
    await processedClozePage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    await setCard(
      processedClozePage,
      `<div id="back"></div><div id="cloze" data-card="TF_clozeanything2"><pre><code class="mermaid">flowchart TD
    C --&gt; H[Find INSTARTc2::consistent patterns::INEND]
    H --&gt; I[Investigate INSTARTc2::contradictions::INEND]
    I --&gt; J[INSTARTc2::Defensible recommendation::INEND]</code></pre></div>`
    );
    await processedClozePage.addScriptTag({ content: clozeAnythingRuntime });
    await processedClozePage.addScriptTag({ content: renderer });
    await processedClozePage.waitForSelector(".mermaid svg");
    const processedClozeGeometry = await processedClozePage.evaluate(() =>
      [...document.querySelectorAll(".anki-mermaid-cloze-text")].map((mark) => {
        const markRect = mark.getBoundingClientRect();
        const foreignObjectRect = mark.closest("foreignObject").getBoundingClientRect();
        const styles = getComputedStyle(mark);
        return {
          text: mark.textContent,
          labelText: mark.closest(".nodeLabel, .cluster-label, .label").textContent,
          markRight: markRect.right,
          markBottom: markRect.bottom,
          foreignObjectRight: foreignObjectRect.right,
          foreignObjectBottom: foreignObjectRect.bottom,
          display: styles.display,
          whiteSpace: styles.whiteSpace,
          scrollWidth: mark.scrollWidth,
          clientWidth: mark.clientWidth,
          scrollHeight: mark.scrollHeight,
          clientHeight: mark.clientHeight,
        };
      })
    );
    assert.equal(processedClozeGeometry.length, 3, "processed clozes must remain highlighted");
    assert.ok(
      processedClozeGeometry.every(({ markRight, foreignObjectRight }) => markRight <= foreignObjectRight + 1),
      "ClozeAnything-processed cloze text must remain inside Mermaid foreignObjects"
    );
    assert.ok(
      processedClozeGeometry.every(({ markBottom, foreignObjectBottom }) => markBottom <= foreignObjectBottom + 1),
      "ClozeAnything-processed cloze text must remain vertically inside Mermaid foreignObjects"
    );
    assert.ok(
      processedClozeGeometry.every(({ display }) => display !== "block"),
      "partial processed clozes must remain inline after Mermaid layout"
    );
    assert.ok(
      processedClozeGeometry
        .filter(({ labelText, text }) => labelText.trim() !== text.trim())
        .every(({ whiteSpace }) => whiteSpace !== "nowrap"),
      "partial processed clozes must preserve Mermaid wrapping"
    );
    assert.ok(
      processedClozeGeometry.every(({ scrollWidth, clientWidth, scrollHeight, clientHeight }) =>
        scrollWidth <= clientWidth + 1 && scrollHeight <= clientHeight + 1
      ),
      "processed cloze marks must not overflow their rendered label boxes"
    );
    await processedClozePage.close();

    const revealPage = await browser.newPage();
    await revealPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: ownershipMermaidStub });
    });
    await setCard(
      revealPage,
      `<button id="cloze-action" type="button">Reveal next</button><div id="cloze" data-card="clozeanything1"><pre><code class="mermaid">flowchart LR; A[INSTARTc1::Stable diagram::INEND]--&gt;B[Other node]</code></pre></div>`
    );
    await revealPage.addScriptTag({ content: clozeAnythingRuntime });
    for (let index = 0; index < 6; index += 1) {
      await revealPage.addScriptTag({ content: renderer });
    }
    await revealPage.waitForSelector(".mermaid svg");
    const initialRevealRenderCount = await revealPage.evaluate(() => globalThis.__mermaidSources?.length || 0);
    await revealPage.locator("#cloze-action").click();
    await revealPage.waitForTimeout(150);
    assert.equal(
      await revealPage.locator(".mermaid svg").count(),
      1,
      "revealing a cloze must preserve a rendered Mermaid diagram"
    );
    assert.equal(
      await revealPage.locator(".cloze-anything-hidden").count(),
      0,
      "revealing a cloze must update the Mermaid source"
    );
    assert.equal(
      await revealPage.evaluate(() => globalThis.__mermaidSources?.length || 0),
      initialRevealRenderCount + 1,
      "one cloze refresh event must trigger one Mermaid render"
    );
    await revealPage.close();

    const unchangedDiagramPage = await browser.newPage();
    await unchangedDiagramPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: ownershipMermaidStub });
    });
    await setCard(
      unchangedDiagramPage,
      '<button id="cloze-action" type="button">Reveal next</button><div id="cloze" data-card="clozeanything1" data-cloze-profile="basic"><p>|(c1::prose-only cloze|)</p><pre><code class="mermaid">flowchart LR; A[Stable node] --&gt; B[Another node]</code></pre></div>'
    );
    await unchangedDiagramPage.addScriptTag({ content: clozeAnythingRuntime });
    await unchangedDiagramPage.addScriptTag({ content: renderer });
    await unchangedDiagramPage.waitForSelector(".mermaid svg");
    const unchangedInitialRenderCount = await unchangedDiagramPage.evaluate(() => globalThis.__mermaidSources?.length || 0);
    await unchangedDiagramPage.locator("#cloze-action").click();
    await unchangedDiagramPage.waitForTimeout(150);
    assert.equal(
      await unchangedDiagramPage.evaluate(() => globalThis.__mermaidSources?.length || 0),
      unchangedInitialRenderCount + 1,
      "prose-only reveals must render independently without reusing Mermaid DOM"
    );
    await unchangedDiagramPage.close();

    const revealGeometryPage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    const answerGeometryPage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    for (const page of [revealGeometryPage, answerGeometryPage]) {
      await page.route("**/_mermaid.min.js", async (route) => {
        await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
      });
    }
    const geometrySource = "flowchart LR; A[INSTARTc1::A deliberately long cloze label::INEND] --> B[Stable node]";
    await setCard(
      revealGeometryPage,
      `<button id="cloze-action" type="button">Reveal next</button><div id="cloze" data-card="clozeanything1" data-cloze-profile="basic"><pre><code class="mermaid">${geometrySource}</code></pre></div>`
    );
    await setCard(
      answerGeometryPage,
      `<div id="back"></div><div id="cloze" data-card="clozeanything1" data-cloze-profile="basic"><pre><code class="mermaid">${geometrySource}</code></pre></div>`
    );
    for (const page of [revealGeometryPage, answerGeometryPage]) {
      await page.addScriptTag({ content: clozeAnythingRuntime });
      await page.addScriptTag({ content: renderer });
      await page.waitForSelector(".mermaid svg");
    }
    const readNodeGeometry = page => page.evaluate(() =>
      [...document.querySelectorAll(".mermaid .node")].map(node => {
        const rect = node.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      })
    );
    const initialQuestionGeometry = await readNodeGeometry(revealGeometryPage);
    await revealGeometryPage.locator("#cloze-action").click();
    await revealGeometryPage.waitForTimeout(150);
    const revealedQuestionGeometry = await readNodeGeometry(revealGeometryPage);
    const answerGeometry = await readNodeGeometry(answerGeometryPage);
    assert.equal(initialQuestionGeometry.length, answerGeometry.length, "hidden question and answer must render the same Mermaid nodes");
    assert.deepEqual(
      initialQuestionGeometry,
      answerGeometry,
      "hidden question and answer Mermaid geometry must remain identical"
    );
    assert.equal(revealedQuestionGeometry.length, answerGeometry.length, "question and answer must render the same Mermaid nodes");
    assert.deepEqual(
      revealedQuestionGeometry,
      answerGeometry,
      "Reveal Next and answer Mermaid geometry must remain identical"
    );
    await revealGeometryPage.close();
    await answerGeometryPage.close();

    const inputMermaidPage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await inputMermaidPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    const inputMermaidSource = "flowchart LR; A[Stable node] --> B[INSTARTc1::typed answer::INEND]";
    await setCard(
      inputMermaidPage,
      `<div id="cloze" data-card="TF_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id="node-1"><pre><code class="mermaid">${inputMermaidSource}</code></pre></div>`
    );
    await inputMermaidPage.addScriptTag({ content: clozeAnythingRuntime });
    await inputMermaidPage.addScriptTag({ content: renderer });
    await inputMermaidPage.waitForSelector(".mermaid svg");
    assert.equal(
      await inputMermaidPage.locator(".mermaid svg").count(),
      1,
      "input-mode clozes inside Mermaid diagrams must still render"
    );
    assert.equal(
      await inputMermaidPage.locator(".mermaid .cloze-anything-input").count(),
      1,
      "input-mode Mermaid clozes must remain editable after rendering"
    );
    await inputMermaidPage.close();

    const sequenceInputPage = await browser.newPage({ viewport: { width: 360, height: 640 } });
    await sequenceInputPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    await setCard(
      sequenceInputPage,
      `<div id="cloze" data-card="TF_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id="sequence-1"><pre><code class="mermaid">sequenceDiagram
        Alice-&gt;&gt;Bob: INSTARTc1::typed answer::INEND</code></pre></div>`
    );
    await sequenceInputPage.addScriptTag({ content: clozeAnythingRuntime });
    await sequenceInputPage.addScriptTag({ content: renderer });
    await sequenceInputPage.waitForSelector(".cloze-anything-mermaid-input");
    assert.equal(
      await sequenceInputPage.locator(".cloze-anything-mermaid-input").count(),
      1,
      "sequence-diagram clozes must remain editable after rendering"
    );
    assert.equal(
      await sequenceInputPage.evaluate(() => typeof document.getElementById("cloze").__clozeAnythingInputKeydown),
      "function",
      "Mermaid inputs must receive the ClozeAnything direct keydown bridge"
    );
    assert.equal(
      await sequenceInputPage.locator(".cloze-anything-mermaid-input").evaluate((input) => {
        const anchor = document.querySelector("[data-cloze-input-anchor-index='0']");
        if (!anchor) return false;
        const inputRect = input.getBoundingClientRect();
        const anchorRect = anchor.getBoundingClientRect();
        return inputRect.width > 0 && inputRect.height > 0 &&
          inputRect.left < anchorRect.right && inputRect.right > anchorRect.left &&
          inputRect.top < anchorRect.bottom && inputRect.bottom > anchorRect.top;
      }),
      true,
      "sequence-diagram input must overlay its SVG text anchor"
    );
    await sequenceInputPage.evaluate(() => {
      window.__showAnswerCalls = 0;
      window.__pycmdCalls = 0;
      window.showAnswer = () => { window.__showAnswerCalls += 1; };
      window.pycmd = () => { window.__pycmdCalls += 1; };
    });
    await sequenceInputPage.locator(".cloze-anything-mermaid-input").fill("typed answer");
    await sequenceInputPage.locator(".cloze-anything-mermaid-input").press("Shift+Enter");
    assert.deepEqual(
      await sequenceInputPage.evaluate(() => ({ show: window.__showAnswerCalls, pycmd: window.__pycmdCalls })),
      { show: 0, pycmd: 1 },
      "Shift+Enter must use Anki's native pycmd bridge from a Mermaid-rendered input"
    );
    await sequenceInputPage.close();

    const detachedSequenceInputPage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await detachedSequenceInputPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    await setCard(
      detachedSequenceInputPage,
      `<div id="cloze" data-card="TF_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id="sequence-detached"><pre><code class="mermaid">sequenceDiagram
        Alice-&gt;&gt;Bob: INSTARTc1::typed answer::INEND</code></pre></div>`
    );
    await detachedSequenceInputPage.evaluate(() => {
      window.__showAnswerCalls = 0;
      window.__pycmdCalls = 0;
      window.showAnswer = () => { window.__showAnswerCalls += 1; };
      window.pycmd = () => { window.__pycmdCalls += 1; };
    });
    await detachedSequenceInputPage.addScriptTag({ content: clozeAnythingRuntime });
    await detachedSequenceInputPage.addScriptTag({ content: renderer });
    await detachedSequenceInputPage.waitForSelector(".cloze-anything-mermaid-input");
    await detachedSequenceInputPage.evaluate(() => {
      const input = document.querySelector(".cloze-anything-mermaid-input");
      const detachedHost = document.createElement("div");
      detachedHost.append(input);
      document.body.append(detachedHost);
    });
    await detachedSequenceInputPage.locator(".cloze-anything-mermaid-input").press("Shift+Enter");
    assert.deepEqual(
      await detachedSequenceInputPage.evaluate(() => ({ show: window.__showAnswerCalls, pycmd: window.__pycmdCalls })),
      { show: 0, pycmd: 1 },
      "Shift+Enter must remain bound directly when a Mermaid input leaves the root event path"
    );
    await detachedSequenceInputPage.close();

    const multipleInputMermaidPage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await multipleInputMermaidPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    await setCard(
      multipleInputMermaidPage,
      `<div id="cloze" data-card="TF_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id="multiple-1"><pre><code class="mermaid">flowchart LR; A[INSTARTc1::first::INEND and INSTARTc1::second::INEND]</code></pre></div>`
    );
    await multipleInputMermaidPage.addScriptTag({ content: clozeAnythingRuntime });
    await multipleInputMermaidPage.addScriptTag({ content: renderer });
    await multipleInputMermaidPage.waitForSelector(".mermaid .cloze-anything-input");
    assert.equal(
      await multipleInputMermaidPage.locator(".mermaid .cloze-anything-input").count(),
      2,
      "multiple clozes in one Mermaid label must remain editable"
    );
    const multipleInputGeometry = await multipleInputMermaidPage.locator(".mermaid .cloze-anything-input").evaluateAll((inputs) => {
      const foreignObject = inputs[0].closest("foreignObject").getBoundingClientRect();
      return inputs.map((input) => {
        const rect = input.getBoundingClientRect();
        return {
          withinRight: rect.right <= foreignObject.right + 1,
          withinBottom: rect.bottom <= foreignObject.bottom + 1,
          visible: rect.width > 0 && rect.height > 0,
        };
      });
    });
    const initialForeignObjectWidths = await multipleInputMermaidPage.locator(".mermaid foreignObject").evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("width"))
    );
    await multipleInputMermaidPage.waitForTimeout(100);
    assert.deepEqual(
      await multipleInputMermaidPage.locator(".mermaid foreignObject").evaluateAll((elements) =>
        elements.map((element) => element.getAttribute("width"))
      ),
      initialForeignObjectWidths,
      "repeated Mermaid input fitting must not keep enlarging label geometry"
    );
    assert.ok(
      multipleInputGeometry.every(({ withinRight, withinBottom, visible }) => withinRight && withinBottom && visible),
      "all Mermaid label inputs must remain visible and hit-testable inside their shared foreignObject"
    );
    await multipleInputMermaidPage.close();

    const mixedInputPage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await mixedInputPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    await setCard(
      mixedInputPage,
      `<div id="cloze" data-card="TF_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id="mixed-1">
        <p>Plain ((c1::plain answer))</p>
        <pre><code class="mermaid">flowchart LR; A[INSTARTc1::first diagram::INEND]</code></pre>
        <pre><code class="mermaid">flowchart LR; B[INSTARTc1::second diagram::INEND]</code></pre>
      </div>`
    );
    await mixedInputPage.addScriptTag({ content: clozeAnythingRuntime });
    await mixedInputPage.addScriptTag({ content: renderer });
    await mixedInputPage.waitForSelector(".mermaid svg");
    assert.deepEqual(
      await mixedInputPage.locator(".cloze-anything-input").evaluateAll((inputs) =>
        inputs.map((input) => input.dataset.clozeInputIndex)
      ),
      ["0", "1", "2"],
      "Mermaid inputs must retain question-wide occurrence indexes"
    );
    const mixedInputs = mixedInputPage.locator(".cloze-anything-input");
    await mixedInputs.nth(0).fill("typed plain");
    await mixedInputs.nth(1).fill("typed first [x]");
    await mixedInputs.nth(2).fill("typed second");
    await mixedInputs.nth(2).press("Enter");
    assert.deepEqual(
      await mixedInputPage.locator(".cloze-anything-input-answer").evaluateAll((answers) =>
        answers.map((answer) => answer.textContent)
      ),
      ["typed plain", "typed first [x]", "typed second"],
      "mixed plain and Mermaid answers must remain distinct beside their clozes"
    );
    await mixedInputPage.waitForSelector(".mermaid svg");
    assert.equal(
      await mixedInputPage.locator(".mermaid .cloze-anything-input-answer").count(),
      2,
      "Mermaid answer reviews must survive the fallback reveal outside Mermaid source"
    );
    assert.equal(
      await mixedInputPage.locator(".cloze-anything-input-answer").evaluateAll((answers) =>
        answers.some((answer) => answer.tagName === "INPUT")
      ),
      false,
      "back-side answers must not render duplicate input fields"
    );
    await mixedInputPage.close();

    const inputGeometryPage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await inputGeometryPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: clippingMermaidStub });
    });
    await setCard(
      inputGeometryPage,
      `<div id="cloze" data-card="TF_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id="geometry-1"><pre><code class="mermaid">flowchart LR; A[INSTARTc1::typed answer::INEND]</code></pre></div>`
    );
    await inputGeometryPage.addScriptTag({ content: clozeAnythingRuntime });
    await inputGeometryPage.addScriptTag({ content: renderer });
    await inputGeometryPage.waitForSelector(".mermaid .cloze-anything-input");
    await inputGeometryPage.waitForTimeout(50);
    const inputGeometry = await inputGeometryPage.locator(".cloze-anything-input").evaluate((input) => {
      const inputRect = input.getBoundingClientRect();
      const foreignObjectRect = input.closest("foreignObject").getBoundingClientRect();
      const cell = input.closest(".node")?.querySelector(":scope > rect, :scope > polygon, :scope > path");
      const cellRect = cell?.getBoundingClientRect();
      return {
        inputRight: inputRect.right,
        inputBottom: inputRect.bottom,
        foreignObjectRight: foreignObjectRect.right,
        foreignObjectBottom: foreignObjectRect.bottom,
        cellRight: cellRect?.right ?? null,
        cellBottom: cellRect?.bottom ?? null,
      };
    });
    assert.ok(inputGeometry.inputRight <= inputGeometry.foreignObjectRight + 1,
      "Mermaid input must fit horizontally inside its foreignObject");
    assert.ok(inputGeometry.inputBottom <= inputGeometry.foreignObjectBottom + 1,
      "Mermaid input must fit vertically inside its foreignObject");
    assert.ok(inputGeometry.inputRight <= inputGeometry.cellRight + 1,
      "Mermaid input must fit horizontally inside its visible cell");
    assert.ok(inputGeometry.inputBottom <= inputGeometry.cellBottom + 1,
      "Mermaid input must fit vertically inside its visible cell");
    await inputGeometryPage.close();

    const inputLifecyclePage = await browser.newPage();
    await setCard(
      inputLifecyclePage,
      `<div id="cloze" data-card="TF_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id=""><p>Answer: ((c1::expected)) and ((c1::second))</p></div>`
    );
    await inputLifecyclePage.addScriptTag({ content: clozeAnythingRuntime });
    const lifecycleInput = inputLifecyclePage.locator(".cloze-anything-input").first();
    await lifecycleInput.fill("typed answer");
    await lifecycleInput.press("Shift+Enter");
    assert.equal(
      await inputLifecyclePage.locator("#cloze-input-review").count(),
      0,
      "standalone input mode should use the root review fallback when no target exists"
    );
    assert.equal(
      await inputLifecyclePage.locator("#cloze .cloze-anything-input-answer").textContent(),
      "typed answer",
      "empty nodeid input must survive beside the revealed cloze"
    );
    assert.match(
      await inputLifecyclePage.locator("#cloze").textContent(),
      /expected/
    );
    assert.equal(
      await inputLifecyclePage.locator("#cloze .cloze-anything-input-answer").evaluate((answer) => answer.classList.contains("cloze-anything-input-answer--incorrect")),
      true,
      "mismatched answers must use the incorrect review state"
    );
    assert.equal(
      await inputLifecyclePage.locator("#cloze .cloze-anything-input-answer").evaluate((answer) => answer.tagName),
      "SPAN",
      "back-side answers must be text spans, not input fields"
    );
    assert.doesNotMatch(
      await inputLifecyclePage.locator("#cloze").textContent(),
      /Expected:|Cloze answer/
    );
    await inputLifecyclePage.close();

    const focusedBridgePage = await browser.newPage();
    await setCard(
      focusedBridgePage,
      `<div id="cloze" data-card="TF_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id="focused-bridge"><p>Answer: ((c1::expected))</p></div>`
    );
    await focusedBridgePage.evaluate(() => {
      window.__showAnswerCalls = 0;
      window.__pycmdCalls = 0;
      window.showAnswer = () => { window.__showAnswerCalls += 1; };
      window.pycmd = () => { window.__pycmdCalls += 1; };
    });
    await focusedBridgePage.addScriptTag({ content: clozeAnythingRuntime });
    await focusedBridgePage.locator(".cloze-anything-input").fill("typed answer");
    await focusedBridgePage.locator(".cloze-anything-input").press("Shift+Enter");
    assert.deepEqual(
      await focusedBridgePage.evaluate(() => ({ show: window.__showAnswerCalls, pycmd: window.__pycmdCalls })),
      { show: 0, pycmd: 1 },
      "Shift+Enter must use Anki's native pycmd bridge while the input is focused"
    );
    await focusedBridgePage.close();

    const plainAnswerBackPage = await browser.newPage();
    await setCard(
      plainAnswerBackPage,
      `<div id="back"></div>
       <div class="clozed-content">
         <div id="cloze-question-source"><pre><code class="mermaid">flowchart LR; A[Adults] --&gt; B[Less often]</code></pre><p>[CUE] Contrast children and adults.</p></div>
         <div id="boolContainer"><div id="cloze" data-card="TF_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id="plain-answer" data-cloze-input-source="#cloze-question-source" data-cloze-input-review="#cloze-question-source"><p>Im Gegensatz zu Kindern lachen Erwachsene seltener.</p></div></div>
         <div id="cloze-input-review"></div>
       </div>`
    );
    await plainAnswerBackPage.addScriptTag({ content: clozeAnythingRuntime });
    assert.equal(
      await plainAnswerBackPage.locator("#cloze").textContent(),
      "Im Gegensatz zu Kindern lachen Erwachsene seltener.",
      "back-side plain answers must remain visible when neither source contains cloze markers"
    );
    assert.doesNotMatch(
      await plainAnswerBackPage.locator("#cloze").textContent(),
      /Adults|Contrast children/
    );
    assert.match(
      await plainAnswerBackPage.locator("#cloze-question-source").textContent(),
      /Adults|Contrast children/,
      "question source remains the review target for the back-side template"
    );
    await plainAnswerBackPage.close();

    const clozedQuestionPlainAnswerPage = await browser.newPage();
    await setCard(
      clozedQuestionPlainAnswerPage,
      `<div id="back"></div>
       <div class="clozed-content">
         <div id="cloze-question-source">Cue INSTARTc1::decision::INEND.</div>
         <div id="boolContainer"><div id="cloze" data-card="TF_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id="clozed-q-plain-a" data-cloze-input-source="#cloze-question-source" data-cloze-input-review="#cloze-question-source"><p>Plain answer text.</p></div></div>
         <div id="cloze-input-review"></div>
       </div>`
    );
    await clozedQuestionPlainAnswerPage.addScriptTag({ content: clozeAnythingRuntime });
    assert.equal(
      await clozedQuestionPlainAnswerPage.locator("#cloze").textContent(),
      "Plain answer text.",
      "a plain A must remain in the answer root when Q contains cloze markers"
    );
    assert.equal(
      await clozedQuestionPlainAnswerPage.locator("#cloze-question-source").textContent(),
      "Cue decision.",
      "the visible question source must own Q review rendering"
    );
    await clozedQuestionPlainAnswerPage.close();

    const crossFieldAnswerPage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await crossFieldAnswerPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    await crossFieldAnswerPage.goto(mobileOrigin);
    await setCard(
      crossFieldAnswerPage,
      `<div id="cloze" data-card="TF_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id="cross-field"><pre><code class="mermaid">flowchart LR; A[TEST INSTARTc1::viele Muskeln bewegen::INEND] --&gt; B[Körper entspannt sich]</code></pre></div>`
    );
    await crossFieldAnswerPage.addScriptTag({ content: clozeAnythingRuntime });
    await crossFieldAnswerPage.addScriptTag({ content: renderer });
    await crossFieldAnswerPage.waitForSelector(".cloze-anything-input");
    await crossFieldAnswerPage.locator(".cloze-anything-input").fill("viele Muskeln bewegen");
    await crossFieldAnswerPage.goto(mobileOrigin);
    await setCard(
      crossFieldAnswerPage,
      `<div id="back"></div>
       <div class="clozed-content">
         <div id="cloze-question-source"><pre><code class="mermaid">flowchart LR; A[TEST INSTARTc1::viele Muskeln bewegen::INEND] --&gt; B[Körper entspannt sich]</code></pre></div>
         <div id="boolContainer"><div id="cloze" data-card="TF_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id="cross-field" data-cloze-input-source="#cloze-question-source" data-cloze-input-review="#cloze-question-source"><p>Lachen kann erfrischend wirken, weil dabei INSTARTc1::viele Muskeln bewegt::INEND werden.</p></div></div>
         <div id="cloze-input-review"></div>
       </div>`
    );
    await crossFieldAnswerPage.addStyleTag({
      content: `.mermaid { text-align: right !important; } .nodeLabel { font-family: Georgia, serif !important; font-size: 19px !important; font-weight: 700 !important; font-style: italic !important; line-height: normal !important; }`
    });
    await crossFieldAnswerPage.addScriptTag({ content: clozeAnythingRuntime });
    await crossFieldAnswerPage.addScriptTag({ content: renderer });
    await crossFieldAnswerPage.waitForSelector("#cloze-question-source .mermaid svg");
    assert.equal(
      await crossFieldAnswerPage.locator("#cloze-question-source .mermaid .cloze-anything-input-answer").textContent(),
      "✓ viele Muskeln bewegen",
      "typed answers must survive final Mermaid rendering beside the front-visible cloze"
    );
    assert.deepEqual(
      await crossFieldAnswerPage.locator("#cloze-question-source .mermaid .cloze-anything-input-answer").evaluate((answer) => {
        const style = getComputedStyle(answer);
        return {
          color: style.color,
          fill: style.fill,
          decoration: style.textDecorationLine,
        };
      }),
      {
        color: "rgb(22, 163, 74)",
        fill: "rgb(22, 163, 74)",
        decoration: "none",
      },
      "correct Mermaid answers must remain green inside Mermaid foreignObjects"
    );
    assert.equal(
      await crossFieldAnswerPage.locator("#cloze-question-source .mermaid .cloze-anything-input-answer").evaluate((answer) => getComputedStyle(answer).whiteSpace),
      "normal",
      "Mermaid cloze answers must keep ordinary inline whitespace"
    );
    assert.equal(
      await crossFieldAnswerPage.locator("#cloze-question-source .mermaid .cloze-anything-input-answer").evaluate((answer) => {
        const label = answer.closest(".node")?.querySelector(".nodeLabel, .label");
        return getComputedStyle(answer).textAlign === getComputedStyle(label).textAlign;
      }),
      true,
      "Mermaid cloze answers must inherit diagram label alignment"
    );
    assert.equal(
      await crossFieldAnswerPage.locator("#cloze-question-source .mermaid .cloze-anything-input-answer").evaluate((answer) => {
        const foreignObject = answer.closest("foreignObject");
        const content = foreignObject?.firstElementChild;
        if (!foreignObject || !content) return false;
        const contentRect = content.getBoundingClientRect();
        const foreignObjectRect = foreignObject.getBoundingClientRect();
        return contentRect.right <= foreignObjectRect.right + 1 &&
          contentRect.bottom <= foreignObjectRect.bottom + 1;
      }),
      true,
      "Mermaid cloze feedback must remain visible inside its foreignObject"
    );
    assert.deepEqual(
      await crossFieldAnswerPage.locator("#cloze-question-source .mermaid .cloze-anything-input-answer").evaluate((answer) => {
        const style = getComputedStyle(answer);
        return {
          display: style.display,
          position: style.position,
          left: style.left,
          top: style.top,
          border: style.borderTopStyle,
          decoration: style.textDecorationLine,
        };
      }),
      {
        display: "inline",
        position: "static",
        left: "auto",
        top: "auto",
        border: "none",
        decoration: "none",
      },
      "correct Mermaid answers must remain native inline feedback without overlay geometry"
    );
    assert.equal(
      await crossFieldAnswerPage.locator("#cloze .cloze-anything-input-answer").count(),
      0,
      "typed answers must not be assigned to the prose cloze on A"
    );
    await crossFieldAnswerPage.close();

    const processedQuestionAnswerPage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await processedQuestionAnswerPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    await processedQuestionAnswerPage.goto(mobileOrigin);
    await setCard(
      processedQuestionAnswerPage,
      `<div id="cloze" data-card="TF_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id="processed-question-answer"><pre><code class="hljs mermaid language-mermaid">flowchart LR; A[<span class="hljs-string">&quot;INSTARTc1::Gefühle::INEND&quot;</span>]</code></pre><p>laughing at INSTARTc1::someone::INEND.</p></div>`
    );
    await processedQuestionAnswerPage.addScriptTag({ content: clozeAnythingRuntime });
    await processedQuestionAnswerPage.addScriptTag({ content: renderer });
    await processedQuestionAnswerPage.waitForSelector(".mermaid svg");
    await processedQuestionAnswerPage.locator(".mermaid svg input[data-cloze-input-index=\"0\"]").fill("best");
    await processedQuestionAnswerPage.goto(mobileOrigin);
    await setCard(
      processedQuestionAnswerPage,
      `<div id="back"></div>
       <div class="clozed-content">
         <div id="cloze-question-source"><pre><code class="hljs mermaid language-mermaid">flowchart LR; A[<span class="hljs-string">&quot;<span class="current-cloze"><b>Gefühle</b></span>&quot;</span>]</code></pre><p>Contrast this with someone INSTARTc1::someone::INEND.</p></div>
         <div id="boolContainer"><div id="cloze" data-card="TF_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id="processed-question-answer" data-cloze-input-source="#cloze-question-source" data-cloze-input-review="#cloze-question-source"><p>Contrast this with someone INSTARTc1::best::INEND.</p></div></div>
         <div id="cloze-input-review"></div>
       </div>`
    );
    await processedQuestionAnswerPage.addScriptTag({ content: clozeAnythingRuntime });
    await processedQuestionAnswerPage.waitForSelector("#cloze-question-source .cloze-anything-input-answer");
    assert.equal(
      await processedQuestionAnswerPage.locator("#cloze-question-source .current-cloze b").textContent(),
      "Gefühle",
      "processed cloze normalization must preserve formatted answer content"
    );
    await processedQuestionAnswerPage.addScriptTag({ content: renderer });
    await processedQuestionAnswerPage.waitForSelector("#cloze-question-source .mermaid svg");
    assert.equal(
      await processedQuestionAnswerPage.locator("#cloze-question-source .mermaid .cloze-anything-input-answer").count(),
      1,
      "processed Mermaid clozes must receive the submitted inline answer"
    );
    assert.equal(
      await processedQuestionAnswerPage.locator("#cloze-question-source .mermaid .cloze-anything-input-answer").textContent(),
      "best",
      "processed Mermaid clozes must preserve the submitted answer text"
    );
    assert.equal(
      await processedQuestionAnswerPage.locator("#cloze-question-source > p .cloze-anything-input-answer").count(),
      0,
      "processed Mermaid answers must not drift onto a raw prose cloze"
    );
    assert.equal(
      await processedQuestionAnswerPage.locator("#cloze .cloze-anything-input-answer").count(),
      0,
      "ambiguous answer fields must not display a duplicate prose answer"
    );
    assert.deepEqual(
      await processedQuestionAnswerPage.locator("#cloze-question-source .mermaid .cloze-anything-input-answer").evaluate((answer) => {
        const style = getComputedStyle(answer);
        return {
          color: style.color,
          fill: style.fill,
          decoration: style.textDecorationLine,
        };
      }),
      {
        color: "rgb(220, 38, 38)",
        fill: "rgb(220, 38, 38)",
        decoration: "line-through",
      },
      "processed Mermaid incorrect answers must retain red inline strikethrough feedback"
    );
    await processedQuestionAnswerPage.close();

    const mobileLifecyclePage = await browser.newPage();
    await mobileLifecyclePage.addInitScript(() => {
      Object.defineProperty(window, "sessionStorage", {
        configurable: true,
        value: {
          getItem: () => { throw new Error("sessionStorage should not be used on mobile"); },
          setItem: () => { throw new Error("sessionStorage should not be used on mobile"); },
          removeItem: () => { throw new Error("sessionStorage should not be used on mobile"); },
        },
      });
      window.matchMedia = (query) => ({
        matches: query.includes("pointer: coarse") || query.includes("max-width: 768px"),
        media: query,
        addEventListener() {},
        removeEventListener() {},
      });
      window.showAnswer = () => true;
    });
    await mobileLifecyclePage.goto(mobileOrigin);
    await mobileLifecyclePage.evaluate(() => localStorage.clear());
    await mobileLifecyclePage.evaluate(() => {
      document.body.innerHTML = `<div id="cloze" data-card="TF_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id=""><p>Cue INSTARTc1::decision::INEND</p></div>`;
    });
    await mobileLifecyclePage.addScriptTag({ content: clozeAnythingRuntime });
    await mobileLifecyclePage.locator(".cloze-anything-input").fill("typed mobile answer");
    await mobileLifecyclePage.goto(mobileOrigin);
    await mobileLifecyclePage.evaluate(() => {
      document.body.innerHTML = `<div id="back"></div>
       <div class="clozed-content">
         <div id="cloze-question-source"><p>Cue INSTARTc1::decision::INEND</p></div>
          <div id="boolContainer"><div id="cloze" data-card="TF_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id="" data-cloze-input-source="#cloze-question-source" data-cloze-input-review="#cloze-question-source"></div></div>
         <div id="cloze-input-review"></div>
       </div>`;
    });
    await mobileLifecyclePage.addScriptTag({ content: clozeAnythingRuntime });
    assert.equal(
      await mobileLifecyclePage.locator(".cloze-anything-input-answer").textContent(),
      "typed mobile answer",
      "mobile front input must survive beside the revealed cloze"
    );
    assert.equal(
      await mobileLifecyclePage.locator(".cloze-anything-input-answer").evaluate((answer) => answer.classList.contains("cloze-anything-input-answer--incorrect")),
      true,
      "mobile mismatched answers must use the incorrect review state"
    );
    await mobileLifecyclePage.close();

    const emptyAnswerPage = await browser.newPage();
    await setCard(
      emptyAnswerPage,
      `<div id="back"></div>
       <div class="clozed-content">
         <div id="cloze-question-source">Cue INSTARTc1::decision::INEND.</div>
          <div id="boolContainer"><div id="cloze" data-card="TF_clozeanything1" data-cloze-profile="tf" data-cloze-input="true" data-cloze-input-id="empty-a" data-cloze-input-source="#cloze-question-source" data-cloze-input-review="#cloze-question-source"></div></div>
         <div id="cloze-input-review"></div>
       </div>`
    );
    await emptyAnswerPage.addScriptTag({ content: clozeAnythingRuntime });
    assert.equal(
      await emptyAnswerPage.locator("#cloze .cloze-anything-input-answer").count(),
      0,
      "empty A must not render a duplicate review row"
    );
    assert.equal(
      await emptyAnswerPage.locator("#cloze-input-review").textContent(),
      "",
      "legacy review container must remain empty"
    );
    assert.equal(
      await emptyAnswerPage.locator("#cloze").textContent(),
      "",
      "an empty A must not be replaced by the question source"
    );
    assert.equal(
      await emptyAnswerPage.locator("#cloze-question-source .cloze-anything-input-answer").count(),
      0,
      "blank answers must not render an empty review field"
    );
    assert.equal(
      await emptyAnswerPage.locator("#cloze-question-source").textContent(),
      "Cue decision.",
      "empty A back sides must still sanitize visible cloze markers"
    );
    await emptyAnswerPage.close();

    const subgraphLabelPage = await browser.newPage({ viewport: { width: 1214, height: 500 } });
    await subgraphLabelPage.route("**/_mermaid.min.js", async (route) => {
      await route.fulfill({ contentType: "text/javascript", body: realMermaidRuntime });
    });
    await setCard(
      subgraphLabelPage,
      `<div id="back"></div><div id="cloze" data-card="TF_clozeanything2"><pre><code class="mermaid">flowchart TD
    subgraph S2[turn INSTARTc2::recurring problems::INEND into INSTARTc2::systemic improvements::INEND]
        D --&gt; E[INSTARTc2::Learn from recurring issues::INEND]
        E --&gt; F[Documentation]
        E --&gt; G[Product feedback]
        E --&gt; H[Process improvement]
    end</code></pre></div>`
    );
    await subgraphLabelPage.addScriptTag({ content: renderer });
    await subgraphLabelPage.waitForSelector(".cluster-label");
    const subgraphLabelGeometry = await subgraphLabelPage.evaluate(() => {
      const label = document.querySelector(".cluster-label");
      const foreignObject = label.querySelector("foreignObject").getBoundingClientRect();
      const content = label.querySelector("foreignObject > div").getBoundingClientRect();
      return {
        foreignObjectWidth: foreignObject.width,
        contentWidth: content.width,
        foreignObjectCenter: foreignObject.left + foreignObject.width / 2,
        contentCenter: content.left + content.width / 2,
      };
    });
    assert.ok(
      Math.abs(subgraphLabelGeometry.contentWidth - subgraphLabelGeometry.foreignObjectWidth) <= 1,
      "subgraph label content must fill its Mermaid foreignObject"
    );
    assert.ok(
      Math.abs(subgraphLabelGeometry.contentCenter - subgraphLabelGeometry.foreignObjectCenter) <= 1,
      "subgraph label text must be centered in its Mermaid foreignObject"
    );
    await subgraphLabelPage.close();
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

await run();
console.log("Mermaid runtime tests passed");
