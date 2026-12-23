import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { chromium, devices } from "playwright";
import { limitedWords, rotationKey } from "../src/langclozeRotation.js";
import { rankedWords } from "../src/langclozeFrequencyDe.js";

assert.equal(rankedWords.length, 20000);
assert.equal(new Set(rankedWords).size, rankedWords.length);
const ranks = new Map(rankedWords.map((word, i) => [word, i + 1]));
assert.ok(ranks.get("ich") < ranks.get("digital"));
const ordered = ["digitale", "Unterrichtsmaterialien", "nutzen", "Schüler", "lernen"];
const words = ordered.map(text => ({text, total:[...text].length}));
const expected = round => [...limitedWords(words, round, ranks)].map(w=>w.text);
for(let n=1;n<=16;n++) {
  const list=Array.from({length:n},(_,i)=>({text:"Wort"+i,total:5}));
  const coverage=new Map(list.map(w=>[w,0]));
  let previous;
  for(let round=0;round<n;round++) {
    const selected=limitedWords(list,round,ranks);
    assert.equal(selected.size,n>3?2:1);
    if(previous&&n>1) assert.ok([...selected].every(w=>!previous.has(w)),`no consecutive repetition for ${n}`);
    for(const word of selected) coverage.set(word,coverage.get(word)+1);
    previous=selected;
  }
  assert.ok([...coverage.values()].every(count=>count===(n>3?2:1)));
}
assert.notEqual(rotationKey("Card1",["a","bc"]),rotationKey("Card1",["ab","c"]));
assert.notEqual(rotationKey("Card1",["abc"]),rotationKey("Card2",["abc"]));

const read = file=>fs.readFile(new URL("../"+file,import.meta.url),"utf8");
const deploy=JSON.parse(await read("tools/deploy-config.json"));
const assets=new Map(Object.entries({...deploy.sharedScripts,...deploy.sharedStyles,...deploy.sharedData,
  ...Object.assign({},...Object.values(deploy.packages).map(p=>({...p.scripts,...p.styles}))) }).map(([s,d])=>["/"+d,s]));
const front=execFileSync(process.env.PYTHON||"python",["tools/setup_note_types.py","langcloze","--print-front","langcloze_reversed_clozeanything1"],{encoding:"utf8"});
const {note_types}=JSON.parse(await read("tools/note-type-config.json"));
const css=await read("note_types/TF/"+note_types.tf_obsidian_v2.styling_file);
function substitute(source,fields){
  const conditional=/{{([#^])(\w+)}}((?:(?!{{[#^]|{{\/)[\s\S])*){{\/\2}}/g;
  while(source.includes("{{/")){
    const next=source.replace(conditional,(_,mode,k,body)=>((mode==="#")===Boolean(fields[k]))?body:"");
    assert.notEqual(next,source);source=next;
  }
  return source.replace(/{{(?:edit:|text:)?(\w+)}}/g,(_,k)=>fields[k]??"");
}
function prompt(text){return substitute(front,{Card:"langcloze_reversed_clozeanything1",reversed:"1",Q:"Übung",A:`((c1::${text})) ((c2::nicht verdecken))`});}
const text="Ich <b>digitale</b> Unterrichtsmaterialien und nutzen <i>Schüler</i> lernen";
const base="https://rotation.test";
const browser=await chromium.launch();
const root="[data-langcloze-front]";
try {
  // The actual mobile API provides the review count, so disabled localStorage
  // does not prevent rotation, even when each question recreates the document.
  const mobile=await browser.newContext(devices["Pixel 7"]);
  await mobile.addInitScript(()=>{
    window.storageReads=0;
    Object.defineProperty(window,"localStorage",{get(){window.storageReads++;throw new Error("disabled in AnkiDroid");}});
  });
  let html="", omitRanks=false;
  async function routePage(route){
    const pathname=new URL(route.request().url()).pathname;
    if(pathname==="/")return route.fulfill({contentType:"text/html; charset=utf-8",body:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><main id="host">${html}</main>`});
    if(omitRanks&&pathname==="/_langclozeFrequencyDe.js")return route.fulfill({status:404});
    if(!assets.has(pathname))return route.fulfill({status:404});
    return route.fulfill({contentType:pathname.endsWith(".js")?"text/javascript":pathname.endsWith(".css")?"text/css":"text/plain",body:await read(assets.get(pathname))});
  }
  await mobile.route(base+"/**",routePage);
  const page=await mobile.newPage();
  async function show(reps,days=2,question=prompt(text)){
    html=`<script>globalThis.AnkiDroidJS=class{async ankiGetCardId(){return {success:true,value:"123"}} async ankiGetCardType(){return {success:true,value:2}} async ankiGetCardInterval(){return {success:true,value:${days}}} async ankiGetCardReps(){return {success:true,value:${reps}}}};</script>`+question;
    await page.goto(base);
    await page.locator(root+"[data-langcloze-ready]").waitFor({state:"visible"});
  }
  const selected=async page=>page.locator("#cloze .langcloze-word-part:has(.blurred-rest)").evaluateAll(nodes=>nodes.map(node=>node.textContent));
  for(const round of [0,1,2,3,4,0]){
    await show(round);
    assert.equal(await page.locator(root).getAttribute("data-langcloze-rotation"),"reviews");
    assert.equal(await page.locator(root).getAttribute("data-langcloze-round"),String(round));
    assert.deepEqual((await selected(page)).sort(),expected(round).sort());
    assert.equal(await page.evaluate(()=>storageReads),0);
    assert.equal(await page.locator("#cloze b").count(),1);
    assert.equal(await page.locator("#cloze i").count(),1);
    assert.equal(await page.locator("#cloze .cloze-anything-other .blurred-rest").count(),0);
  }
  for(const days of [14,32]){
    await show(3,days);
    assert.equal(await page.locator(root).getAttribute("data-langcloze-stage"),days===14?"initial":"full");
    assert.equal((await selected(page)).length,5);
    assert.equal(await page.locator(root).getAttribute("data-langcloze-round"),null);
  }
  // A native first-question API can appear after the prompt is mounted. No
  // storage or wrong-stage choice should be made before the bounded retry.
  html='<script>globalThis.installLateApi=()=>{let calls=0;globalThis.AnkiDroidJS=class{async ankiGetCardId(){return ++calls===1?{success:false}:{success:true,value:"123"}} async ankiGetCardType(){return {success:true,value:2}} async ankiGetCardInterval(){return {success:true,value:2}} async ankiGetCardReps(){return {success:true,value:3}}}};</script>'+prompt(text);
  await page.goto(base);
  await page.locator(root+"[data-langcloze-visible]").waitFor();
  assert.equal(await page.locator(root+"[data-langcloze-ready]").count(),0);
  assert.equal((await selected(page)).length,5);
  assert.ok(await page.locator("[data-langcloze-hint]").isDisabled());
  // Cold native startup may exceed the old 850 ms desktop deadline.
  await page.waitForTimeout(1000);
  assert.equal(await page.locator(root+"[data-langcloze-ready]").count(),0);
  await page.evaluate(()=>installLateApi());
  await page.locator(root+"[data-langcloze-ready]").waitFor();
  assert.equal(await page.locator(root).getAttribute("data-langcloze-round"),"3");
  assert.deepEqual((await selected(page)).sort(),expected(3).sort());
  assert.equal(await page.evaluate(()=>storageReads),0);
  // Actual Mermaid labels use the same per-review rank order and rotation.
  const diagram=prompt("unused").replace("((c1::unused))",'<pre><code class="language-mermaid">flowchart TD\n A["((c1::Ich digitale Unterrichtsmaterialien und nutzen Schüler lernen))"]</code></pre>');
  for(const round of [0,1]){
    await show(round,2,diagram);
    await page.locator("#cloze .mermaid svg").waitFor();
    assert.deepEqual((await selected(page)).sort(),expected(round).sort());
  }
  // Missing corpus still rotates. It is not a critical media dependency.
  omitRanks=true;
  await show(1);
  assert.deepEqual((await selected(page)).sort(),[...limitedWords(words,1)].map(w=>w.text).sort());
  omitRanks=false;
  // If even the repetition API is unavailable, the in-session fallback is
  // safe when localStorage throws, and committing twice does not skip a round.
  const fallback=await page.evaluate(async()=>{
    const {createRotation}=await import("/_langclozeRotation.js");
    const first=createRotation("aa00000000000001",null);first.commit();first.commit();
    const second=createRotation("aa00000000000001",null);
    return {source:second.source,delta:second.round-first.round};
  });
  assert.deepEqual(fallback,{source:"session",delta:1});
  await mobile.close();

  // Desktop lacks a native repetition count: use the bounded per-device counter.
  const desktop=await browser.newContext();
  await desktop.route(base+"/**",routePage);
  const desk=await desktop.newPage();
  html='<script>globalThis.anki={mutateNextCardStates(){}};globalThis.gvAdaptiveWordDesktop={read:()=>2};</script>'+prompt(text);
  for(const round of [0,1,2]){
    await desk.goto(base);
    await desk.locator(root+"[data-langcloze-ready]").waitFor();
    assert.equal(await desk.locator(root).getAttribute("data-langcloze-round"),String(round));
    assert.equal(await desk.locator(root).getAttribute("data-langcloze-rotation"),"device-storage");
    assert.deepEqual((await selected(desk)).sort(),expected(round).sort());
  }
  // A settled initial/full prompt never advances the limited-stage counter.
  html=html.replace("read:()=>2","read:()=>32");await desk.goto(base);
  await desk.locator(root+"[data-langcloze-ready]").waitFor();
  html=html.replace("read:()=>32","read:()=>2");await desk.goto(base);
  await desk.locator(root+"[data-langcloze-ready]").waitFor();
  assert.equal(await desk.locator(root).getAttribute("data-langcloze-round"),"3");
  assert.equal(await desk.evaluate(()=>Object.keys(localStorage).filter(key=>key.startsWith("langcloze-rotation-v1:")).length),1);
  assert.ok(await desk.evaluate(()=>!Object.values(localStorage).join(" ").includes("Unterrichtsmaterialien")));
  await desktop.close();
} finally { await browser.close(); }
console.log("Balanced Langcloze rotation: frequency priority, coverage, mobile native review count without storage, desktop persistence, stages and Mermaid passed.");
