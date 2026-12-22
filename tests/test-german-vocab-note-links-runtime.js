import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";

const read = file => fs.readFile(new URL("../" + file, import.meta.url), "utf8");
const config = JSON.parse(await read("tools/deploy-config.json"));
const assets = new Map(Object.entries(config.sharedScripts).map(([source, name]) => ["/" + name, source]));
const { templates } = JSON.parse(await read("tools/note-type-config.json")).note_types.vocab_german_v3;
const fields = {
  word: "Essen [(ˈɛsn̩)]", word_inf: "essen",
  meaning: "[Essen|nid1234567890121] [(ˈɛsn̩)] = food, meal",
  de_1: "Das [Essen|nid1234567890121] schmeckt gut.",
  see_also: "das [Essen|nid1234567890121] = food, meal<br>der [Zahn|nid1234567890122] = tooth<br>[probieren|nid1234567890123] = to try, to taste<br>[zerkauen|nid1234567890124] [(t͡sɛɐ̯ˈkaʊ̯ən)]",
};
for(let i = 1; i <= 5; i++) fields["other_" + i + "_note"] = fields.see_also;

function render(source) {
  const section = /{{([#^])(\w+)}}((?:(?!{{[#^]|{{\/)[\s\S])*){{\/\2}}/g;
  while (source.includes("{{/")) {
    const next = source.replace(section, (_, mode, field, content) =>
      ((mode === "#") === Boolean(fields[field])) ? content : "");
    assert.notEqual(next, source);
    source = next;
  }
  return source.replace(/{{(?:(?:edit|text|type):)?(\w+)}}/g, (_, field) => fields[field] ?? "");
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  let fixture;
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("https://www.dwds.de/**", route => route.fulfill({ body: "" }));
  await page.route("https://note-links.test/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html", body: "<!doctype html><meta charset=utf-8>" + fixture });
    if (assets.has(path)) return route.fulfill({ contentType: "text/javascript", body: await read(assets.get(path)) });
    if (path.endsWith(".css")) return route.fulfill({ contentType: "text/css", body: "" });
    return route.fulfill({ status: 404 });
  });
  let count = 0;
  for (const card of templates) {
    const source = await read("note_types/german_vocab/" + card.back_template);
    if (!source.includes('renderNoteLinks(document,')) continue;
    errors.length = 0;
    fixture = render(source);
    await page.goto("https://note-links.test/");
    assert.deepEqual(errors, [], card.back_template);
    const links = page.locator(".gv-see-also a.noteLink");
    assert.deepEqual(await links.allTextContents(), ["Essen", "Zahn", "probieren", "zerkauen"], card.back_template);
    assert.deepEqual(await links.evaluateAll(nodes => nodes.map(n => n.getAttribute("href"))),
      ["1234567890121", "1234567890122", "1234567890123", "1234567890124"].map(id => "https://ankiuser.net/edit/" + id));
    assert.equal(await page.locator(".gv-see-also .pronunciation-tooltip").count(), 1);
    const meaningLinks = page.locator(".gv-meaning .noteLink");
    const expectedMeaningLinks = (await page.locator(".gv-meaning .gv-context-line").count()) ? 2 : 1;
    assert.equal(await meaningLinks.count(), expectedMeaningLinks, card.back_template);
    assert.equal(await meaningLinks.locator("b").count(), expectedMeaningLinks);
    assert.equal(await page.locator(".gv-see-also .gv-separator-item").count(), 3);
    assert.doesNotMatch(await page.locator(".gv-see-also").innerText(), /\|nid/);
    const notes = page.locator(".gv-variant-question-note, .gv-collocation-note");
    if (await notes.count()) {
      assert.deepEqual(await notes.locator("a.noteLink").allTextContents(), ["Essen", "Zahn", "probieren", "zerkauen"]);
      assert.doesNotMatch(await notes.innerText(), /\|nid/);
    }
    await page.locator('[data-dictionary="dwds"]').click();
    assert.equal(await page.locator("#gv-dictionary-iframe").getAttribute("src"), "https://www.dwds.de/?q=Essen&from=wb");
    count++;
  }
  assert.equal(count, 9);
  console.log("Note links, pronunciation, highlighted target, separators and dictionary verified on all nine link-enabled VOCAB backs");
} finally {
  await browser.close();
}
