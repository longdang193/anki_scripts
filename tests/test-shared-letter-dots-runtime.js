import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const read = file => fs.readFile(new URL("../" + file, import.meta.url), "utf8");
const config = JSON.parse(await read("tools/deploy-config.json"));
const assets = new Map();
for (const entries of [config.sharedScripts, config.sharedScriptAliases,
    config.sharedData, config.sharedDataAliases, config.sharedStyles,
    ...Object.values(config.packages).flatMap(p=>[p.scripts,p.styles])]) {
  for (const [file,names] of Object.entries(entries || {})) {
    for (const name of [names].flat()) assets.set("/" + name,file);
  }
}
function substitute(source, fields) {
  while (source.includes("{{/")) {
    const next = source.replace(/{{([#^])(\w+)}}((?:(?!{{[#^]|{{\/)[\s\S])*){{\/\2}}/g,
      (_, mode, name, content) => ((mode === "#") === Boolean(fields[name])) ? content : "");
    assert.notEqual(next,source);
    source=next;
  }
  return source.replace(/{{(?:edit:|text:|type:)?(\w+)}}/g,(_,name)=>fields[name]||"");
}
const sample = "iiiiiii WWWWWWW";
const vocab = {show_reverse:"1",image_question:"Question",word:"abgesagt",word_inf:"absagen",
  word_variants:sample,meaning:"abgesagt = cancelled",
  de_1:"Das Konzert wurde wegen des Regens abgesagt. <span id='gap'>iiii<b>iii</b> WWWWWWW</span>",
  en_1:"The concert was cancelled because of the rain."};
const speaking = {de_1:"<span id='gap'>"+sample+"</span>",en_1:"<span id='gap'>"+sample+"</span>",hide_1:sample};
const fixtures = [
  ["vocabulary reverse","german_vocab/german_vocab_card_2_reversed_01_front.html",vocab,"#hintButton"],
  ["vocabulary image","german_vocab/german_vocab_image_q_01_front.html",vocab,"#hintButton"],
  ["speaking A2 named phrase","speaking_a2/ex_1_front.html",speaking,"#hint-button"],
  ["speaking A2 word-by-word","speaking_a2/ex_1_front.html",{...speaking,hide_1:""},"#hint-button"],
  ["legacy dialogue","speaking/german_speaking_1-front.html",{speaker1:"1",Card:"Speaker 1",
    topic:"Example",transcript:"Speaker 1: ((c1::"+sample+"::hint))"},"#hint-button"]
];
const browser=await chromium.launch();
const base="https://shared-letter-dots.test/";
try {
  let html, missingShared=false;
  // Optional exact prior media snapshots for local mixed-sync verification.
  const previousDir=process.env.SHARED_DOTS_PREVIOUS_MEDIA;
  let previousAssets=new Set();
  const page=await browser.newPage({viewport:{width:1720,height:500}});
  await page.route(base+"**",async route=>{
    const urlPath=new URL(route.request().url()).pathname;
    if(urlPath==="/") return route.fulfill({contentType:"text/html",body:html});
    if(!assets.has(urlPath) || (missingShared && urlPath==="/_card-base-shared.css")) return route.fulfill({status:404});
    const body=previousAssets.has(urlPath)
      ? await fs.readFile(path.join(previousDir,urlPath.slice(1)),"utf8")
      : await read(assets.get(urlPath));
    return route.fulfill({contentType:urlPath.endsWith(".js")?"text/javascript":urlPath.endsWith(".css")?"text/css":"text/plain",body});
  });
  const concealed=()=>page.locator("span.blurred-rest");
  async function render(fixture, dark, width) {
    await page.setViewportSize({width,height:600});
    const source=await read("note_types/"+fixture[1]);
    html="<!doctype html><meta charset='utf-8'><meta name='viewport' content='width=device-width, initial-scale=1'><body class='card"+(dark?" nightMode":"")+"'>"+substitute(source,fixture[2]);
    await page.goto(base);
    await concealed().first().waitFor();
  }
  async function dots(color) {
    const result=await concealed().evaluateAll(nodes=>nodes.map(el=>{
      const css=getComputedStyle(el), dot=getComputedStyle(el,"::after");
      return {color:css.color, fill:css.webkitTextFillColor, filter:css.filter, width:parseFloat(css.width),
        font:parseFloat(css.fontSize), diameter:parseFloat(dot.width), dot:dot.backgroundColor, radius:dot.borderRadius};
    }));
    assert.ok(result.length);
    for(const d of result){
      assert.equal(d.color,"rgba(0, 0, 0, 0)");
      assert.equal(d.fill,"rgba(0, 0, 0, 0)");
      assert.equal(d.filter,"none");
      assert.ok(Math.abs(d.width-d.font*.50)<.15);
      assert.ok(Math.abs(d.diameter-d.font*.16)<.15);
      assert.equal(d.radius,"50%");
      assert.equal(d.dot,color);
    }
  }
  const naturalWordSpacing=nodes=>nodes.every(el=>parseFloat(getComputedStyle(el).wordSpacing)===0 || getComputedStyle(el).wordSpacing==="normal");
  const gapAttrs="[data-dot-gap-after]";
  async function maskedWordGap(){
    return concealed().evaluateAll(nodes=>{
      const a=nodes[6].getBoundingClientRect(),b=nodes[7].getBoundingClientRect();
      return {distance:b.x+b.width/2-a.x-a.width/2,pitch:a.width};
    });
  }
  for(const fixture of fixtures){
    for(const dark of [false,true]){
      await page.emulateMedia({forcedColors:"none",colorScheme:dark?"dark":"light"});
      await render(fixture,dark,1720);
      await dots(dark?"rgb(169, 173, 181)":"rgb(115, 119, 129)");
      assert.ok(await page.locator("#gap, .exp-word, .sa2-expression-text, .cloze-blur-item").evaluateAll(naturalWordSpacing),fixture[0]+" visible/context word spacing remains natural");
      const gap=await page.locator("#gap .blurred-rest, .sa2-expression-text .blurred-rest, .cloze-blur-item .blurred-rest").evaluateAll(nodes=>nodes.map(el=>{
        const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y,w:r.width,text:el.textContent};
      }));
      assert.ok(gap.some((cur,i)=>i && cur.text==="W" && gap[i-1].text==="i" && Math.abs(cur.y-gap[i-1].y)<1 &&
        cur.x-gap[i-1].x>2*cur.w),fixture[0]+" distinct word gap");
      if(fixture[0]==="vocabulary reverse"){
        assert.match(await concealed().allTextContents().then(x=>x.join("")),/bgesagt/);
        for(let i=1;i<gap.length;i++){
          const a=gap[i-1],b=gap[i];
          if(a.text===b.text && Math.abs(a.y-b.y)<1)
            assert.ok(Math.abs(b.x-a.x-b.w)<.2,"uniform pitch across formatted fragments");
        }
        const splitMarkers=await page.locator("#gap "+gapAttrs).evaluateAll(nodes=>nodes.map(el=>el.dataset.segmentText));
        assert.deepEqual(splitMarkers,["iii"],"only the final inline fragment receives a gap");
        const old=await concealed().count();
        await concealed().first().click();
        assert.equal(await concealed().count(),old-1,"individual dot can be revealed");
      }
      const old=await concealed().count();
      await page.locator(fixture[3]).click();
      assert.ok(await concealed().count()<old,fixture[0]+" hint reveal");
      for(let steps=0;steps<20 && await concealed().count();steps++) await page.locator(fixture[3]).click();
      assert.equal(await concealed().count(),0,fixture[0]+" all letters revealed");
      assert.ok(await page.locator("#gap, .sa2-expression-text, .cloze-blur-item").evaluateAll(naturalWordSpacing));
      assert.ok(await page.locator(gapAttrs).evaluateAll(nodes=>nodes.every(el=>parseFloat(getComputedStyle(el).marginInlineEnd)===0)),fixture[0]+" all gaps disappear on full reveal");
      await page.emulateMedia({forcedColors:"active",colorScheme:dark?"dark":"light"});
      await render(fixture,dark,320);
      await dots(await page.evaluate(()=>getComputedStyle(document.body).color));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),fixture[0]+" mobile layout");
    }
    console.log("Shared dots:",fixture[0],"light/dark, forced colors and hint behavior passed");
  }
  // Regression: the real reported reverse note had conspicuously stretched
  // English definition words because any mask widened inherited word-spacing.
  const ausSein=["aus sein reported reverse",fixtures[0][1],{show_reverse:"1",word:"aus sein (1)",
    word_inf:"aus sein",word_variants:"ist aus; war aus; ist aus gewesen; aus sein",
    meaning:"aus sein = to be turned off (electronic devices, lights, fire, etc.) (used when something is switched off or no longer active)",
    de_1:"Das Licht ist aus.",en_1:"The light is off."},"#hintButton"];
  const visibleEnglishGeometry=()=>page.locator("#meaning .exp-word").evaluateAll(nodes=>{
    const visible=nodes.filter(el=>["to","be","turned","off"].includes(el.textContent)).slice(0,4);
    const rects=visible.map(el=>el.getBoundingClientRect());
    return {text:visible.map(el=>el.textContent),gaps:rects.slice(1).map((r,i)=>r.x-rects[i].right),
      line:rects.every(r=>Math.abs(r.y-rects[0].y)<1),margin:visible.map(el=>parseFloat(getComputedStyle(el).marginInlineEnd))};
  });
  for (const dark of [false,true]) {
    await page.emulateMedia({forcedColors:"none",colorScheme:dark?"dark":"light"});
    await render(ausSein,dark,1720);
    assert.deepEqual(await page.locator("#meaning .blurred-rest").allTextContents(),["u","s","e","i","n"]);
    assert.deepEqual(await page.locator("#contextShuffled .blurred-rest").allTextContents(),["u","s"]);
    assert.equal(await page.locator("#meaning").textContent(),ausSein[2].meaning);
    assert.ok(await page.locator("#meaning, #meaning .exp-word, #contextShuffled, #contextShuffled .exp-word").evaluateAll(naturalWordSpacing));
    const before=await visibleEnglishGeometry();
    assert.deepEqual(before.text,["to","be","turned","off"]);
    assert.ok(before.line);
    assert.ok(before.margin.every(v=>v===0));
    const gapWord=page.locator('#meaning [data-text="aus"]'+gapAttrs);
    assert.ok(await gapWord.evaluate(el=>parseFloat(getComputedStyle(el).marginInlineEnd)>0));
    // Click every dot of the first word only; its own gap disappears without
    // resetting the second word or altering a visible English word.
    await gapWord.locator(".blurred-rest").first().click();
    assert.ok(await gapWord.evaluate(el=>parseFloat(getComputedStyle(el).marginInlineEnd)>0));
    await gapWord.locator(".blurred-rest").first().click();
    assert.equal(await gapWord.evaluate(el=>parseFloat(getComputedStyle(el).marginInlineEnd)),0);
    assert.equal(await page.locator('#meaning [data-text="sein"] .blurred-rest').count(),3);
    for(let n=0;n<10 && await concealed().count();n++) await page.locator(ausSein[3]).click();
    assert.equal(await concealed().count(),0);
    const after=await visibleEnglishGeometry();
    assert.ok(after.line);
    before.gaps.forEach((value,i)=>assert.ok(Math.abs(value-after.gaps[i])<.2,`visible English gap ${i}: ${value} vs ${after.gaps[i]}`));
  }
  console.log("Reported 'aus sein' note: exact definition and example; normal visible word spacing during masks and after reveal");
  // Whitespace around block breaks and BR is not an inline separator.
  const blockFixture=["block/line breaks",fixtures[0][1],{...vocab,word_variants:"iiiiiii; WWWWWWW",
    de_1:"<div id='breaks'><p>iiiiiii </p><p> WWWWWWW</p><p>iiiiiii<br>WWWWWWW</p></div>"},"#hintButton"];
  await render(blockFixture,false,1720);
  assert.ok(await page.locator("#breaks .blurred-rest").count()>0);
  assert.equal(await page.locator("#breaks "+gapAttrs).count(),0,"block and line-break whitespace never widens");
  // The actual WORD forward template calls show-all with no hide target:
  // whole-context concealment is intentionally distinct from letter masking.
  // Exercise that actual renderer contract on a noun context, and its
  // explicit-target path on the same DOM.
  html=`<!doctype html><link rel="stylesheet" href="_gv_card-base.css"><link rel="stylesheet" href="_gv_card-components.css">
    <body class="card"><span id="context" class="noun hide_context" data-gv-pronunciation-conceal>iiiiiii WWWWWWW</span>
    <script type="module">import {initHintReveal} from './_gv_hintReveal.js';
    await initHintReveal({content:"#context",mode:"show-all",keyboardKey:"8"});
    document.body.dataset.ready="1";</script>`;
  await page.emulateMedia({forcedColors:"none",colorScheme:"light"});
  await page.goto(base);
  await page.locator("body[data-ready]").waitFor();
  assert.equal(await concealed().count(),0);
  assert.equal(await page.locator("#context").evaluate(el=>getComputedStyle(el).filter),"blur(10px)");
  await page.keyboard.press("8");
  await page.waitForFunction(()=>getComputedStyle(document.querySelector("#context")).filter==="none");
  html=html.replace('class="noun hide_context"','class="hide_context"')
    .replace('mode:"show-all"','hideTargetValues:["iiiiiii","WWWWWWW"],mode:"show-all"');
  await page.goto(base);
  await page.locator("body[data-ready]").waitFor();
  assert.equal(await concealed().count(),14);
  await dots("rgb(115, 119, 129)");
  let showAllGap=await maskedWordGap();
  assert.ok(showAllGap.distance>showAllGap.pitch*2,"separate explicit targets retain distinct dot groups");
  await page.keyboard.press("8");
  await concealed().first().waitFor({state:"detached"});
  assert.equal(await concealed().count(),0);
  html=html.replace('hideTargetValues:["iiiiiii","WWWWWWW"]','hideTargetValues:["iiiiiii WWWWWWW"]');
  await page.goto(base);
  await page.locator("body[data-ready]").waitFor();
  assert.equal(await concealed().count(),14);
  showAllGap=await maskedWordGap();
  assert.ok(showAllGap.distance>showAllGap.pitch*2,"one multi-word explicit target retains distinct dot groups");
  await page.keyboard.press("8");
  await concealed().first().waitFor({state:"detached"});
  assert.equal(await concealed().count(),0);
  assert.ok(await page.locator(gapAttrs).evaluateAll(nodes=>nodes.every(el=>parseFloat(getComputedStyle(el).marginInlineEnd)===0)));
  // Old shared CSS (or a media sync in progress) keeps the original letter blur.
  await page.emulateMedia({forcedColors:"none",colorScheme:"dark"});
  missingShared=true;
  await render(fixtures[0],true,1720);
  assert.ok(await concealed().evaluateAll(nodes=>nodes.every(el=>getComputedStyle(el).filter==="blur(8px)")));
  missingShared=false;
  if(previousDir){
    // Actual old JS + new CSS and old CSS + new JS, loaded from a pinned
    // snapshot rather than relying on historical Git objects in CI.
    previousAssets=new Set(["/_gv_hintReveal.js","/_blurReveal.js","/_cloze_anything_blur_0.1.js"]);
    for (const fixture of fixtures) {
      await render(fixture,true,1720);
      await dots("rgb(169, 173, 181)");
      assert.equal(await page.locator(gapAttrs).count(),0);
      assert.ok(await page.locator("#gap, .exp-word, .sa2-expression-text, .cloze-blur-item").evaluateAll(naturalWordSpacing));
      for(let n=0;n<20 && await concealed().count();n++) await page.locator(fixture[3]).click();
      assert.equal(await concealed().count(),0);
    }
    previousAssets=new Set(["/_card-base-shared.css"]);
    for (const fixture of fixtures) {
      await render(fixture,true,1720);
      await dots("rgb(169, 173, 181)");
      assert.ok(await page.locator(gapAttrs).count()>0);
      assert.ok(await page.locator(gapAttrs).evaluateAll(nodes=>nodes.every(el=>parseFloat(getComputedStyle(el).marginInlineEnd)===0)),"old stylesheet ignores new gap markers (no double spacing)");
      for(let n=0;n<20 && await concealed().count();n++) await page.locator(fixture[3]).click();
      assert.equal(await concealed().count(),0);
    }
    previousAssets=new Set();
    console.log("Exact previous media, both sync orders: masks and hints still work; no duplicate gaps");
  }
  // The Langcloze guard must still see the fallback blur until its own renderer
  // opts in. Shared CSS should never style its answer spans.
  html="<!doctype html><link rel='stylesheet' href='_card-base-shared.css'><link rel='stylesheet' href='_langcloze.css'><div data-langcloze-front><span data-dot-gap-after><span class='blurred-rest' data-dot-gap-after>a</span></span></div>";
  await page.goto(base);
  assert.equal(await concealed().first().evaluate(el=>getComputedStyle(el).filter),"blur(8px)");
  assert.ok(await page.locator(gapAttrs).evaluateAll(nodes=>nodes.every(el=>parseFloat(getComputedStyle(el).marginInlineEnd)===0)),"Langcloze is excluded from new spacing even if markers appear");
} finally { await browser.close(); }
