import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";

const assets = new Map(await Promise.all([
  ["/_gv_hintReveal.js", "../src/hintReveal.js"],
  ["/_blurReveal.js", "../src/blurReveal.js"],
  ["/_domUtils.js", "../src/domUtils.js"],
].map(async ([name, file]) => [name, await fs.readFile(new URL(file, import.meta.url), "utf8")])));

const fixture = `
  <div id="gv-data-cache"><span data-key="word">zugeben</span><span data-key="base">gestand</span></div>
  <div id="toHideData">muss</div>
  <div id="meaning"><details open><summary>Definition</summary>to admit or acknowledge <a href="#usage">usage</a></details></div>
  <div id="context">Ich muss <b>zugeben</b>, dass sie es auch gestand.</div>
  <button id="hintButton">Show Hint</button>
`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.route("https://anki-fixture.test/**", (route) => {
    const name = new URL(route.request().url()).pathname;
    if (name === "/") return route.fulfill({ contentType: "text/html", body: fixture });
    const source = assets.get(name);
    if (source) return route.fulfill({ contentType: "text/javascript", body: source });
    return route.fulfill({ status: 404 });
  });

  async function checkTargets(targets, expected, meaning = "") {
    await page.goto("https://anki-fixture.test/");
    await page.evaluate(async (options) => {
      const { initHintReveal } = await import("/_gv_hintReveal.js");
      await initHintReveal({
        content: ["#meaning", "#context"],
        excludeWords: new Set(),
        mode: "progressive",
        keyboardKey: null,
        button: "#hintButton",
        ...options,
      });
    }, targets);
    const blurredText = (selector) => page.locator(`${selector} .blurred-rest`).allTextContents()
      .then((letters) => letters.join(""));
    assert.equal(await blurredText("#meaning"), meaning);
    assert.equal(await blurredText("#context"), expected);
    assert.equal(await page.locator("#meaning details").count(), 1);
    assert.equal(await page.locator("#meaning a").getAttribute("href"), "#usage");
    assert.equal(await page.locator("#context b").textContent(), "zugeben");
    if (expected) {
      await page.locator("#hintButton").click();
      assert.ok((await blurredText("#context")).length < expected.length);
    } else {
      assert.equal(await page.locator("#hintButton").isDisabled(), true);
    }
  }

  await checkTargets(
    { hideTargetValues: ["zugeben", "", ""] },
    "zugeben"
  );
  await checkTargets(
    { hideTargetValues: ["  ZUGEBEN ", "", "eingestehen; gestand"], hideTargets: [{ field: "hide_1" }] },
    "zugebengestand"
  );
  await checkTargets({ hideTargets: [{ field: "word" }, { field: "base" }] }, "zugebengestand");
  await checkTargets({ hideTargets: [{ field: "hide_1" }] }, "muss");
  await checkTargets({ hideTargetValues: [" ", "", null] }, "");
  await checkTargets({ hideTargetValues: [] }, "");
  await checkTargets({ hideTargets: [] }, "Ichmusszugebendasssieesauchgestand", "Definitiontoadmitoracknowledgeusage");
} finally {
  await browser.close();
}

console.log("Direct and legacy hint target runtime tests passed");
