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
function fixture(a,days=40,q="((c1::Frage bleibt))",withRetry=true) {
  let source=substitute(front,{Card:"langcloze_reversed_clozeanything1",reversed:"1",Q:q,A:a});
  // Exercise old-template/new-controller sync order too.
  if (!withRetry) source=source.replace(/<button[^>]*data-langcloze-retry[^>]*>[^<]*<\/button>/,"");
  else if (!source.includes("data-langcloze-retry")) source=source.replace(
    /(<button[^>]*data-langcloze-record[^>]*>Record<\/button>)/,
    '$1<button type="button" data-langcloze-retry hidden disabled>Retry</button>');
  return '<script>globalThis.AnkiDroidJS=class{async ankiGetCardId(){return {success:true,value:"123"}} async ankiGetCardType(){return {success:true,value:2}} async ankiGetCardReps(){return {success:true,value:0}} async ankiGetCardInterval(){return {success:true,value:'+days+'}}};</script>'
    +source;
}
const a="Wir könnten doch im ((c1::Gar<b>ten</b> gemein<i>sam</i> grillen::Tipp)). [(Lautschrift)]";
const base="https://langcloze-voice.test";
const fakeWorker=String.raw`
let attempt=0, chunks=0, sessionId=0;
const supportsRestart=true, markedRetry=false, restartDelay=0;
self.onmessage=({data:m})=>{
  if(m.type==="init")self.postMessage({id:m.id,type:"ready",restart:supportsRestart});
  else if(m.type==="start" || m.type==="restart"){
    const oldId=sessionId;
    attempt++;chunks=0;sessionId=m.id;
    setTimeout(()=>{
      self.postMessage({id:m.id,type:"started"});
      if(m.type==="restart") self.postMessage({id:oldId,type:"partial",transcript:"DISCARDED ATTEMPT"});
    },m.type==="restart"?restartDelay:0);
  }
  else if(m.type==="audio"){chunks++;
    self.postMessage({id:sessionId,type:"partial", transcript:(markedRetry?"ATTEMPT-"+attempt+": ":"")+(chunks===1?"Wir könnten":"Wir könnten doch im Garten gemeinsam grillen")});
    self.postMessage({id:sessionId-1,type:"partial", transcript:"STALE TRANSCRIPT"});}
  else if(m.type==="stop"){
    if(!chunks){self.postMessage({type:"error",message:"No microphone samples"});return;}
    const transcripts=["Wir könnten doch im Garten alleine grillen","Wir könnten doch im Garten grillen","Wir könnten doch im Garten gemeinsam grillen"];
    setTimeout(()=>self.postMessage({id:m.id,type:"final",transcript:transcripts[Math.min(attempt-1,2)]}),350);
  }
};
`;
const browser=await chromium.launch({args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"]});
const context=await browser.newContext({...devices["Pixel 7"],permissions:["microphone"]});
const modelRequests=[];
let html=fixture(a), missing=false, omitModule=false, delayAssets=false, assetFailure=null, silent=false;
let markedRetry=false, legacyWorker=false, restartDelay=0;
await context.addInitScript(()=>{
  window.fakeMicStreams=[];
  window.permissionDelay=0;
  window.accelerateVoiceDeadline=false;
  const timeout=window.setTimeout.bind(window);
  // Only shorten the recording deadline, never setup/model/worker timeouts.
  window.setTimeout=(fn,ms,...args)=>timeout(fn, window.accelerateVoiceDeadline && ms===60000
    && document.querySelector("[data-langcloze-record]")?.textContent==="Stop" ? 500 : ms, ...args);
  const request=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia=async (...args)=>{
    if (window.micFailure) throw new DOMException('private microphone detail',window.micFailure);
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
    if(assetFailure === "fetch" && p.endsWith(".tzf.gz")) return route.abort("failed").catch(()=>{});
    if(assetFailure === "decode" && p.endsWith(".tzf.gz")) return route.fulfill({body:"not gzip"}).catch(()=>{});
    let source=fakeWorker
      .replace("markedRetry=false","markedRetry="+markedRetry)
      .replace("supportsRestart=true","supportsRestart="+!legacyWorker)
      .replace("restartDelay=0","restartDelay="+restartDelay);
    if(silent) source=source.replace("transcript:transcripts[Math.min(attempt-1,2)]","transcript:\"\"");
    const body=p.endsWith("Worker.js")?source:p.endsWith(".gz")?gzipSync(Buffer.from("fixture")):Buffer.from("wasm");
    return route.fulfill({contentType:p.endsWith(".js")?"text/javascript":"application/octet-stream",body}).catch(()=>{});
  }
  if(omitModule && p==="/_langclozeVoiceReveal.js")return route.fulfill({status:404});
  if(!assets.has(p))return route.fulfill({status:404});
  return route.fulfill({contentType:p.endsWith(".js")?"text/javascript":p.endsWith(".css")?"text/css":"text/plain",body:await read(assets.get(p))});
});

try {
  const page=await context.newPage();
  const record=()=>page.locator("[data-langcloze-record]");
  const retry=()=>page.locator("[data-langcloze-retry]");
  const status=()=>page.locator("[data-langcloze-voice-status]");
  const aHidden=async()=> (await page.locator("[data-langcloze-answer] .blurred-rest").allTextContents()).join("");
  const qHidden=async()=> (await page.locator("#cloze > section:not([data-langcloze-answer]) .blurred-rest").allTextContents()).join("");
  const setCard=async(markup)=>{html=markup;await page.goto(base);await page.locator("[data-langcloze-front][data-langcloze-ready]").waitFor({state:"visible"});};
  const trackStopped=()=>page.waitForFunction(()=>fakeMicStreams.every(s=>s.getTracks().every(t=>t.readyState==="ended")));
  const trackStoppedQuickly=()=>page.waitForFunction(()=>fakeMicStreams.length>0&&fakeMicStreams.every(s=>s.getTracks().every(t=>t.readyState==="ended")),null,{timeout:2500});
  const startRecording=async()=>{await record().waitFor({state:"visible"});await record().click();await waitButton("Stop");};
  const waitButton=label=>page.waitForFunction(value=>document.querySelector("[data-langcloze-record]")?.textContent===value,label);
  const attempt=async(expected,prior)=>{
    await record().click();
    await waitButton("Stop");
    await page.waitForFunction(()=>document.querySelector("[data-langcloze-voice-status]")?.textContent.includes("Heard (live): Wir könnten doch im Garten gemeinsam grillen"));
    await page.waitForTimeout(200);
    assert.match(await status().textContent(), /Heard \(live\): Wir k.nnten doch im Garten gemeinsam grillen/);
    assert(!((await status().textContent()).includes("STALE TRANSCRIPT")));
    // Fake worker sends an accurate partial; it is displayed but nothing is revealed.
    assert.equal(await aHidden(),prior);
    await record().click();
    await waitButton("Record");
    await trackStopped();
    assert.equal(await aHidden(),expected);
    assert(!((await status().textContent()).includes("Heard (live):")), "final replaces the preliminary hypothesis");
  };

  await setCard(fixture(a));
  await record().waitFor({state:"visible"});
  assert.equal(await aHidden(),"Gartengemeinsamgrillen");
  const initialQ=await qHidden();
  assert(initialQ.length>0);
  assert.equal(modelRequests.length,0,"no local model/worker requests until Record");
  const rating=await page.locator("[data-langcloze-front]").getAttribute("data-langcloze-stage");
  // The actual final-only reveal dispatches a click per matched letter.
  // Scanning A for disabled controls on every one of those clicks is
  // unnecessary; the complete reveal and a single burst update suffice.
  await page.evaluate(()=>{
    const answer=document.querySelector("[data-langcloze-answer]");
    const query=answer.querySelector.bind(answer);
    window.voiceMaskScans=0;
    answer.querySelector=(selector)=>{
      if(selector===".current-cloze .langcloze-word-part .blurred-rest")voiceMaskScans++;
      return query(selector);
    };
  });
  await attempt("gemeinsam","Gartengemeinsamgrillen");
  assert((await page.evaluate(()=>voiceMaskScans))<=8,"bulk reveal must batch controls scans");
  await page.evaluate(()=>{delete document.querySelector("[data-langcloze-answer]").querySelector;});
  assert.match(await status().textContent(),/2 word\(s\) revealed/);
  assert.match(await status().textContent(),/Heard:/);
  assert.equal(await qHidden(),initialQ);
  await attempt("gemeinsam","gemeinsam");
  assert.match(await status().textContent(),/No new words matched/);
  assert.match(await status().textContent(),/Heard:/);
  await attempt("","gemeinsam");
  assert.match(await status().textContent(),/All answer words visible/);
  assert.equal(await qHidden(),initialQ);
  assert.equal(await page.locator("[data-langcloze-front]").getAttribute("data-langcloze-stage"),rating);
  assert.equal(modelRequests.length,4,"resident model reused for retries");
  assert.equal(await record().isDisabled(),true);
  assert.equal(await page.locator("[data-langcloze-hint]").isDisabled(),false,"Q hints unchanged");
  await page.locator("[data-langcloze-hint]").click();
  assert((await qHidden()).length<initialQ.length);

  // Retry discards the unconfirmed attempt without final inference or new
  // microphone/model initialization. Confirmed reveals from earlier Stops
  // stay visible; the new live hypothesis belongs only to the new session.
  markedRetry=true;
  await setCard(fixture(a));
  await retry().waitFor({state:"visible"});
  assert(await retry().isDisabled(),"Retry starts disabled until an attempt exists");
  const requestsBeforeRetry=modelRequests.length;
  await startRecording();
  const waitPreview=n=>page.waitForFunction(n=>document.querySelector("[data-langcloze-voice-status]")?.textContent.includes("ATTEMPT-"+n+":"),n);
  await waitPreview(1);
  assert.equal(await aHidden(),"Gartengemeinsamgrillen");
  // A mutation of the controller's own status text is not a host change.
  // Microtask-only observation prevents the separate 200ms accessibility
  // watchdog from interfering with this duplicate-scan regression.
  const scans=await page.evaluate(async()=>{
    const button=document.querySelector("[data-langcloze-record]");
    const status=document.querySelector("[data-langcloze-voice-status]");
    const before=status.textContent,rects=button.getClientRects.bind(button);
    let count=0;
    button.getClientRects=()=>{count++;return rects()};
    status.textContent="Temporary live status";
    await Promise.resolve();
    status.textContent=before;
    await Promise.resolve();
    delete button.getClientRects;
    return count;
  });
  assert.equal(scans,0,"own transcript mutations do not repeat accessibility scans");
  await retry().click();
  await waitButton("Stop");
  await waitPreview(2);
  assert.equal(await aHidden(),"Gartengemeinsamgrillen","discarded recognition never reveals words");
  assert(!((await status().textContent()).includes("DISCARDED ATTEMPT")));
  assert.equal(await page.evaluate(()=>fakeMicStreams.length),1,"active Retry reuses the same stream");
  assert.equal(modelRequests.length-requestsBeforeRetry,4,"active Retry reuses loaded model");
  await record().click();
  await waitButton("Record");
  await trackStopped();
  assert.equal(await aHidden(),"gemeinsam");
  assert(!(await retry().isDisabled()));
  await retry().click(); // idle Retry starts immediately, without a second click.
  await waitButton("Stop");
  await waitPreview(3);
  assert.equal(await aHidden(),"gemeinsam","prior confirmed words remain visible");
  await retry().click();
  await waitButton("Stop");
  await waitPreview(4);
  assert.equal(await aHidden(),"gemeinsam","active Retry preserves prior confirmed reveals");
  await record().click();
  await waitButton("Record");
  await trackStopped();
  assert.equal(await aHidden(),"");
  assert(await retry().isDisabled(),"no more hidden answer words");
  assert.equal(modelRequests.length-requestsBeforeRetry,4);
  assert.equal(await page.evaluate(()=>fakeMicStreams.length),2);

  // Cancel during the asynchronous restart acknowledgement. No late result
  // can reopen the microphone or change the concealed answer.
  restartDelay=1000;
  await setCard(fixture(a));
  await startRecording();
  await waitPreview(1);
  await retry().click();
  await waitButton("Cancel");
  assert(await retry().isDisabled());
  assert(!((await status().textContent()).includes("ATTEMPT-1:")));
  await record().click();
  await waitButton("Record");
  await trackStoppedQuickly();
  await page.waitForTimeout(1200);
  assert.equal(await aHidden(),"Gartengemeinsamgrillen");
  assert.match(await status().textContent(),/Recording cancelled/);
  restartDelay=0;
  markedRetry=false;

  // New controller, old Worker: fall back to a safe one-tap new recording,
  // rather than send an unsupported restart message or finalize old speech.
  legacyWorker=true;
  await setCard(fixture(a));
  const requestsLegacy=modelRequests.length;
  await startRecording();
  await page.waitForFunction(()=>document.querySelector("[data-langcloze-voice-status]")?.textContent.includes("Heard (live):"));
  await retry().click();
  await page.waitForFunction(()=>fakeMicStreams.length===2);
  await waitButton("Stop");
  assert.equal(await aHidden(),"Gartengemeinsamgrillen");
  assert.equal(modelRequests.length-requestsLegacy,8);
  assert(await page.evaluate(()=>fakeMicStreams[0].getTracks().every(t=>t.readyState==="ended")));
  await record().click();
  await waitButton("Record");
  await trackStopped();
  legacyWorker=false;

  // Old template, new controller/Worker: missing Retry must not disable voice.
  await setCard(fixture(a,40,"((c1::Frage bleibt))",false));
  assert.equal(await retry().count(),0);
  await attempt("gemeinsam","Gartengemeinsamgrillen");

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

  // Generic device and local media failures now say which startup stage failed.
  for (const [failure,expected] of [
    ["fetch","Could not read local speech assets"],
    ["decode","Speech model could not be decoded"],
    ["mic","Microphone could not start"],
  ]) {
    assetFailure = failure === "mic" ? null : failure;
    await setCard(fixture(a));
    await record().waitFor({state:"visible"});
    if (failure === "mic") await page.evaluate(()=>{window.micFailure="NotReadableError";});
    await record().click();
    await page.waitForFunction(text=>document.querySelector("[data-langcloze-voice-status]")?.textContent.includes(text),expected);
    await trackStopped();
    assert.equal(await aHidden(),"Gartengemeinsamgrillen");
    assert.equal(await record().textContent(),"Record");
  }
  assetFailure=null;

  silent=true;
  await setCard(fixture(a));
  await startRecording();
  await page.waitForTimeout(500);
  await record().click();
  await waitButton("Record");
  await trackStopped();
  assert.match(await status().textContent(),/No speech detected/);
  assert.equal(await aHidden(),"Gartengemeinsamgrillen");
  silent=false;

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

  // Review regression P1: CSS-hidden controls (including an ancestor)
  // stop capture even though the front remains connected and ready.
  for (const [where,css] of [["parent","display:none"],["root","display:none"],
      ["parent","visibility:hidden"],["parent","opacity:0"]]) {
    await setCard(fixture(a));
    await startRecording();
    await page.addStyleTag({content:".voice-test-hidden { "+css+" !important; }"});
    await page.evaluate(where=>{
      const root=document.querySelector("[data-langcloze-front]");
      (where==="root"?root:root.parentElement).classList.add("voice-test-hidden");
    },where);
    await trackStoppedQuickly();
    assert.equal(await aHidden(),"Gartengemeinsamgrillen",css);
    // Temporary CSS concealment should not permanently remove the retry control.
    await page.evaluate(()=>document.querySelector(".voice-test-hidden").classList.remove("voice-test-hidden"));
    await record().waitFor({state:"visible"});
    assert.equal(await record().textContent(),"Record");
  }

  // With no DOM mutation at all, a responsive CSS rule can hide Stop. The
  // active-attempt visibility watchdog must still release the stream.
  await setCard(fixture(a));
  const viewport=page.viewportSize();
  await page.addStyleTag({content:"@media(max-width:"+ (viewport.width-10) +"px){[data-langcloze-front]{display:none!important}}"});
  await startRecording();
  await page.setViewportSize({width:viewport.width-20,height:viewport.height});
  await trackStoppedQuickly();
  assert.equal(await aHidden(),"Gartengemeinsamgrillen");
  await page.setViewportSize(viewport);
  assert.equal(await record().textContent(),"Record");

  // Review regression: 640x280 with a 224px waveform previously placed
  // the fixed Stop and Retry buttons entirely above the viewport. The
  // real player stylesheet keeps the hint aligned with the measured player.
  await page.setViewportSize({width:640,height:480});
  const shortWave=fixture(a)+`<link rel="stylesheet" href="_player.css"><div id="playerContainer" style="height:224px;box-sizing:border-box"></div>`;
  await setCard(shortWave);
  await page.evaluate(()=>document.documentElement.style.setProperty("--player-height","224px"));
  await startRecording();
  const accessibleDock=()=>page.evaluate(()=>{
    const root=document.querySelector("[data-langcloze-front]");
    const record=root.querySelector("[data-langcloze-record]");
    const retry=root.querySelector("[data-langcloze-retry]");
    const hint=root.querySelector("[data-langcloze-hint]");
    const player=document.querySelector("#playerContainer");
    const visible=b=>{
      const r=b.getBoundingClientRect();
      return r.top>=0&&r.bottom<=innerHeight+1&&r.left>=0&&r.right<=innerWidth+1&&
        document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2)===b;
    };
    const br=record.getBoundingClientRect(),hr=hint.getBoundingClientRect(),pr=player.getBoundingClientRect();
    return {compact:root.hasAttribute("data-langcloze-voice-compact"),
      hit:visible(record)&&visible(retry)&&visible(hint),
      separated:br.left>=hr.right-1&&br.bottom<=pr.top+1,
      live:fakeMicStreams.some(s=>s.getTracks().some(t=>t.readyState==="live"))};
  });
  assert.equal((await accessibleDock()).compact,false);
  await page.setViewportSize({width:640,height:280});
  await page.waitForFunction(()=>document.querySelector("[data-langcloze-front]").hasAttribute("data-langcloze-voice-compact"));
  await page.waitForTimeout(500); // multiple active-attempt watchdog checks
  assert.deepEqual(await accessibleDock(),{compact:true,hit:true,separated:true,live:true});
  assert.equal(await record().textContent(),"Stop");
  await retry().click();await waitButton("Stop");
  assert.equal(await page.evaluate(()=>fakeMicStreams.length),1);
  assert.equal(await aHidden(),"Gartengemeinsamgrillen");

  // Dynamic height changes (no viewport resize) also switch layout back.
  await page.evaluate(()=>{
    document.querySelector("#playerContainer").style.height="60px";
    document.documentElement.style.setProperty("--player-height","60px");
  });
  await page.waitForFunction(()=>!document.querySelector("[data-langcloze-front]").hasAttribute("data-langcloze-voice-compact"));
  assert.equal((await accessibleDock()).hit,true);
  assert.equal((await accessibleDock()).live,true);

  // No layout can fit the controls if a player occupies virtually the
  // entire WebView. Release capture rather than leave an unreachable Stop.
  await page.evaluate(()=>{
    document.querySelector("#playerContainer").style.height="275px";
    document.documentElement.style.setProperty("--player-height","275px");
  });
  await trackStoppedQuickly();
  assert.equal(await aHidden(),"Gartengemeinsamgrillen");
  assert.equal(await record().textContent(),"Record");
  await page.setViewportSize({width:640,height:480});
  await page.waitForFunction(()=>!document.querySelector("[data-langcloze-front]").hasAttribute("data-langcloze-voice-compact"));
  await startRecording();
  await record().click();await waitButton("Record");await trackStopped();

  // An overlay can make a fixed Stop inaccessible even though its rectangle
  // is inside the viewport. Do not retain capture behind that overlay.
  await page.setViewportSize(viewport);
  await setCard(fixture(a));await startRecording();
  await page.evaluate(()=>{
    const cover=document.createElement("div");
    cover.style.cssText="position:fixed;inset:0;z-index:20000;background:transparent";
    document.body.append(cover);
  });
  await trackStoppedQuickly();
  assert.equal(await aHidden(),"Gartengemeinsamgrillen");
  assert.equal(await record().textContent(),"Record");

  // A stale final response is not applied if the still-connected front hides
  // during checking. The fake worker intentionally delays its final response.
  await setCard(fixture(a));
  await startRecording();
  await page.waitForTimeout(350);
  await record().click();
  await waitButton("Cancel");
  await page.evaluate(()=>{document.querySelector("[data-langcloze-front]").parentElement.style.display="none";});
  await trackStoppedQuickly();
  await page.waitForTimeout(750);
  assert.equal(await aHidden(),"Gartengemeinsamgrillen", "late result ignored");
  await page.evaluate(()=>{document.querySelector("[data-langcloze-front]").parentElement.style.display="";});
  assert.equal(await record().textContent(),"Record");

  // Losing the ready flag invalidates the card but cannot prevent the
  // resource owner from cleaning up, including at the recording deadline.
  await setCard(fixture(a));
  await page.evaluate(()=>{window.accelerateVoiceDeadline=true;});
  await startRecording();
  await page.evaluate(()=>{delete document.querySelector("[data-langcloze-front]").dataset.langclozeReady;});
  await trackStoppedQuickly();
  await page.waitForTimeout(800);
  assert.equal(await aHidden(),"Gartengemeinsamgrillen");

  // Card flip while microphone is open stops capture and rejects late work.
  await setCard(fixture(a));
  await record().waitFor({state:"visible"});
  await record().click();
  await waitButton("Stop");
  await page.evaluate(()=>document.querySelector("[data-langcloze-front]").remove());
  await trackStopped();
  assert.equal(await page.locator("[data-langcloze-front]").count(),0);

  // Review regression P2: computed CSS invisibility, not only inline
  // styles, determines the actual spoken anchors. Mask dots retain their
  // letter text and rich inline fragments remain a single word.
  async function speechTokensAndReveal(markup, stylesheet, phrase) {
    await setCard(fixture(markup));
    await page.addStyleTag({content:stylesheet});
    return page.evaluate(async phrase=>{
      const {collectSpeechAnswer,revealSpokenWords}=await import("/_langclozeSpeechAlignment.js");
      const answer=document.querySelector("[data-langcloze-answer]");
      const tokens=collectSpeechAnswer(answer).map(t=>t.value);
      return {tokens, result:revealSpokenWords(answer,tokens,phrase)};
    },phrase);
  }
  for(const test of [
      {css:".hidden-extra {display:none}",extra:'<span class="hidden-extra">Garten</span>'},
      {css:".hidden-extra {opacity:0}",extra:'<span class="hidden-extra"><b style="opacity:1">Garten</b></span>'},
      {css:".hidden-extra {visibility:hidden}",extra:'<span class="hidden-extra">Garten</span>'},
      {css:"@media(max-width:600px){.hidden-extra{display:none}}",extra:'<span class="hidden-extra">Garten</span>'},
  ]){
    const value=await speechTokensAndReveal('((c1::Gar<b>ten</b> Garten)) '+test.extra,test.css,"Garten Garten");
    assert.deepEqual(value.tokens,["garten","garten"],test.css);
    assert.deepEqual(value.result,{revealed:2,remaining:0},test.css);
  }
  const override=await speechTokensAndReveal('((c1::Gar<b>ten</b>)) <span class="visibility-parent">Garten <b class="visibility-child">und</b> Garten</span> ((c1::Garten))',
    ".visibility-parent{visibility:hidden}.visibility-child{visibility:visible}", "Garten und Garten");
  assert.deepEqual(override.tokens,["garten","und","garten"]);
  assert.deepEqual(override.result,{revealed:2,remaining:0});
  const rich=await speechTokensAndReveal('((c1::Gar<b class="contents">ten</b>::Tipp)) [(Lautschrift)]',".contents{display:contents}","Garten");
  assert.deepEqual(rich.tokens,["garten"]);
  assert.deepEqual(rich.result,{revealed:1,remaining:0});

  // Rendered boundaries are governed by CSS, not HTML tag names. An
  // invisible box in normal flow can separate words without contributing
  // spoken text; display:none and positioned invisible boxes do not.
  for (const test of [
    {markup:'((c1::Garten))<span class="spacer"> </span>((c1::Garten))', css:".spacer{opacity:0}"},
    {markup:'((c1::Garten))<span class="spacer"></span>((c1::Garten))', css:".spacer{display:inline-block;width:12px;height:1px;opacity:0}"},
    {markup:'((c1::Garten))<span class="spacer"></span>((c1::Garten))', css:".spacer{display:inline-block;width:1em;height:1em;visibility:hidden}"},
    {markup:'((c1::Garten))<span class="spacer">x</span>((c1::Garten))', css:".spacer{display:inline-block;width:1em;content-visibility:hidden}"},
    ...["block","flex","grid","table","list-item"].map(display=>({
      markup:'((c1::Garten))<span class="box">((c1::Garten))</span>',
      css:".box{display:"+display+"}"
    }))
  ]) {
    const value=await speechTokensAndReveal(test.markup,test.css,"Garten Garten");
    assert.deepEqual(value.tokens,["garten","garten"],test.css);
    assert.deepEqual(value.result,{revealed:2,remaining:0},test.css);
  }
  for(const test of [
    {markup:'Gar<span class="spacer">x</span>ten',css:".spacer{display:none}"},
    {markup:'Gar<span class="spacer">x</span>ten',css:".spacer{opacity:0;position:absolute}"},
    {markup:'Gar<span class="spacer"></span>ten',css:".spacer{opacity:0;display:inline-block;width:0;height:0}"},
    {markup:'Gar<span class="spacer"></span>ten',css:".spacer{visibility:hidden;display:inline-block;width:0;height:0}"},
    {markup:'Gar<span class="spacer">x</span>ten',css:".spacer{visibility:hidden;position:fixed}"},
    {markup:'Gar<div class="inline">ten</div>',css:".inline{display:inline}"},
    {markup:'Gar<span class="atomic">ten</span>',css:".atomic{display:inline-block}"},
    {markup:'Gar<span class="invisible"><b class="visible">ten</b></span>',css:".invisible{visibility:hidden}.visible{visibility:visible}"},
    {markup:'Gar<span class="contents">ten</span>',css:".contents{display:contents}"}
  ]) {
    const value=await speechTokensAndReveal(test.markup,test.css,"Garten");
    assert.deepEqual(value.tokens,["garten"],test.css);
  }

  // If CSS changes the expected visible phrase between start/end, collect it
  // again and refuse the stale alignment instead of revealing wrong words.
  await setCard(fixture('((c1::Garten Garten)) <span class="hidden-extra">Garten</span>'));
  const changed=await page.evaluate(async()=>{
    const {collectSpeechAnswer,revealSpokenWords}=await import("/_langclozeSpeechAlignment.js");
    const answer=document.querySelector("[data-langcloze-answer]");
    const extra=answer.querySelector(".hidden-extra");
    extra.style.display="none";
    const original=collectSpeechAnswer(answer).map(t=>t.value);
    extra.style.display="";
    return revealSpokenWords(answer,original,"Garten Garten");
  });
  assert.equal(changed,null);
  assert.equal(await aHidden(),"GartenGarten");

  // Unsupported diagram answer keeps the existing manual hint path.
  await setCard(fixture('((c1::Garten gemeinsam grillen))<pre><code class="mermaid">graph LR; A-->B</code></pre>'));
  await page.waitForTimeout(300);
  assert.equal(await page.locator("[data-langcloze-voice]").isVisible(),false);
  console.log("Langcloze voice browser integration: real synthetic microphone, one-tap Retry, mixed media versions, final-only reveals, A-only matching, lazy load, hints, missing assets/module, cancel/deadline/stylesheet visibility, hidden text alignment, card flip and diagram skip passed.");
} finally {
  await browser.close();
}
