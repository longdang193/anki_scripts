import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";

const read = file => fs.readFile(new URL("../" + file, import.meta.url), "utf8");
const config = JSON.parse(await read("tools/deploy-config.json"));
const assets = new Map(Object.entries(config.sharedScripts).map(([source, name]) => ["/" + name, source]));
const componentCss = await read("note_types/german_vocab/styles/card-components.css");
const { templates } = JSON.parse(await read("tools/note-type-config.json")).note_types.vocab_german_v3;
const fields = {
  verb_present: "schneidet aus", verb_past: "schnitt aus", verb_perfect: "hat ausgeschnitten",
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
  let separatorRequests = 0;
  page.on("request", req => { if (/\/_separators\.js$/.test(req.url())) separatorRequests++; });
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
    await page.addStyleTag({ content: componentCss });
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
    assert.equal(await page.locator(".gv-see-also .gv-separator-item").count(), 0);
    const grammarBorders = await page.locator(".gv-grammar-item").evaluateAll(nodes => nodes.map(n => getComputedStyle(n).borderBottomWidth));
    assert.ok(grammarBorders.every(width => width === "0px"));
    if (source.includes("{{#verb_present}}")) assert.equal(grammarBorders.length, 3);
    await page.evaluate(() => document.body.classList.add("nightMode"));
    assert.ok((await page.locator(".gv-grammar-item").evaluateAll(nodes => nodes.map(n => getComputedStyle(n).borderBottomWidth))).every(width => width === "0px"));
    assert.equal(await page.locator(".gv-see-also br").count(), 3, "authored line breaks remain");
    assert.equal(await page.locator(".gv-see-also").innerText().then(s => s.trim().split("\n").filter(Boolean).length), 5, "heading plus four native lines");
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
  assert.equal(separatorRequests, 0, "updated backs do not load the old module");
  // Old installed templates can still import the media alias. The compatibility
  // export must not even query the DOM, let alone replace authored line breaks.
  const compatibility = await page.evaluate(async () => {
    const { applySeparators } = await import("/_separators.js");
    const before = document.body.innerHTML;
    const original = document.querySelectorAll;
    document.querySelectorAll = () => { throw new Error("unexpected separator DOM scan"); };
    try { applySeparators({ selector: "[data-separators]" }); }
    finally { document.querySelectorAll = original; }
    return document.body.innerHTML === before;
  });
  assert.equal(compatibility, true);
  console.log("Note links, pronunciation, highlighted target, native line breaks and dictionary verified on all nine link-enabled VOCAB backs");
} finally {
  await browser.close();
}
