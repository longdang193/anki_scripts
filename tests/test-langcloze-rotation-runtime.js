import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { chromium, devices } from "playwright";
import { limitedWords, limitedWordCount, rotationKey } from "../src/langclozeRotation.js";
import { rankedWords } from "../src/langclozeFrequencyDe.js";

assert.equal(rankedWords.length,20000);
const ranks = new Map(rankedWords.map((word,index)=>[word,index+1]));
assert.equal(ranks.size,20000);
assert.ok(ranks.get("ich") < ranks.get("digital"));
const ordered = ["digitale", "Unterrichtsmaterialien", "nutzen", "Schüler", "lernen"];
const words = ordered.map(text => ({text, total:[...text].length}));
const expected = round => [...limitedWords(words, round, ranks)].map(w=>w.text);
assert.deepEqual([0,1,2,3,4,5,6,7,30].map(limitedWordCount),[0,1,1,2,2,2,3,3,3]);
assert.equal(limitedWords([],0,ranks).size,0);
for(let n=1;n<=16;n++) {
  const list=Array.from({length:n},(_,i)=>({text:"Wort"+i,total:5}));
  const coverage=new Map(list.map(w=>[w,0]));
  let previous;
  for(let round=0;round<n;round++) {
    const selected=limitedWords(list,round,ranks);
    assert.equal(selected.size,n>=6?3:n>=3?2:1);
    if(previous&&n>1) assert.equal([...selected].filter(w=>previous.has(w)).length,n===3?1:0,`minimum unavoidable overlap for ${n}`);
    for(const word of selected) coverage.set(word,coverage.get(word)+1);
    previous=selected;
  }
  assert.ok([...coverage.values()].every(count=>count===(n>=6?3:n>=3?2:1)));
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
  let html="", omitRanks=false, rankRequests=0, slowRanks=0, rotationBytes=0;
  async function routePage(route){
    const pathname=new URL(route.request().url()).pathname;
    if(pathname==="/")return route.fulfill({contentType:"text/html; charset=utf-8",body:`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><main id="host">${html}</main>`});
    if(pathname==="/_langclozeFrequencyDe.js") {
      rankRequests++;
      if (omitRanks) return route.fulfill({status:404});
      if (slowRanks) await new Promise(resolve=>setTimeout(resolve,slowRanks));
    }
    if(!assets.has(pathname))return route.fulfill({status:404});
    const body=await read(assets.get(pathname));
    if(pathname==="/_langclozeRotation.js")rotationBytes+=Buffer.byteLength(body);
    return route.fulfill({contentType:pathname.endsWith(".js")?"text/javascript":pathname.endsWith(".css")?"text/css":"text/plain",body});
  }
  await mobile.route(base+"/**",routePage);
  const page=await mobile.newPage();
  async function show(reps,days=2,question=prompt(text),slowReps=false){
    html=`<script>globalThis.AnkiDroidJS=class{async ankiGetCardId(){return {success:true,value:"123"}} async ankiGetCardType(){return {success:true,value:2}} async ankiGetCardInterval(){return {success:true,value:${days}}} async ankiGetCardReps(){window.repsRequests=(window.repsRequests||0)+1;${slowReps?"await new Promise(r=>setTimeout(r,2000));":""}return {success:true,value:${reps}}}};</script>`+question;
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
  const advanced = [];
  for(const days of [14,32]){
    rankRequests=0;rotationBytes=0;
    const start=performance.now();
    await show(3,days,prompt(text),true);
    const elapsedMs=Math.round(performance.now()-start);
    const measurement = await page.evaluate(() => ({ reps:window.repsRequests||0 }));
    advanced.push({ days, ...measurement, rankRequests, rotationBytes, elapsedMs });
    assert.equal(await page.locator(root).getAttribute("data-langcloze-stage"),days===14?"initial":"full");
    assert.equal((await selected(page)).length,5);
    assert.equal(await page.locator(root).getAttribute("data-langcloze-round"),null);
  }
  console.log("Advanced-stage unnecessary requests:", JSON.stringify(advanced));
  // Stage gating respects the card's configurable cutoff, not a hardcoded day.
  rankRequests=0;
  await show(2,14,prompt(text).replace('data-langcloze-first-character-from-days="14"','data-langcloze-first-character-from-days="20"'));
  assert.equal(await page.locator(root).getAttribute("data-langcloze-stage"),"limited");
  assert.deepEqual((await selected(page)).sort(),expected(2).sort());
  assert.equal(await page.evaluate(()=>window.repsRequests),1);
  assert.equal(rankRequests,1);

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
    await page.locator(".anki-mermaid-viewer > button").click();
    await page.locator("#cloze .mermaid svg").waitFor();
    assert.deepEqual((await selected(page)).sort(),expected(round).sort());
  }
  // The initial ranking decision is stable throughout a reviewer lifetime.
  // Mount a second question without recreating the document (real reviewer).
  const nextInRealm=async (question,round)=>{
    await page.evaluate(async ({question,round})=>{
      document.getElementById("host").innerHTML=question;
      AnkiDroidJS.prototype.ankiGetCardReps=async()=>({success:true,value:round});
      const {initLangcloze}=await import("/_langcloze.js");
      await initLangcloze(document.querySelector("[data-langcloze-front]"));
    },{question,round});
    assert.equal(await page.locator(root).getAttribute("data-langcloze-round"),String(round));
  };
  const lateFixture=prompt("funktioniert Unternehmen sinnvoll digitale");
  const pairWords=["funktioniert","Unternehmen","sinnvoll","digitale"].map(text=>({text,total:[...text].length}));
  const pair=(round,ranking)=>[...limitedWords(pairWords,round,ranking)].map(w=>w.text).sort();
  // Truly missing media remains a useful length-based fallback. No late
  // switch or repeated request in the same reviewer.
  omitRanks=true;
  await show(0,2,lateFixture);
  assert.deepEqual((await selected(page)).sort(),pair(0));
  omitRanks=false;
  let requestsBefore=rankRequests;
  await nextInRealm(lateFixture,1);
  assert.deepEqual((await selected(page)).sort(),pair(1));
  assert.equal(rankRequests,requestsBefore);
  // A 350ms delayed local asset used to publish the length fallback and then
  // switch ranking. Now the valid rank is used on the first and later cards.
  slowRanks=350;
  await show(0,2,lateFixture);
  const first=(await selected(page)).sort();
  assert.deepEqual(first,pair(0,ranks));
  requestsBefore=rankRequests;
  await nextInRealm(lateFixture,1);
  const second=(await selected(page)).sort();
  assert.deepEqual(second,pair(1,ranks));
  assert.equal(second.filter(word=>first.includes(word)).length,0);
  assert.equal(rankRequests,requestsBefore);
  // A fresh healthy reviewer uses the same rank order, too.
  slowRanks=0;
  await show(1,2,lateFixture);
  assert.deepEqual((await selected(page)).sort(),second);
  // Bound a genuinely stalled request. Even if it succeeds after the
  // deadline, the cached fallback cannot switch subsequent questions.
  slowRanks=1300;
  await show(0,2,lateFixture);
  assert.deepEqual((await selected(page)).sort(),pair(0));
  await page.waitForTimeout(650);
  assert.equal(await page.evaluate(async()=> {
    const {loadFrequencyRanks}=await import("/_langclozeRotation.js");
    return (await loadFrequencyRanks()).size;
  }),0);
  requestsBefore=rankRequests;
  await nextInRealm(lateFixture,1);
  assert.deepEqual((await selected(page)).sort(),pair(1));
  assert.equal(rankRequests,requestsBefore);
  for(const result of advanced){
    assert.equal(result.reps,0);
    assert.equal(result.rankRequests,0);
    assert.ok(result.rotationBytes>0 && result.rotationBytes<16000,"mature stage must not receive the corpus in its static rotation code");
  }
  slowRanks=0;
  // If even the repetition API is unavailable, the in-session fallback is
  // safe when localStorage throws, and committing twice does not skip a round.
  const fallback=await page.evaluate(async()=>{
    const {createRotation}=await import("/_langclozeRotation.js");
    const first=createRotation("aa00000000000001",null);first.commit();first.commit();
    const second=createRotation("aa00000000000001",null);
    return {source:second.source,delta:second.round-first.round};
  });
  assert.deepEqual(fallback,{source:"session",delta:1});
  // Execute the actual Android Custom Scheduling snippet against the real
  // assembled template. It must leave interval states and unrelated data alone.
  const scheduler = await read("packages/adaptive_review/langcloze-rating-scheduling.js");
  function weightedQuestion(days, prior=null, other=9, question=prompt(text)) {
    const state=JSON.stringify({current:{normal:{review:{scheduledDays:days}}}});
    const data=JSON.stringify(Object.fromEntries(["again","hard","good","easy"].map(r=>[r,{other,...(prior==null?{}:{lcw:prior})}])));
    return question+`<script>window.ratingStates=${state};window.ratingData=${data};window.ratingJob=(async(states,customData,ctx)=>{${scheduler}})(ratingStates,ratingData,{});</script>`;
  }
  await show(0,2,weightedQuestion(2));
  await page.evaluate(()=>ratingJob);
  assert.equal(await page.locator(root).getAttribute("data-langcloze-rotation"),"weighted");
  const firstRated=await page.evaluate(()=>ratingData);
  assert.ok(firstRated.hard.lcw && firstRated.again.lcw && firstRated.hard.lcw!==firstRated.again.lcw);
  assert.equal(firstRated.good.other,9);
  assert.deepEqual(await page.evaluate(()=>ratingStates),{current:{normal:{review:{scheduledDays:2}}}});
  await show(1,2,weightedQuestion(2,firstRated.hard.lcw));
  await page.evaluate(()=>ratingJob);
  assert.equal(await page.locator(root).getAttribute("data-langcloze-rotation"),"weighted");
  assert.equal(await page.locator(root).getAttribute("data-langcloze-round"),"1");
  assert.ok(firstRated.hard.lcw.includes("00:2"),"native v1 payload records preceding grade");
  await show(2,14,weightedQuestion(14,firstRated.hard.lcw));
  await page.evaluate(()=>ratingJob);
  assert.equal(await page.locator(root).getAttribute("data-langcloze-stage"),"initial");
  assert.equal(await page.evaluate(()=>ratingData.hard.lcw),firstRated.hard.lcw);
  // Exactly three eligible words remain after exclusions in this actual
  // sentence pattern. Ordinary and rating-weighted modes hide two; the
  // native payload must record both selected word IDs.
  const threeEligible=prompt("Teilzeitarbeit auch für <i>Männer</i> sinnvoll ist");
  const threeWords=["Teilzeitarbeit","Männer","sinnvoll"];
  const ordinaryPairs=[];
  for(const round of [0,1,2]) {
    await show(round,2,threeEligible);
    const pair=await selected(page);
    assert.equal(pair.length,2);
    assert.ok(pair.every(word=>threeWords.includes(word)));
    ordinaryPairs.push(pair.sort().join("/"));
  }
  assert.equal(new Set(ordinaryPairs).size,3);
  await show(0,2,weightedQuestion(2,null,9,threeEligible));
  await page.evaluate(()=>ratingJob);
  assert.equal(await page.locator(root).getAttribute("data-langcloze-rotation"),"weighted");
  const weightedPair=await selected(page);
  assert.equal(weightedPair.length,2);
  assert.ok(weightedPair.every(word=>threeWords.includes(word)));
  const weightedData=await page.evaluate(()=>ratingData);
  assert.equal(weightedData.hard.lcw.split(".").at(-1).split(",").filter(pair=>!pair.startsWith("00:")).length,2);
  assert.equal(weightedData.good.other,9);
  const sixEligible=prompt("Ich digitale Unterrichtsmaterialien und nutzen Schüler lernen sprechen");
  const sixWords=["digitale","Unterrichtsmaterialien","nutzen","Schüler","lernen","sprechen"];
  const sixSelections=[];
  for(const round of [0,1]) {
    await show(round,2,sixEligible);
    const group=await selected(page);
    assert.equal(group.length,3);
    assert.ok(group.every(word=>sixWords.includes(word)));
    sixSelections.push(group);
  }
  assert.equal(new Set(sixSelections.flat()).size,6);
  await show(0,2,weightedQuestion(2,null,9,sixEligible));
  await page.evaluate(()=>ratingJob);
  assert.equal(await page.locator(root).getAttribute("data-langcloze-rotation"),"weighted");
  const weightedSix=await selected(page);
  assert.equal(weightedSix.length,3);
  assert.ok(weightedSix.every(word=>sixWords.includes(word)));
  const sixData=await page.evaluate(()=>ratingData);
  assert.equal(sixData.hard.lcw.split(".").at(-1).split(",").filter(pair=>!pair.startsWith("00:")).length,3);
  assert.equal(sixData.good.other,9);
  await show(1,14,weightedQuestion(14,sixData.hard.lcw,9,sixEligible));
  await page.evaluate(()=>ratingJob);
  assert.equal(await page.locator(root).getAttribute("data-langcloze-stage"),"initial");
  assert.equal((await selected(page)).length,6);
  assert.equal(await page.evaluate(()=>ratingData.hard.lcw),sixData.hard.lcw);
  // One unavoidable gap must not consume feedback storage or block weighting
  // another multi-word occurrence on the same card.
  await show(2,2,weightedQuestion(2,null,9,prompt("Deutsch")));
  await page.evaluate(()=>ratingJob);
  assert.ok(!(await page.evaluate(()=>Object.hasOwn(ratingData.hard,"lcw"))));
  await show(2,2,weightedQuestion(2,null,9,prompt(text).replace("((c2::nicht verdecken))","((c1::Deutsch))")));
  await page.evaluate(()=>ratingJob);
  assert.equal((await selected(page)).length,3);
  assert.equal((await page.evaluate(()=>ratingData.hard.lcw)).split(".").at(-1).split(",").filter(pair=>!pair.startsWith("00:")).length,2);
  await show(2,2,weightedQuestion(2,null,"x".repeat(80)));
  await page.evaluate(()=>ratingJob);
  assert.equal(await page.locator(root).getAttribute("data-langcloze-rotation"),"reviews");
  assert.equal(await page.evaluate(()=>Object.hasOwn(ratingData.hard,"lcw")),false);
  await show(2,2,weightedQuestion(2,null,9,prompt(text).replace('data-langcloze-rating-weighted="true"','data-langcloze-rating-weighted="false"')));
  await page.evaluate(()=>ratingJob);
  assert.equal(await page.locator(root).getAttribute("data-langcloze-rotation"),"reviews");
  assert.equal(await page.evaluate(()=>Object.hasOwn(ratingData.hard,"lcw")),false);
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
  html=html.replace("read:()=>2","read:()=>32");rankRequests=0;await desk.goto(base);
  await desk.locator(root+"[data-langcloze-ready]").waitFor();
  assert.equal(rankRequests,0,"desktop advanced questions also skip the corpus");
  html=html.replace("read:()=>32","read:()=>2");await desk.goto(base);
  await desk.locator(root+"[data-langcloze-ready]").waitFor();
  assert.equal(await desk.locator(root).getAttribute("data-langcloze-round"),"3");
  assert.equal(await desk.evaluate(()=>Object.keys(localStorage).filter(key=>key.startsWith("langcloze-rotation-v1:")).length),1);
  assert.ok(await desk.evaluate(()=>!Object.values(localStorage).join(" ").includes("Unterrichtsmaterialien")));
  // Desktop add-on injects a question-scoped token and captured candidates.
  const token="0123456789abcdef";
  html='<script>globalThis.anki={mutateNextCardStates(){}};globalThis.gvAdaptiveWordDesktop={read:()=>2};globalThis.captured=[];globalThis.pycmd=msg=>captured.push(msg);</script>'+prompt(text).replace('data-langcloze-rating-weighted="true"',`data-langcloze-rating-weighted="true" data-langcloze-rating-token="${token}" data-langcloze-rating-prior="null" data-langcloze-rating-budget="80"`);
  await desk.goto(base);await desk.locator(root+"[data-langcloze-ready]").waitFor();
  assert.equal(await desk.locator(root).getAttribute("data-langcloze-rotation"),"weighted");
  const sent=await desk.evaluate(()=>captured);
  assert.equal(sent.length,1);
  const capture=JSON.parse(sent[0].slice("langcloze-rating:".length));
  assert.equal(capture.token,token);
  assert.notEqual(capture.candidates.hard,capture.candidates.good);
  // The actual Mermaid renderer owns label identity. A weighted diagram must
  // not publish a partial snapshot before its concealed labels are visible.
  html='<script>globalThis.anki={mutateNextCardStates(){}};globalThis.gvAdaptiveWordDesktop={read:()=>2};globalThis.captured=[];globalThis.pycmd=msg=>captured.push(msg);</script>'+diagram.replace('data-langcloze-rating-weighted="true"',`data-langcloze-rating-weighted="true" data-langcloze-rating-token="${token}" data-langcloze-rating-prior="null" data-langcloze-rating-budget="80"`);
  await desk.goto(base);await desk.locator("#cloze .mermaid svg").waitFor();
  await desk.waitForFunction(()=>captured.length===1);
  assert.equal((await selected(desk)).length,2);
  assert.equal(await desk.locator(root).getAttribute("data-langcloze-rotation"),"weighted");
  assert.equal(await desk.evaluate(()=>captured.length),1);
  // A batched diagram must preserve occurrence IDs, selection and native
  // rating candidates exactly, including two clozes in one label.
  const multiDiagram=html.replace('Schüler lernen))"]','Schüler lernen)) ((c1::schnell sprechen deutlich verstehen))"]');
  assert.notEqual(multiDiagram,html);
  html=multiDiagram;
  await desk.goto(base);await desk.locator("#cloze .mermaid svg").waitFor();
  await desk.waitForFunction(()=>captured.length===1);
  const batchedWords=await selected(desk);
  assert.equal(batchedWords.length,4);
  const batchedCapture=await desk.evaluate(()=>captured[0]);
  html='<script>Object.defineProperty(Element.prototype,"__langclozeDiagram",{configurable:true,set(value){delete value.applyAll;Object.defineProperty(this,"__langclozeDiagram",{value,configurable:true,writable:true});}});</script>'+multiDiagram;
  await desk.goto(base);await desk.locator("#cloze .mermaid svg").waitFor();
  await desk.waitForFunction(()=>captured.length===1);
  assert.deepEqual(await selected(desk),batchedWords);
  assert.equal(await desk.evaluate(()=>captured[0]),batchedCapture);
  await desktop.close();
} finally { await browser.close(); }
console.log("Balanced Langcloze rotation: frequency priority, coverage, mobile native review count without storage, desktop persistence, stages and Mermaid passed.");
