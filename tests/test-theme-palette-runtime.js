import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

// Read deployed CSS by the real media names. No copies of production rules.
const read = file => fs.readFile(new URL("../" + file, import.meta.url), "utf8");
const config = JSON.parse(await read("tools/deploy-config.json"));
const assets = new Map();
for (const entries of [config.sharedStyles, ...Object.values(config.packages).flatMap(p=>[p.styles,p.scripts])]) {
  for (const [file,names] of Object.entries(entries || {})) for (const name of [names].flat()) {
    if (name.endsWith(".css")) assets.set("/"+name,file);
  }
}
const common = `<span class="bg_yellow" data-check>Highlight</span><span class="fg_blue" data-check>Color</span>
  <span class="bold_red" data-check>Emphasis</span><table data-check><tr><th data-check>Heading</th><td data-check>Meaning</td></tr></table>`;
const hint = cls => `<button class="${cls}" data-check data-hint>Show Hint</button>`;
const mask = `<span class="exp-word" data-check>a<span class="blurred-rest" data-check>b</span></span>`;
const tooltip = '<span class="pronunciation-tooltip" data-check><span class="tooltiptext" data-check>IPA</span></span>';
const fixtures = [
  {name:"vocab", links:["_gv_card-base.css","_gv_card-components.css"],body:`<section class="gv-card gv-card--reverse" data-check><header class="gv-word-header" data-check>Wort</header><div class="gv-meaning" data-check>${mask}${tooltip}<span class="gv-meaning-translation" data-check>Word</span></div><div class="gv-gender-band" data-gender="der/die" data-check>der/die</div><span class="gv-article-pill" data-article="der" data-check>der</span><span class="gv-tag-pill" data-check>Tag</span><span class="gv-tag-float" data-check>Tag</span>${hint("gv-hint-button")}${common}</section>`},
  {name:"speaking", links:["_sa2_card-base.css","_sa2_card-components.css"],body:`<section class="sa2-card" data-check><div class="sa2-expression-text" data-check>${mask}${tooltip}</div><div class="sa2-meaning-text" data-check>Meaning</div><hr class="sa2-separator" data-check>${hint("hint-button")}${common}</section>`},
  {name:"listening",links:["_ls2_card-base.css","_ls2_card-components.css"],body:`<div class="custom-player" data-check><button id="playBtn" class="play-btn" data-check>Play</button><span class="time-display" data-check>0:00</span></div><button class="speed-btn" data-check>0.8</button><button class="speed-btn active-speed" data-check>1</button><div class="sentence-group current-sentence underlined" data-check><span class="word" data-check>Wort</span></div><div class="translation" data-check>Word</div>${common}`},
  {name:"TF",model:"note_types/TF/styles/model.css",links:[],body:`<article class="card" data-check><span class="tags" data-check>Tag</span><span class="current-cloze" data-check>Wort</span><span class="cloze" data-check>Wort</span><input class="ftb" value="Word" data-check><pre data-check><code data-check>Code</code></pre>${common}</article>`},
  {name:"langcloze",model:"note_types/TF/styles/model.css",links:["_langcloze.css"],body:`<section data-langcloze-front data-langcloze-mask="dots" data-check><span class="current-cloze" data-check>${mask}</span><div class="langcloze-hint-row" data-check>${hint("langcloze-hint-button")}</div><button class="langcloze-record-button" aria-pressed="true" data-check>Stop</button>${common}</section>`},
];
const baseline = process.env.THEME_STYLE_BASELINE;
const variants = baseline ? [baseline,"current"] : ["current"];
const cache=new Map();
async function load(file,variant) {
  const key=variant+":"+file;
  if(!cache.has(key)) cache.set(key,variant==="current" ? await read(file) : execFileSync("git",["show",variant+":"+file],{encoding:"utf8"}));
  return cache.get(key);
}
const browser=await chromium.launch();
try {
  const page=await browser.newPage();
  let html,variant,omitShared=false;
  const origin="https://theme-palette.test/";
  await page.route(origin+"**",async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==="/") return route.fulfill({contentType:"text/html",body:html});
    if(!assets.has(path)||(omitShared&&path==="/_card-base-shared.css")) return route.fulfill({status:404});
    return route.fulfill({contentType:"text/css",body:await load(assets.get(path),variant)});
  });
  let comparisons=0;
  const snapshot=()=>page.locator("[data-check]").evaluateAll(nodes=>nodes.map(el=>{
    const css=getComputedStyle(el),before=getComputedStyle(el,"::before"),after=getComputedStyle(el,"::after");
    const props=["color","backgroundColor","backgroundImage","borderTopColor","borderLeftColor","borderTopWidth","borderRadius","fontFamily","fontSize","fontWeight","fontStyle","textDecorationColor","textDecorationLine","lineHeight","filter","visibility","opacity","display","position","paddingTop","paddingLeft","marginTop","minHeight","boxShadow","webkitTextFillColor"];
    return [props.map(k=>css[k]),[before.backgroundColor,before.maskImage,before.width], [after.backgroundColor,after.width,after.height,after.borderColor]];
  }));
  const fixtureHtml=async (fixture,mode,extra="")=>'<html class="'+mode+'"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
    (fixture.model?"<style>"+await load(fixture.model,variant)+"</style>":"")+fixture.links.map(name=>'<link rel="stylesheet" href="'+name+'">').join("")+extra+'<body class="card '+mode+'">'+fixture.body+'</body></html>';
  for (const viewport of [{width:1280,height:800},{width:320,height:640}]) {
    await page.setViewportSize(viewport);
    for (const mode of ["","nightMode","night_mode"]) for (const fixture of fixtures) {
      let previous;
      for(variant of variants) {
        html='<!doctype html>'+await fixtureHtml(fixture,mode);
        await page.goto(origin);
        const actual=await snapshot();
        if(variant!=="current") previous=actual;
        else if(previous) assert.deepEqual(actual,previous,fixture.name+" "+mode+" "+viewport.width);
        if(variant==="current"&&fixture.body.includes("data-hint")) {
          const button=page.locator("[data-hint]");
          assert.equal(await button.evaluate(el=>getComputedStyle(el).backgroundColor),mode&&fixture.name==="speaking"?"rgba(240, 173, 78, 0.9)":"rgba(240, 173, 78, 0.8)");
          assert.equal(await button.evaluate(el=>getComputedStyle(el).borderRadius),"999px");
        }
        if(variant==="current"&&fixture.body.includes("blurred-rest")) {
          assert.equal(await page.locator(".blurred-rest").evaluate(el=>getComputedStyle(el,"::after").backgroundColor),mode?"rgb(169, 173, 181)":"rgb(115, 119, 129)");
        }
      }
      comparisons++;
    }
  }
  // One shared hint color overrides each consuming package; the older package
  // sheet still supplies its original color if the new shared media is absent.
  variant="current";
  for(const fixture of fixtures.filter(f=>f.body.includes("data-hint"))) {
    html='<!doctype html>'+await fixtureHtml(fixture,"",'<style>:root{--review-hint-fill:rgb(10, 20, 30)}</style>');
    await page.goto(origin);
    assert.equal(await page.locator("[data-hint]").evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(10, 20, 30)");
    omitShared=true;
    html='<!doctype html>'+await fixtureHtml(fixture,"");
    await page.goto(origin);
    assert.equal(await page.locator("[data-hint]").evaluate(el=>getComputedStyle(el).backgroundColor),"rgba(240, 173, 78, 0.8)");
    omitShared=false;
  }
  console.log(`Theme palette and selectors: ${comparisons} model/theme/viewport cases passed${baseline?" with exact baseline computed-style comparison":""}; shared token and missing-media fallback passed.`);
} finally { await browser.close(); }
