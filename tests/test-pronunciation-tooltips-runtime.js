import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium, devices } from "playwright";

const read = file => readFile(new URL(file, import.meta.url), "utf8");
const [script, css] = await Promise.all([
  read("../src/pronunciationTooltips.js"), read("../src/styles/tooltip-shared.css"),
]);
const origin = "https://pronunciation.test";
const fixture = `<!doctype html><link rel="stylesheet" href="/tooltip.css">
<div id="field">word <b>[(ˈw</b><i>ɜːd)]</i> after [(second)] [(   )] [(optional(n))]
  <a href="#link">linked [(link)]</a>
  <div>[(cross</div><div>block)]</div>
  [(line<br>break)]
  <code>[(code)]</code><span hidden>[(hidden)]</span>
  <span style="display:none">[(inline hidden)]</span>
  <span class="cloze-anything-unit--hidden">[(answer)]</span>
  <span data-pronunciation-field>[(split</span><span data-pronunciation-field>field)]</span>
</div>
<div data-gv-adaptive-word hidden><div id="staged">[(staged)]</div></div>
<div id="hidden-parent" hidden><div id="nested">[(not staged)]</div></div>
<script type="module">
import * as p from "/tooltip.js";
window.p = p;
</script>`;

const browser = await chromium.launch();
try {
  for (const options of [{}, devices["Pixel 7"]]) {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    await page.route(origin + "/**", route => {
      const path = new URL(route.request().url()).pathname;
      return route.fulfill(path === "/tooltip.js"
        ? { contentType: "text/javascript", body: script }
        : path === "/tooltip.css"
          ? { contentType: "text/css", body: css }
          : { contentType: "text/html; charset=utf-8", body: fixture });
    });
    try {
      await page.goto(origin);
      await page.waitForFunction(() => window.p);
      await page.evaluate(() => p.wrapPronunciations([
        document.querySelector("#field"), document.querySelector("#staged"), document.querySelector("#nested"),
      ]));
      const field = page.locator("#field");
      const dots = field.locator(".pronunciation-tooltip");
      assert.deepEqual(await dots.locator(".tooltiptext").allTextContents(), ["ˈwɜːd", "second", "optional(n)", "link"]);
      assert.deepEqual(await dots.evaluateAll(nodes => nodes.map(n => n.dataset.pronunciationSource)),
        ["[(ˈwɜːd)]", "[(second)]", "[(optional(n))]", "[(link)]"]);
      assert.match(await field.textContent(), /\[\(crossblock\)\]/);
      assert.equal(await page.locator("#staged .pronunciation-tooltip").count(), 1);
      assert.equal(await page.locator("#nested .pronunciation-tooltip").count(), 0);
      assert.equal(await field.locator("code .pronunciation-tooltip,[hidden] .pronunciation-tooltip,.cloze-anything-unit--hidden .pronunciation-tooltip").count(), 0);
      await page.evaluate(() => {
        p.wrapPronunciations("#field");
        document.querySelector("#field").append(" [(new)]");
        p.wrapPronunciations("#field");
      });
      assert.equal(await dots.count(), 5);
      assert.equal(await page.evaluate(() => p.stripPronunciationAnnotations("word [(IPA)] [(   )]")), "word  [(   )]");
      await page.evaluate(() => {
        window.parentClicks = 0;
        document.querySelector("#field").addEventListener("click", () => parentClicks++);
      });
      if (options.hasTouch) await dots.first().tap();
      else await dots.first().click();
      assert.equal(await dots.first().locator(".tooltiptext").evaluate(n => getComputedStyle(n).visibility), "visible");
      assert.equal(await page.evaluate(() => parentClicks), 0);
      // A hidden cloze can render its pronunciation after reveal, without a stale processed flag.
      await page.evaluate(() => {
        document.querySelector(".cloze-anything-unit--hidden").className = "cloze-anything-unit--revealed";
        p.wrapPronunciations("#field");
      });
      assert.equal(await field.locator(".cloze-anything-unit--revealed .pronunciation-tooltip").count(), 1);
    } finally { await context.close(); }
  }
  console.log("Pronunciation annotations stay field-local, idempotent and concealed; tap/focus verified");
} finally { await browser.close(); }
