import assert from "node:assert/strict";
import fs from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sources = new Map([
  ["/_gv_hintReveal.js", "src/hintReveal.js"],
  ["/_blurReveal.js", "src/blurReveal.js"],
  ["/_domUtils.js", "src/domUtils.js"],
  ["/_noteLinkRenderer.js", "src/noteLinkRenderer.js"]
]);

const fixture = `
  <section id="gv-data-cache">
    <span data-key="word">to board a train</span>
    <span>[cache|nid0000000000009]</span>
  </section>
  <main>
    <div id="meaning">
      <div class="yomitan-glossary">
        <ol><li>
          <details><summary>Grammar</summary><div>besteigen (strong verb)</div></details>
          <ol><li><div>to <b>board</b> a train</div></li></ol>
          <a href="https://example.test/entry">Glossary source</a>
          <p>Note link: [Unterstützung|nid0000000000001]</p>
          <p>Concealed link: [to board a train|nid0000000000002]</p>
          <p>Escaped marker: [\\[Referenz|nid0000000000003]</p>
          <p>Malformed marker: [broken|nid123]</p>
          <p><a href="https://example.test/keep">[Existing|nid0000000000004]</a></p>
          <p>Ordinary link: [Glossar|nid0000000000006]</p>
          <p id="line-break">first<br>second</p>
          <template>[Template|nid0000000000005]</template>
          <span class="pronunciation-tooltip" title="tooltip preserved">to board a train</span>
          <p>Hidden link: <a class="noteLink" href="https://ankiuser.net/edit/0000000000001">Unterstützung</a></p>
          <style>.yomitan-glossary { border-left: 3px solid rgb(1, 2, 3); }</style>
        </li></ol>
      </div>
    </div>
    <div id="otherVariantNote" class="gv-variant-question-note linkRender">
      <center>[packen|nid1234567890123]<br>[verpacken|nid1234567890124]</center>
    </div>
    <div id="showAllField">
      <div class="yomitan-glossary">
        <p>Guten <b>Tag</b></p>
        <details><summary>More</summary><div>Details stay interactive</div></details>
        <span class="pronunciation-tooltip" id="showAllTooltip">Tag</span>
        <style>#showAllField .yomitan-glossary { --show-all-preserved: yes; }</style>
        <template>Tag</template>
      </div>
    </div>
    <div id="earlyField">A <b>Wörter</b></div>
    <div id="iosTest">[Mobil|nid0000000000007]</div>
    <div id="androidTest">[Droid|nid0000000000008]</div>
    <button id="hintButton" type="button">Show Hint</button>
    <button id="earlyHintButton" type="button">Early Hint</button>
  </main>
  <script type="module">
    import { initHintReveal } from "/_gv_hintReveal.js";
    import { renderNoteLinks } from "/_noteLinkRenderer.js";
    window.__initializeHintReveal = () => {
      window.AnkiNoteLinkerIsActive = true;
      window.__firstLinkCount = renderNoteLinks(document, [".linkRender", "#meaning", "#gv-data-cache"]);
      window.__secondLinkCount = renderNoteLinks(document, [".linkRender", "#meaning", "#gv-data-cache"]);
      return initHintReveal({
      content: ["#meaning"],
      hideTargets: [{ field: "word" }],
      mode: "progressive",
      step: 1,
      initialReveal: 0,
      keyboardKey: null,
      button: "#hintButton",
      excludeWords: new Set(["a"])
      });
    };
    window.__showAllTooltip = document.querySelector("#showAllTooltip");
    window.__initializeShowAll = () => initHintReveal({
      content: "#showAllField",
      hideTargetValues: ["Tag"],
      mode: "show-all",
      keyboardKey: "x"
    });
    window.__runEarlyInitialization = () => {
      const initialization = initHintReveal({
        content: "#earlyField",
        hideTargetValues: ["Wörter"],
        mode: "progressive",
        step: 1,
        initialReveal: 0,
        keyboardKey: "q",
        button: "#earlyHintButton",
        excludeWords: { source: "file", filePath: "/slow-excludes.txt" }
      });
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "q", code: "KeyQ", bubbles: true, cancelable: true }));
      return initialization;
    };
    window.__testPlatformLinks = () => {
      document.documentElement.classList.add("iphone");
      renderNoteLinks(document, ["#iosTest"]);
      document.documentElement.classList.remove("iphone");
      window.AnkiDroidJS = function AnkiDroidJS() {};
      renderNoteLinks(document, ["#androidTest"]);
      return {
        ios: document.querySelector("#iosTest a")?.getAttribute("href"),
        android: document.querySelector("#androidTest a")?.getAttribute("href")
      };
    };
  </script>
`;

const server = createServer((request, response) => {
  const pathname = new URL(request.url, "http://localhost").pathname;
  if (pathname === "/") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(`<!doctype html><html><body>${fixture}</body></html>`);
    return;
  }

  if (pathname === "/slow-excludes.txt") {
    setTimeout(() => {
      response.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
      response.end("der\ndie\ndas");
    }, 150);
    return;
  }

  const source = sources.get(pathname);
  if (!source) {
    response.writeHead(404);
    response.end("not found");
    return;
  }

  response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
  response.end(fs.readFileSync(path.join(rootDir, source), "utf8"));
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => typeof window.__initializeHintReveal === "function");
  await page.evaluate(() => window.__initializeHintReveal());

  const structure = await page.locator("#meaning").evaluate((root) => ({
    glossary: Boolean(root.querySelector(".yomitan-glossary")),
    boldWord: root.querySelector("b")?.textContent,
    nestedLists: root.querySelectorAll("ol").length,
    noteLinkTitle: root.querySelector('a[href="https://ankiuser.net/edit/0000000000001"]')?.textContent,
    concealedLinkHref: root.querySelector('a[href="https://ankiuser.net/edit/0000000000002"]')?.getAttribute("href"),
    noteMarkerStillVisible: root.textContent.includes("[Unterstützung|nid0000000000001]"),
    escapedTitle: root.querySelector('a[href="https://ankiuser.net/edit/0000000000003"]')?.textContent,
    existingAnchorCount: root.querySelectorAll('a[href="https://example.test/keep"]').length,
    nestedNoteAnchorCount: root.querySelector('a[href="https://example.test/keep"] a'),
    malformedMarkerKept: root.textContent.includes("[broken|nid123]"),
    templateMarkerKept: root.querySelector("template")?.content.textContent.includes("nid0000000000005"),
    lineBreakCount: root.querySelectorAll("#line-break br").length,
    lineBreakText: root.querySelector("#line-break")?.innerText,
    details: Boolean(root.querySelector("details")),
    tooltipText: root.querySelector(".pronunciation-tooltip")?.textContent,
    styleCount: root.querySelectorAll("style").length,
    styleBorderWidth: root.querySelector(".yomitan-glossary")
      ? getComputedStyle(root.querySelector(".yomitan-glossary")).borderLeftWidth
      : null,
    visibleText: root.innerText,
    hiddenBoardChars: root.querySelectorAll(".exp-word[data-text='board'] .blurred-rest").length,
    excludedAVisible: [...root.querySelectorAll(".exp-word[data-text='a']")].every((word) => word.textContent === "a")
  }));

  assert.equal(structure.glossary, true, "hint processing must preserve the Yomitan glossary root");
  assert.equal(structure.boldWord, "board", "hint processing must retain inline formatting");
  assert.equal(structure.nestedLists, 2, "hint processing must preserve nested lists");
  assert.equal(structure.noteLinkTitle, "Unterstützung", "note-link marker titles must render as links");
  assert.equal(structure.concealedLinkHref, "https://ankiuser.net/edit/0000000000002", "note link destinations must be preserved through hint rendering");
  assert.equal(structure.noteMarkerStillVisible, false, "eligible note-link markers must not remain visible");
  assert.deepEqual(
    await page.locator("#otherVariantNote .noteLink").allTextContents(),
    ["packen", "verpacken"],
    "OTHER note-field links must render inside the eligible note wrapper"
  );
  assert.equal(structure.escapedTitle, "[Referenz", "escaped opening brackets must render as literal title text");
  assert.equal(structure.existingAnchorCount, 1, "existing anchors must remain unchanged");
  assert.equal(structure.nestedNoteAnchorCount, null, "note links must not be nested inside existing anchors");
  assert.equal(structure.malformedMarkerKept, true, "malformed note-link markers must remain literal");
  assert.equal(structure.templateMarkerKept, true, "template contents must not be linkified");
  assert.equal(structure.lineBreakCount, 1, "hint processing must preserve br elements");
  assert.equal(structure.lineBreakText, "first\nsecond", "br must remain a visible logical newline");
  assert.equal(await page.evaluate(() => window.__firstLinkCount), 6, "eligible note-field markers must be linkified");
  assert.equal(await page.evaluate(() => window.__secondLinkCount), 0, "repeated rendering must not duplicate links");
  assert.ok((await page.locator("#gv-data-cache").textContent()).includes("[cache|nid0000000000009]"), "hidden cache markers must remain unchanged");
  const normalLinkClick = await page.locator('#meaning a[href="https://ankiuser.net/edit/0000000000006"]').evaluate((anchor) => {
    anchor.href = "#ordinary-note-link";
    let defaultPrevented = null;
    anchor.addEventListener("click", (event) => { defaultPrevented = event.defaultPrevented; }, { once: true });
    anchor.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    return defaultPrevented;
  });
  assert.equal(normalLinkClick, false, "ordinary note-link activation must remain navigable");
  assert.deepEqual(await page.evaluate(() => window.__testPlatformLinks()), {
    ios: "anki://x-callback-url/search?query=nid%3a0000000000007",
    android: "javascript:window.jsAPI.ankiSearchCard('nid:0000000000008')"
  }, "iOS and AnkiDroid note-link destinations must retain their platform routes");
  assert.equal(structure.details, true, "hint processing must preserve interactive details");
  assert.equal(structure.tooltipText, "to board a train", "pronunciation tooltips must remain intact");
  assert.equal(structure.styleCount, 1, "field-local style elements must remain in the DOM");
  assert.equal(structure.styleBorderWidth, "3px", "field-local style rules must remain active");
  assert.ok(!structure.visibleText.includes("border-left"), "style source must not become visible prose");
  assert.ok(structure.hiddenBoardChars > 0, "a phrase target must be concealed across inline markup");
  assert.equal(structure.excludedAVisible, true, "excluded words must remain visible");

  await page.locator("#meaning summary").click();
  assert.equal(await page.locator("#meaning details").getAttribute("open"), "", "details must remain toggleable");
  await page.locator("#hintButton").click();
  assert.ok(await page.locator("#meaning .blurred-rest").count() > 0, "progressive reveal must leave unrevealed letters concealed");
  const concealedLinkChar = page.locator('#meaning a[href="https://ankiuser.net/edit/0000000000002"] .blurred-rest').first();
  const urlBeforeRevealClick = page.url();
  await concealedLinkChar.click();
  assert.equal(await page.url(), urlBeforeRevealClick, "revealing a character inside a note link must suppress navigation");
  assert.ok(await page.locator('#meaning a[href="https://ankiuser.net/edit/0000000000002"] .revealed-char').count() > 0, "clicking a concealed linked character must reveal it");

  await page.evaluate(() => window.__initializeShowAll());
  assert.ok(await page.locator("#showAllField .hint-reveal-concealed .blurred-rest").count() > 0, "show-all mode must keep its initial concealment behavior");
  await page.keyboard.press("x");
  await page.waitForFunction(() => document.querySelectorAll("#showAllField .blurred-rest").length === 0);
  const showAllStructure = await page.locator("#showAllField").evaluate((root) => ({
    bold: root.querySelector("b")?.textContent,
    details: Boolean(root.querySelector("details")),
    styleCount: root.querySelectorAll("style").length,
    styleValue: getComputedStyle(root.querySelector(".yomitan-glossary")).getPropertyValue("--show-all-preserved").trim(),
    tooltipText: root.querySelector("#showAllTooltip")?.textContent,
    templateText: root.querySelector("template")?.content.textContent
  }));
  assert.equal(showAllStructure.bold, "Tag", "show-all rendering must preserve inline formatting");
  assert.equal(showAllStructure.details, true, "show-all rendering must preserve details controls");
  assert.equal(showAllStructure.styleCount, 1, "show-all rendering must preserve style elements");
  assert.equal(showAllStructure.styleValue, "yes", "show-all rendering must leave field styles active");
  assert.equal(showAllStructure.tooltipText, "Tag", "show-all rendering must preserve pronunciation tooltip content");
  assert.equal(showAllStructure.templateText, "Tag", "show-all rendering must skip template content");
  assert.equal(await page.evaluate(() => window.__showAllTooltip === document.querySelector("#showAllTooltip")), true, "show-all rendering must preserve the tooltip node and its listeners");

  await page.evaluate(() => window.__runEarlyInitialization());
  assert.equal(await page.locator("#earlyField .blurred-rest").count(), 5, "a shortcut pressed during async exclusion loading must advance the first progressive step");

  assert.deepEqual(pageErrors, [], "hint initialization must not raise browser errors");
  await page.close();
} finally {
  await browser.close();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

console.log("Hint reveal rich DOM runtime tests passed");
