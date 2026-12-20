import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";

const assets = new Map(await Promise.all([
  ["/_noteLinkRenderer.js", "../src/noteLinkRenderer.js"],
  ["/_gv_hintReveal.js", "../src/hintReveal.js"],
  ["/_blurReveal.js", "../src/blurReveal.js"],
  ["/_domUtils.js", "../src/domUtils.js"],
].map(async ([name, file]) => [name, await fs.readFile(new URL(file, import.meta.url), "utf8")])));

const fixture = `
  <main class="gv-card--reverse">
    <section id="gv-data-cache">
      <span data-key="word">aufmachen</span>
      <span data-key="base">aufgemacht</span>
      <span data-key="variants">öffnen</span>
    </section>
    <div id="meaning" class="linkRender">[Aufmachen|nid1234567890123] means to open.</div>
    <div id="contextShuffled">Ich werde die Tür <b>aufmachen</b>.</div>
    <button id="hintButton">Show Hint</button>
  </main>
`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.route("https://anki-reverse-fixture.test/**", (route) => {
    const name = new URL(route.request().url()).pathname;
    if (name === "/") return route.fulfill({ contentType: "text/html", body: fixture });
    const source = assets.get(name);
    if (source) return route.fulfill({ contentType: "text/javascript", body: source });
    return route.fulfill({ status: 404 });
  });

  await page.goto("https://anki-reverse-fixture.test/");
  await page.evaluate(async () => {
    const [{ renderNoteLinks }, { initHintReveal }] = await Promise.all([
      import("/_noteLinkRenderer.js"),
      import("/_gv_hintReveal.js"),
    ]);
    renderNoteLinks(document.querySelector(".gv-card--reverse"), ["#meaning"]);
    const cache = document.querySelector("#gv-data-cache");
    const hideTargetValues = ["word", "base", "variants"].map((key) =>
      cache.querySelector(`[data-key="${key}"]`)?.textContent.trim() || ""
    );
    await initHintReveal({
      content: ["#meaning", "#contextShuffled"],
      hideTargetValues,
      excludeWords: new Set(),
      mode: "progressive",
      step: 1,
      keyboardKey: null,
      button: "#hintButton",
    });
  });

  assert.equal(await page.locator("#meaning a.noteLink").count(), 1);
  assert.equal(await page.locator("#meaning a.noteLink").textContent(), "Aufmachen");
  assert.equal(await page.locator("#meaning a.noteLink").getAttribute("href"), "https://ankiuser.net/edit/1234567890123");
  assert.equal(await page.locator("#meaning .blurred-rest").allTextContents().then((parts) => parts.join("")), "Aufmachen");
  assert.equal(await page.locator("#contextShuffled .blurred-rest").allTextContents().then((parts) => parts.join("")), "aufmachen");
  const beforeReveal = await page.locator("#contextShuffled .blurred-rest").allTextContents().then((parts) => parts.join("").length);
  await page.locator("#hintButton").click();
  const afterReveal = await page.locator("#contextShuffled .blurred-rest").allTextContents().then((parts) => parts.join("").length);
  assert.ok(afterReveal < beforeReveal, "reverse hint button must reveal one more character");
} finally {
  await browser.close();
}

console.log("German vocab reverse blur and note-link runtime tests passed");
