import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";

const assets = new Map(await Promise.all([
  ["/_blurReveal.js", "../src/blurReveal.js"],
  ["/_domUtils.js", "../src/domUtils.js"],
  ["/_pronunciationTooltips.js", "../src/pronunciationTooltips.js"],
].map(async ([name, file]) => [name, await fs.readFile(new URL(file, import.meta.url), "utf8")])));
const browser=await chromium.launch();
try {
  const page=await browser.newPage();
  let fixture, release, requested;
  page.on("pageerror",error=>console.error(error));
  await page.route("https://speaking-lifecycle.test/**",async route=>{
    const name=new URL(route.request().url()).pathname;
    if(name==="/")return route.fulfill({contentType:"text/html",body:fixture});
    if(assets.has(name))return route.fulfill({contentType:"text/javascript",body:assets.get(name)});
    if(name==="/_blur-exclude-words.txt"){
      requested();await new Promise(resolve=>{release=resolve;});
      return route.fulfill({contentType:"text/plain",body:""});
    }
    return route.fulfill({status:404});
  });
  async function begin(script,container){
    fixture=`<!doctype html><meta charset="utf-8"><script>globalThis.onShownHook=[];</script><div id="${container}">fresh phrase</div><div id="example1">fresh phrase</div><div id="toHideData"></div><button id="hint-button">Show Hint</button>${script}`;
    const seen=new Promise(resolve=>{requested=resolve;});
    await page.goto("https://speaking-lifecycle.test/",{waitUntil:"domcontentloaded"});
    await seen;
    await page.waitForFunction(()=>globalThis.onShownHook.length===1);
  }
  for(let n=1;n<=5;n++)for(const suffix of ["front","front_reversed"]){
    const source=await fs.readFile(new URL(`../note_types/speaking_a2/ex_${n}_${suffix}.html`,import.meta.url),"utf8");
    const script=source.match(/<script type="module">[\s\S]*?<\/script>/)[0];
    // Derive the fixture from rendered markup/field direction, not the script
    // being tested, otherwise a wrong selector can validate its own fixture.
    const container=suffix==="front_reversed"?"en-container":"de-container";
    assert.ok(source.includes(`id="${container}"`),`${n}/${suffix} expression markup`);
    assert.ok(script.includes(`document.getElementById("${container}")`),`${n}/${suffix} initializer owner matches markup`);
    await begin(script,container);
    // Ready and onShown callbacks can overlap; only one is allowed to render.
    await page.evaluate(()=>{globalThis.onShownHook[0]();globalThis.onShownHook[0]();});
    release();
    await page.locator(`#${container} .word-by-word-render`).waitFor();
    assert.equal(await page.locator(`#${container} .exp-word`).count(),2,`${n}/${suffix} word wrappers`);
    assert.equal(await page.locator("#example1 .hidden-phrase").count(),1);
    await page.locator("#hint-button").click();
    assert.equal(await page.locator(`#${container} .blurred-rest`).count(),9);
    await begin(script,container);
    await page.evaluate(id=>{document.body.innerHTML=`<div id="${id}">new untouched card</div><div id="example1">new example</div><div id="toHideData"></div><button id="hint-button">New hint</button>`;},container);
    release();
    // Joining the callback after the fetch has settled ensures any stale
    // continuation has had a chance to run before checking the new question.
    await page.evaluate(async()=>{ await globalThis.onShownHook[0](); await new Promise(resolve=>setTimeout(resolve,30)); });
    assert.equal(await page.locator(`#${container}`).innerHTML(),"new untouched card",`${n}/${suffix} stale callback`);
    assert.equal(await page.locator("#example1").innerHTML(),"new example");
  }
} finally { await browser.close(); }
console.log("All ten Speaking A2 question initializers retain card ownership");
