import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { gzipSync } from "node:zlib";
import { chromium, devices } from "playwright";

const read = file=>fs.readFile(new URL("../"+file,import.meta.url),"utf8");
const {note_types:models}=JSON.parse(await read("tools/note-type-config.json"));
const model=models.langcloze;
const deploy=JSON.parse(await read("tools/deploy-config.json"));
const assets=new Map(Object.entries({
  ...deploy.sharedScripts,...deploy.sharedStyles,...deploy.sharedData,
  ...Object.assign({},...Object.values(deploy.packages).map(p=>({...p.scripts,...p.styles})))
}).map(([source,destination])=>["/"+destination,source]));
const css=await read("note_types/TF/"+models.tf_obsidian_v2.styling_file);
const front=execFileSync(process.env.PYTHON||"python",["tools/setup_note_types.py","langcloze","--print-front","langcloze_reversed_clozeanything1"],{encoding:"utf8"});
for (const n of [1,2,3,4,5]) {
  const template=execFileSync(process.env.PYTHON||"python",["tools/setup_note_types.py","langcloze","--print-front","langcloze_reversed_clozeanything"+n],{encoding:"utf8"});
  assert.equal((template.match(/data-langcloze-answer/g)||[]).length,1);
  assert.equal((template.match(/data-langcloze-record/g)||[]).length,1);
}
assert.equal(model.fields.length,38);
function substitute(source,fields){
  const conditional=/{{([#^])(\w+)}}((?:(?!{{[#^]|{{\/)[\s\S])*){{\/\2}}/g;
  while(source.includes("{{/")){
    const next=source.replace(conditional,(_,mode,field,content)=>((mode==="#")===Boolean(fields[field]))?content:"");
    assert.notEqual(next,source);source=next;
  }
  return source.replace(/{{(?:(?:edit|text|type):)?(\w+)}}/g,(_,field)=>fields[field]??"");
}
function fixture(a,days=40,q="((c1::Frage bleibt))") {
  return '<script>globalThis.AnkiDroidJS=class{async ankiGetCardId(){return {success:true,value:"123"}} async ankiGetCardType(){return {success:true,value:2}} async ankiGetCardReps(){return {success:true,value:0}} async ankiGetCardInterval(){return {success:true,value:'+days+'}}};</script>'
    +substitute(front,{Card:"langcloze_reversed_clozeanything1",reversed:"1",Q:q,A:a});
}
const a="Wir könnten doch im ((c1::Gar<b>ten</b> gemein<i>sam</i> grillen::Tipp)). [(Lautschrift)]";
const base="https://langcloze-voice.test";
const fakeWorker=String.raw`
let attempt=0, chunks=0;
self.onmessage=({data:m})=>{
  if(m.type==="init")self.postMessage({id:m.id,type:"ready"});
  else if(m.type==="start"){attempt++;chunks=0;self.postMessage({id:m.id,type:"started"});}
  else if(m.type==="audio"){chunks++;self.postMessage({type:"partial", transcript:"Wir könnten doch im Garten gemeinsam grillen"});}
  else if(m.type==="stop"){
    if(!chunks){self.postMessage({type:"error",message:"No microphone samples"});return;}
    const transcripts=["Wir könnten doch im Garten alleine grillen","Wir könnten doch im Garten grillen","Wir könnten doch im Garten gemeinsam grillen"];
    self.postMessage({id:m.id,type:"final",transcript:transcripts[Math.min(attempt-1,2)]});
  }
};
`;
const browser=await chromium.launch({args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"]});
const context=await browser.newContext({...devices["Pixel 7"],permissions:["microphone"]});
const modelRequests=[];
let html=fixture(a), missing=false, omitModule=false, delayAssets=false;
await context.addInitScript(()=>{
  window.fakeMicStreams=[];
  window.permissionDelay=0;
  const request=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia=async (...args)=>{
    const delay=permissionDelay;
    const stream=await request(...args);fakeMicStreams.push(stream);
    if(delay) await new Promise(resolve=>setTimeout(resolve,delay));
    return stream;
  };
});
await context.route(base+"/**",async route=>{
  const p=new URL(route.request().url()).pathname;
  if(p==="/")return route.fulfill({contentType:"text/html; charset=utf-8",body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'</style><body class="card">'+html});
  if(p.startsWith("/_langcloze-tinyasr") || p==="/_langclozeVoiceWorker.js"){
    modelRequests.push(p);
    if(delayAssets) await new Promise(resolve=>setTimeout(resolve,1500));
    if(missing && p.endsWith(".gz"))return route.fulfill({status:404}).catch(()=>{});
    const body=p.endsWith("Worker.js")?fakeWorker:p.endsWith(".gz")?gzipSync(Buffer.from("fixture")):Buffer.from("wasm");
    return route.fulfill({contentType:p.endsWith(".js")?"text/javascript":"application/octet-stream",body}).catch(()=>{});
  }
  if(omitModule && p==="/_langclozeVoiceReveal.js")return route.fulfill({status:404});
  if(!assets.has(p))return route.fulfill({status:404});
  return route.fulfill({contentType:p.endsWith(".js")?"text/javascript":p.endsWith(".css")?"text/css":"text/plain",body:await read(assets.get(p))});
});

try {
  const page=await context.newPage();
  const record=()=>page.locator("[data-langcloze-record]");
  const status=()=>page.locator("[data-langcloze-voice-status]");
  const aHidden=async()=> (await page.locator("[data-langcloze-answer] .blurred-rest").allTextContents()).join("");
  const qHidden=async()=> (await page.locator("#cloze > section:not([data-langcloze-answer]) .blurred-rest").allTextContents()).join("");
  const setCard=async(markup)=>{html=markup;await page.goto(base);await page.locator("[data-langcloze-front][data-langcloze-ready]").waitFor({state:"visible"});};
  const trackStopped=()=>page.waitForFunction(()=>fakeMicStreams.every(s=>s.getTracks().every(t=>t.readyState==="ended")));
  const waitButton=label=>page.waitForFunction(value=>document.querySelector("[data-langcloze-record]")?.textContent===value,label);
  const attempt=async(expected,prior)=>{
    await record().click();
    await waitButton("Stop");
    assert.equal(await status().textContent(),"Read the entire answer phrase, including visible words.");
    await page.waitForTimeout(500);
    // Fake worker sends an accurate partial every chunk; nothing is revealed.
    assert.equal(await aHidden(),prior);
    await record().click();
    await waitButton("Record");
    await trackStopped();
    assert.equal(await aHidden(),expected);
  };

  await setCard(fixture(a));
  await record().waitFor({state:"visible"});
  assert.equal(await aHidden(),"Gartengemeinsamgrillen");
  const initialQ=await qHidden();
  assert(initialQ.length>0);
  assert.equal(modelRequests.length,0,"no local model/worker requests until Record");
  const rating=await page.locator("[data-langcloze-front]").getAttribute("data-langcloze-stage");
  await attempt("gemeinsam","Gartengemeinsamgrillen");
  assert.match(await status().textContent(),/2 word\(s\) revealed/);
  assert.equal(await qHidden(),initialQ);
  await attempt("gemeinsam","gemeinsam");
  assert.match(await status().textContent(),/No new words matched/);
  await attempt("","gemeinsam");
  assert.match(await status().textContent(),/All answer words visible/);
  assert.equal(await qHidden(),initialQ);
  assert.equal(await page.locator("[data-langcloze-front]").getAttribute("data-langcloze-stage"),rating);
  assert.equal(modelRequests.length,4,"resident model reused for retries");
  assert.equal(await record().isDisabled(),true);
  assert.equal(await page.locator("[data-langcloze-hint]").isDisabled(),false,"Q hints unchanged");
  await page.locator("[data-langcloze-hint]").click();
  assert((await qHidden()).length<initialQ.length);

  // Initial-letter stage and nested numbered cloze: visible prefix letters
  // are included in matching; voice reveals only the concealed suffix.
  const nested="Wir könnten doch im INSTART-c1::Gar<b>ten</b> INSTART-c2::gemein<i>sam</i>::c2-INEND grillen::c1-INEND.";
  await setCard(fixture(nested,14));
  await record().waitFor({state:"visible"});
  assert.equal(await aHidden(),"artenemeinsamrillen");
  await attempt("emeinsam","artenemeinsamrillen");

  // Partial media sync must not compromise existing hints.
  omitModule=true;
  await setCard(fixture(a));
  assert.equal(await page.locator("[data-langcloze-voice]").isVisible(),false);
  assert.equal(await aHidden(),"Gartengemeinsamgrillen");
  await page.locator("[data-langcloze-hint]").click();
  assert((await aHidden()).length<"Gartengemeinsamgrillen".length);
  omitModule=false;

  // If the optional model is missing the microphone is released and hints work.
  missing=true;
  await setCard(fixture(a));
  await record().waitFor({state:"visible"});
  await record().click();
  await page.waitForFunction(()=>document.querySelector("[data-langcloze-voice-status]")?.textContent.includes("Offline speech model missing"));
  await trackStopped();
  assert.equal(await aHidden(),"Gartengemeinsamgrillen");
  missing=false;

  // Cancel during loading; late permission or fetch completion cannot reveal.
  delayAssets=true;
  await setCard(fixture(a));
  await record().waitFor({state:"visible"});
  await record().click();
  await waitButton("Cancel");
  await record().click();
  await waitButton("Record");
  await trackStopped();
  await page.waitForTimeout(1700);
  assert.equal(await aHidden(),"Gartengemeinsamgrillen");
  delayAssets=false;

  // A late permission grant after cancellation must stop its newly granted
  // track; it must never leave the microphone active in the reviewer.
  await setCard(fixture(a));
  await record().waitFor({state:"visible"});
  await page.evaluate(()=>{window.permissionDelay=1800;});
  await record().click();
  await waitButton("Cancel");
  await record().click();
  await waitButton("Record");
  await page.waitForFunction(()=>fakeMicStreams.length>0&&fakeMicStreams.every(s=>s.getTracks().every(t=>t.readyState==="ended")));
  assert.equal(await aHidden(),"Gartengemeinsamgrillen");

  // A front hidden (but not yet detached) by the host also releases the mic.
  await setCard(fixture(a));
  await record().waitFor({state:"visible"});
  await record().click();
  await waitButton("Stop");
  await page.evaluate(()=>{document.querySelector("[data-langcloze-front]").hidden=true;});
  await trackStopped();

  // Card flip while microphone is open stops capture and rejects late work.
  await setCard(fixture(a));
  await record().waitFor({state:"visible"});
  await record().click();
  await waitButton("Stop");
  await page.evaluate(()=>document.querySelector("[data-langcloze-front]").remove());
  await trackStopped();
  assert.equal(await page.locator("[data-langcloze-front]").count(),0);

  // Unsupported diagram answer keeps the existing manual hint path.
  await setCard(fixture('((c1::Garten gemeinsam grillen))<pre><code class="mermaid">graph LR; A-->B</code></pre>'));
  await page.waitForTimeout(300);
  assert.equal(await page.locator("[data-langcloze-voice]").isVisible(),false);
  console.log("Langcloze voice browser integration: real synthetic microphone, final-only retries, A-only matching, lazy load, hints, missing assets/module, cancel, card flip and diagram skip passed.");
} finally {
  await browser.close();
}
