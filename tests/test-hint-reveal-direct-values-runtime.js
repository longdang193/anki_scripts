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

  // A single named hide_1 word also overrides the automatic stopword list,
  // while empty/automatic targets still respect it. The caller's Set is
  // never mutated (it may be reused by Langcloze or a later card).
  await checkTargets({hideTargets:[{field:"hide_1"}],excludeWords:["muss","ich","dass"]},"muss");
  await checkTargets({hideTargets:[],excludeWords:["muss","ich","dass"]},"zugebensieesauchgestand","Definitiontoadmitoracknowledgeusage");
  await page.goto("https://anki-fixture.test/");
  const retained=await page.evaluate(async()=>{
    const {initHintReveal}=await import("/_gv_hintReveal.js");
    const exclusions=new Set(["muss","dessen","ich"]);
    await initHintReveal({content:"#context",hideTargetValues:["muss"],excludeWords:exclusions,mode:"progressive",keyboardKey:null,button:"#hintButton"});
    return [...exclusions];
  });
  assert.deepEqual(retained,["muss","dessen","ich"]);
  assert.equal((await page.locator("#context .blurred-rest").allTextContents()).join(""),"muss");
  // Dispatch and replace the owner in the same browser task, before the
  // shortcut's zero-delay timer can run. Both owners deliberately stay live.
  const ownership = await page.evaluate(async () => {
    const { bindHintRevealShortcut } = await import("/_gv_hintReveal.js");
    const oldButton = document.querySelector("#hintButton");
    const nextButton = document.createElement("button");
    document.body.append(nextButton);
    let stale = 0, current = 0, cleaned = 0, inactive = 0, independent = 0;
    let active = true;
    const press = key => document.body.dispatchEvent(new KeyboardEvent("keydown", {
      key, code: "Digit" + key, bubbles: true, cancelable: true
    }));
    const drain = () => new Promise(resolve => setTimeout(resolve, 0));
    const disposeOld = bindHintRevealShortcut(() => stale++, "8", () => oldButton.isConnected);
    press("8");
    const disposeNew = bindHintRevealShortcut(() => current++, "8", () => nextButton.isConnected);
    await drain();
    const afterHandoff = { stale, current, oldStillConnected: oldButton.isConnected, newStillConnected: nextButton.isConnected };
    // A real press after the handoff belongs to the new owner, not the old one.
    disposeOld();
    press("8");
    await drain();
    disposeNew();

    const cleanup = bindHintRevealShortcut(() => cleaned++, "8", () => true);
    press("8");
    cleanup();
    await drain();

    const disposeInactive = bindHintRevealShortcut(() => inactive++, "8", () => active);
    press("8");
    active = false;
    await drain();
    disposeInactive();

    // Changing a different key's owner must not cancel key 8's queued action.
    const disposeIndependent = bindHintRevealShortcut(() => independent++, "8", () => true);
    press("8");
    const disposeOther = bindHintRevealShortcut(() => {}, "9", () => true);
    await drain();
    disposeIndependent();
    disposeOther();
    return { afterHandoff, stale, current, cleaned, inactive, independent };
  });
  assert.deepEqual(ownership, {
    afterHandoff: { stale: 0, current: 0, oldStillConnected: true, newStillConnected: true },
    stale: 0, current: 1, cleaned: 0, inactive: 0, independent: 1
  }, "queued shortcuts must still belong to the same live registry owner at dispatch time");

} finally {
  await browser.close();
}

console.log("Direct and legacy hint target runtime tests passed");
