import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";

const read = (file) => fs.readFile(new URL(file, import.meta.url), "utf8");
const assets = new Map(await Promise.all([
  ["/_noteLinkRenderer.js", "../src/noteLinkRenderer.js"],
  ["/_gv_hintReveal.js", "../src/hintReveal.js"],
  ["/_blurReveal.js", "../src/blurReveal.js"],
  ["/_domUtils.js", "../src/domUtils.js"],
  ["/_pronunciationTooltips.js", "../src/pronunciationTooltips.js"],
  ["/_blur-exclude-words.txt", "../src/blur-exclude-words.txt"],
].map(async ([name, file]) => [name, await read(file)])));

const reverseFront = await read("../note_types/german_vocab/german_vocab_card_2_reversed_01_front.html");
const fields = {
  show_reverse: "1",
  word: "aufmachen",
  word_inf: "aufgemacht",
  word_variants: "Ärger haben, Öl",
  meaning: "[Aufmachen|nid1234567890123] means to open.",
  de_1: 'Ich werde die Tür <span id="split-target"><b>auf</b><em>machen</em></span>. ' +
    'Sie könnten <span id="phrase-target">Ärger haben</span> oder <span id="short-target">Öl</span> kaufen.',
  en_1: "A non-target translation.",
};

function renderFront(initialReveal) {
  // Resolve only the field/section syntax used by this canonical Anki front.
  let html = reverseFront
    .replace(/{{#(\w+)}}([\s\S]*?){{\/\1}}/g, (_match, field, content) => fields[field] ? content : "")
    .replace(/{{(\w+)}}/g, (_match, field) => fields[field] ?? "");
  if (initialReveal !== undefined) {
    const setting = /(\bconst INITIAL_HINT_LETTERS = )\d+(;)/;
    assert.match(html, setting, "reverse front must expose the template setting");
    html = html.replace(setting, (_match, prefix, suffix) => prefix + initialReveal + suffix);
  }
  return '<!doctype html><meta charset="utf-8">' + html;
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  let fixture;
  await page.route("https://anki-reverse-fixture.test/**", (route) => {
    const name = new URL(route.request().url()).pathname;
    if (name === "/") return route.fulfill({ contentType: "text/html", body: fixture });
    if (assets.has(name)) {
      return route.fulfill({
        contentType: name.endsWith(".js") ? "text/javascript" : "text/plain",
        body: assets.get(name),
      });
    }
    if (name.endsWith(".css")) return route.fulfill({ contentType: "text/css", body: "" });
    return route.fulfill({ status: 404 });
  });

  async function hiddenSuffix(selector) {
    return (await page.locator(selector + " .blurred-rest").allTextContents()).join("");
  }

  for (const [setting, expected] of [[undefined, 1], [0, 0], [2, 2]]) {
    fixture = renderFront(setting);
    await page.goto("https://anki-reverse-fixture.test/");
    await page.locator("#split-target .blurred-rest").first().waitFor();
    assert.equal(await hiddenSuffix("#split-target"), "aufmachen".slice(expected));
    assert.equal(await hiddenSuffix("#phrase-target"), "Ärger".slice(expected) + "haben".slice(expected));
    assert.equal(await hiddenSuffix("#short-target"), "Öl".slice(expected));
    assert.equal(await hiddenSuffix("#meaning a.noteLink"), "Aufmachen".slice(expected));
    assert.equal(await page.locator("#split-target b").textContent(), "auf");
    assert.equal(await page.locator("#split-target em").textContent(), "machen");
    assert.equal(await page.locator("#meaning a.noteLink").getAttribute("href"), "https://ankiuser.net/edit/1234567890123");
    assert.equal(await hiddenSuffix(".gv-meaning-translation"), "");

    await page.keyboard.press("8");
    await page.waitForFunction((count) =>
      document.querySelector("#split-target .exp-word")?.dataset.revealed === String(count), expected + 1);
    assert.equal(await hiddenSuffix("#split-target"), "aufmachen".slice(expected + 1));
    await page.locator("#hintButton").click();
    assert.equal(await hiddenSuffix("#split-target"), "aufmachen".slice(expected + 2));
  }
  assert.deepEqual(pageErrors, []);
} finally {
  await browser.close();
}

console.log("Reverse front passes default 1, legacy 0, and custom 2 initial letters");
