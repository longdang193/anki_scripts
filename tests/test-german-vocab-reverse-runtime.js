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
  ["/_audioReplay.js", "../src/audioReplay.js"],
  ["/_blur-exclude-words.txt", "../src/blur-exclude-words.txt"],
  ["/_gv_card-base.css", "../note_types/german_vocab/styles/card-base.css"],
  ["/_gv_card-components.css", "../note_types/german_vocab/styles/card-components.css"],
  ["/_card-base-shared.css", "../src/styles/card-base-shared.css"],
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

function renderCard(source,values) {
  while(source.includes("{{/")) {
    const next=source.replace(/{{([#^])(\w+)}}((?:(?!{{[#^]|{{\/)[\s\S])*){{\/\2}}/g,
      (_,mode,name,content)=>(mode==="#")===Boolean(values[name])?content:"");
    assert.notEqual(next,source);source=next;
  }
  return "<!doctype html><meta charset='utf-8'>"+source.replace(/{{(?:(?:edit|text|type):)?(\w+)}}/g,(_,name)=>values[name]??"");
}

function renderFront(initialReveal, values=fields) {
  // Resolve only the field/section syntax used by this canonical Anki front.
  let html = renderCard(reverseFront, values);
  if (initialReveal !== undefined) {
    const setting = /(\bconst INITIAL_HINT_LETTERS = )\d+(;)/;
    assert.match(html, setting, "reverse front must expose the template setting");
    html = html.replace(setting, (_match, prefix, suffix) => prefix + initialReveal + suffix);
  }
  return html;
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  let fixture;
  let deferHints;
  await page.route("https://anki-reverse-fixture.test/**", async (route) => {
    const name = new URL(route.request().url()).pathname;
    if (name === "/") return route.fulfill({ contentType: "text/html", body: fixture });
    if (name === "/_gv_hintReveal.js" && deferHints) await deferHints;
    if (assets.has(name)) {
      return route.fulfill({
        contentType: name.endsWith(".js") ? "text/javascript" : name.endsWith(".css") ? "text/css" : "text/plain",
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
    assert.equal(await hiddenSuffix("#reverseWord"), "aufmachen".slice(expected));
    assert.equal(await page.locator("#reverseWord").evaluate(el => el.nextElementSibling.querySelector("#meaning") !== null), true);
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
    assert.equal(await hiddenSuffix("#reverseWord"), "aufmachen".slice(expected + 1));
    assert.equal(await hiddenSuffix("#split-target"), "aufmachen".slice(expected + 1));
    await page.locator("#hintButton").click();
    assert.equal(await hiddenSuffix("#reverseWord"), "aufmachen".slice(expected + 2));
    assert.equal(await hiddenSuffix("#split-target"), "aufmachen".slice(expected + 2));
  }
  // The actual CSS keeps the dedicated answer invisible until the renderer
  // has masked it, even if the script/media request is slow.
  let resumeHints;
  deferHints = new Promise(resolve => { resumeHints = resolve; });
  fixture = renderFront(undefined, {...fields, word:'<b>[Aufmachen|nid1234567890123]</b> [(aufmachen)]', word_inf:'aufmachen'});
  await page.goto("https://anki-reverse-fixture.test/", {waitUntil:"commit"});
  await page.waitForFunction(()=>{const el=document.querySelector("#reverseWord");return el && getComputedStyle(el).visibility==="hidden"});
  assert.equal(await page.locator("#reverseWord [data-should-conceal]").count(),0);
  resumeHints();
  deferHints = undefined;
  await page.locator("#reverseWord .blurred-rest").first().waitFor();
  assert.equal(await hiddenSuffix("#reverseWord"),"ufmachen");
  assert.equal(await page.locator("#reverseWord b a.noteLink").count(),1);
  const tooltip=page.locator("#reverseWord .pronunciation-tooltip");
  assert.equal(await tooltip.evaluate(el=>getComputedStyle(el).visibility),"hidden");
  for(let n=0;n<10 && await hiddenSuffix("#reverseWord");n++) await page.locator("#hintButton").click();
  assert.equal(await hiddenSuffix("#reverseWord"),"");
  assert.equal(await tooltip.evaluate(el=>getComputedStyle(el).visibility),"visible");
  fixture = renderFront(undefined,{...fields,word:""});
  await page.goto("https://anki-reverse-fixture.test/");
  assert.equal(await page.locator("#reverseWord").count(),0);
  // Explicit vocabulary wins over automatic exclusions only when the
  // primary tested word is one lexical word. Context and phrases keep the
  // established stopword policy, including configured multiword targets.
  for (const [word,base,variants,context,meaning,expected,headerExpected = word.slice(1)] of [
    ["dass","","","Ich weiß, <b>das</b>s sie kommt.","dass = that","ass"],
    ["dass","","","Ich weiß dass/und hier noch steht.","dass = that","ass"],
    ["nur","","","Das kostet nur fünf Euro.","nur = only, just","ur"],
    ["auch","","doch; dass","Ich kann auch doch, dass sie es und nur sagen.","auch = also","uchochass"],
    ["doch","auch","dass, nur","DOCH, auch; dass, Nur. Aber sie und es bleiben sichtbar.","doch = however","OCHuchassur"],
    ["nur heute","","doch; auch","Nur heute, doch auch: sonst nichts.","nur heute = only today","",""],
    ["nur arbeiten","","doch","Wir wollen nur arbeiten, doch nicht warten.","nur arbeiten = only work","rbeiten","rbeiten"],
    ["etwas herstellen","","","Wir wollen etwas herstellen.","etwas herstellen = to manufacture","erstellen","erstellen"],
    ["et<b>was</b> herstellen","","","Wir wollen etwas herstellen.","etwas herstellen = to manufacture","erstellen","erstellen"],
    ["<b>nu</b>r [(nur)]","","","Das kostet nur f\u00fcnf Euro.","nur = only","ur","ur"],
    ["nur","","heute arbeiten","Nur heute arbeiten wir und sie auch.","nur = only","urrbeiten"],
  ]) {
    fixture=renderFront(undefined,{show_reverse:"1",word,word_inf:base,word_variants:variants,meaning,de_1:context,en_1:"Visible translation"});
    await page.goto("https://anki-reverse-fixture.test/");
    await page.locator("#contextShuffled .exp-word").first().waitFor();
    assert.equal(await hiddenSuffix("#contextShuffled"),expected,word+" exact context mask");
    assert.equal(await hiddenSuffix("#reverseWord"),headerExpected,word+" header mask");
    assert.equal(await page.locator("#reverseWord").getAttribute("data-hint-ready"),"");
    if (word.includes("herstellen")) {
      assert.equal(await page.locator('#reverseWord .exp-word[data-text="etwas"][data-should-conceal="false"]').count(),word.includes("<b>")?2:1);
      await page.locator("#hintButton").click();
      assert.equal(await hiddenSuffix("#reverseWord"),"rstellen");
      assert.equal(await hiddenSuffix("#contextShuffled"),"rstellen");
    }
    if(word==="dass" && context.includes("<b>")) {
      assert.equal(await hiddenSuffix("#contextShuffled b"),"as","excluded rich-text fragment must remain part of the one named word");
      await page.locator("#hintButton").click();
      assert.equal(await hiddenSuffix("#contextShuffled"),"ss","one prefix across formatting boundary");
      await page.locator("#hintButton").click();
      assert.equal(await hiddenSuffix("#contextShuffled"),"s");
    }
    if(word==="nur" && !variants) {
      assert.equal(await hiddenSuffix("#meaning"),"ur");
      await page.locator("#contextShuffled .blurred-rest").first().click();
      assert.equal(await hiddenSuffix("#contextShuffled"),"r");
      await page.locator("#hintButton").click();
      assert.equal(await hiddenSuffix("#contextShuffled"),"r");
      assert.equal(await hiddenSuffix("#meaning"),"r");
      await page.keyboard.press("8");
      await page.waitForFunction(()=>document.querySelector("#hintButton").disabled);
      assert.equal(await hiddenSuffix("#contextShuffled"),"");
      assert.equal(await hiddenSuffix("#meaning"),"");
    }
  }
  // Sense labels in the headword distinguish dictionary entries, not lexical
  // words. The user's excluded Bitte (a) must still be a named single target.
  const originalExclusions=assets.get("/_blur-exclude-words.txt");
  assets.set("/_blur-exclude-words.txt", originalExclusions+"\nBITTE\nbitten\nman\n");
  for(const [word,base,variants,expected,headerExpected,initial] of [
    ["Bitte (a)","Bitte","Bitte; Bitten","itte","itte",1],
    ["Bitte (a)","Bitte","Bitte; Bitten","Bitte","Bitte",0],
    ["<b>Bit</b>te (b)","bitte","Bitten","itte","itte",1],
    ["Bitte (2)","","Bitte; Bitten","itte","itte",1],
    ["Bitte (a)","bitten","Bitten","","a",0],
    ["Bitte (Plan)","Bitte","Bitte; Bitten","","lan",1],
    ["Bitte (B)","Bitte","Bitte; Bitten","","B",0],
    ["man Bitte (a)","Bitte","Bitte; Bitten","","a",0],
  ]) {
    fixture=renderFront(initial,{show_reverse:"1",word,word_inf:base,word_variants:variants,
      meaning:"die Bitte = request",de_1:"Ich habe noch eine Bitte.",en_1:"I have one more request."});
    await page.goto("https://anki-reverse-fixture.test/");
    await page.locator("#reverseWord[data-hint-ready]").waitFor();
    assert.equal(await hiddenSuffix("#reverseWord"),headerExpected,word+" annotated header");
    assert.equal(await hiddenSuffix("#meaning"),expected,word+" annotated meaning");
    assert.equal(await hiddenSuffix("#contextShuffled"),expected,word+" annotated context");
    if(expected) {
      assert.equal(await page.locator("#reverseWord .exp-word[data-should-conceal=false]").last().innerText(),word.match(/\([^()]+\)$/)[0]);
      await page.locator("#hintButton").click();
      assert.equal(await hiddenSuffix("#reverseWord"),headerExpected.slice(1));
      assert.equal(await hiddenSuffix("#meaning"),expected.slice(1));
      assert.equal(await hiddenSuffix("#contextShuffled"),expected.slice(1));
    }
  }
  // Aliases and repeated case variants should still mask, without expanding
  // the override to unrelated exclusions or the label itself in context.
  fixture=renderFront(0,{show_reverse:"1",word:"Bitte (a)",word_inf:"Bitte",word_variants:"Bitte; Bitten",
    meaning:"die Bitte = request",de_1:"Man sagt Bitte (a), BITTEN und bitte.",en_1:"Visible translation"});
  await page.goto("https://anki-reverse-fixture.test/");
  await page.locator("#reverseWord[data-hint-ready]").waitFor();
  assert.equal(await hiddenSuffix("#contextShuffled"),"BitteBITTENbitte");
  assert.equal(await page.locator('#contextShuffled .exp-word[data-text="Man"]').innerText(),"Man");
  assert.equal(await page.locator('#contextShuffled .exp-word[data-text="(a),"]').innerText(),"(a),");
  assets.set("/_blur-exclude-words.txt",originalExclusions);
  // IMAGE_Q uses canonical cache fields rather than direct target values,
  // and deliberately starts with zero letters. It must opt into the same
  // explicit single-word override without altering its initial hint policy.
  const imageFront=await read("../note_types/german_vocab/german_vocab_image_q_01_front.html");
  for(const [word,variants,de_1,expected] of [
    ["nur","doch","Das kostet nur fünf Euro, doch nicht mehr.","nurdoch"],
    ["nur arbeiten","doch","Wir wollen nur arbeiten, doch nicht warten.","arbeiten"],
  ]) {
    fixture=renderCard(imageFront,{image_question:"Question",word,word_variants:variants,meaning:word+" = Definition",de_1,en_1:"Visible translation"});
    await page.goto("https://anki-reverse-fixture.test/");
    await page.locator("#contextShuffled .exp-word").first().waitFor();
    assert.equal(await hiddenSuffix("#contextShuffled"),expected,word+" IMAGE_Q mask");
    await page.locator("#hintButton").click();
    assert.equal(await hiddenSuffix("#contextShuffled"),word==="nur"?"uroch":"rbeiten");
  }
  assets.set("/_blur-exclude-words.txt",originalExclusions+"\nBITTE\nbitten\n");
  fixture=renderCard(imageFront,{image_question:"Question",word:"Bitte (a)",word_inf:"Bitte",word_variants:"Bitte; Bitten",meaning:"die Bitte = request",de_1:"Bitte und Bitten.",en_1:"Visible translation"});
  await page.goto("https://anki-reverse-fixture.test/");
  await page.locator("#contextShuffled .exp-word").first().waitFor();
  assert.equal(await hiddenSuffix("#contextShuffled"),"BitteBitten");
  assert.equal(await hiddenSuffix("#meaning"),"Bitte");
  await page.locator("#hintButton").click();
  assert.equal(await hiddenSuffix("#contextShuffled"),"itteitten");
  assets.set("/_blur-exclude-words.txt",originalExclusions);
  // The actual listening/speaking fronts use standalone hide_1. Their
  // single-word choice wins, while a phrase and an empty field keep the
  // existing automatic exclusions and each card's initial-letter policy.
  for(const [file,gate,initial] of [
    ["german_vocab_card_5_01_front.html","de_1_wave",0],
    ["german_vocab_speaking_01_front.html","de_1_speaking",1],
  ]) {
    const source=await read("../note_types/german_vocab/"+file);
    for(const [hide_1,expected] of [["nur","nur".slice(initial)],["nur arbeiten","arbeiten".slice(initial)],["",null]]) {
      fixture=renderCard(source,{[gate]:"fixture.mp3",hide_1,de_1:"Wir wollen nur arbeiten, doch nicht warten.",en_1:"Visible translation"});
      await page.goto("https://anki-reverse-fixture.test/");
      await page.locator("#de-container .exp-word").first().waitFor();
      if(expected===null) {
        assert.equal(await hiddenSuffix('#de-container .exp-word[data-text="nur"]'),"");
        assert.ok((await hiddenSuffix("#de-container")).length>0);
      } else {
        assert.equal(await hiddenSuffix("#de-container"),expected,file+" hide_1="+hide_1);
        await page.locator("#hint-button").click();
        assert.equal(await hiddenSuffix("#de-container"),expected.slice(1));
      }
    }
  }
  assert.deepEqual(pageErrors, []);
} finally {
  await browser.close();
}

console.log("Reverse front passes default 1, legacy 0, and custom 2 initial letters");
