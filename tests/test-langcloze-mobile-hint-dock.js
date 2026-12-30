import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { chromium, devices } from "playwright";

const read = file => fs.readFile(new URL("../" + file, import.meta.url), "utf8");
const deploy = JSON.parse(await read("tools/deploy-config.json"));
const assets = new Map(Object.entries({ ...deploy.sharedScripts, ...deploy.sharedStyles, ...deploy.sharedData,
  ...Object.assign({}, ...Object.values(deploy.packages).map(pkg => ({ ...pkg.scripts, ...pkg.styles })))
}).map(([source, destination]) => ["/" + destination, source]));
const modelCss = await read("note_types/TF/styles/model.css");
const front = execFileSync(process.env.PYTHON || "python", ["tools/setup_note_types.py", "langcloze", "--print-front", "langcloze_reversed_clozeanything1"], {encoding:"utf8"});
const speakingFront=execFileSync(process.env.PYTHON || "python", ["tools/setup_note_types.py", "ex_1", "--print-front", "Expression_1"], {encoding:"utf8"});
function substitute(source, fields) {
  const section = /{{([#^])(\w+)}}((?:(?!{{[#^]|{{\/)[\s\S])*){{\/\2}}/g;
  while (source.includes("{{/")) {
    const next = source.replace(section, (_, mode, field, contents) => ((mode === "#") === Boolean(fields[field])) ? contents : "");
    assert.notEqual(next, source); source = next;
  }
  return source.replace(/{{(?:(?:edit|text|type):)?(\w+)}}/g, (_, field) => fields[field] ?? "");
}
const text = '<p>Think about this question.</p>'.repeat(22);
const card = wave => substitute(front, { Card:"langcloze_reversed_clozeanything1", reversed:"1", Q:text,
  A:"((c1::Ich lerne deutsche Grammatik))", wave:wave ? "fixture.wav" : "", time_start:"0", time_end:"2" });
const speakingCard = wave => substitute(speakingFront,{de_1:"Ich lerne deutsche Grammatik",en_1:text,de_1_wave:wave?"fixture.wav":""});
const bridge = `<script>globalThis.AnkiDroidJS=class { async ankiGetCardId(){return {success:true,value:1}} async ankiGetCardType(){return {success:true,value:2}} async ankiGetCardReps(){return {success:true,value:0}} async ankiGetCardInterval(){return {success:true,value:32}} };</script>`;
const wav = Buffer.alloc(44+8000*2*2);
wav.write("RIFF",0);wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(wav.length-44,40);
const origin="https://wave-hint.test";
const browser=await chromium.launch();
try {
  for(const [label, opts] of [["phone", devices["Pixel 7"]], ["small phone", {...devices["Pixel 7"], viewport:{width:320,height:640}, screen:{width:320,height:640}}], ["narrow landscape", {...devices["Pixel 7"], viewport:{width:640,height:360}, screen:{width:640,height:360}}], ["short landscape", {...devices["Pixel 7"], viewport:{width:640,height:280}, screen:{width:640,height:280}}], ["desktop",{viewport:{width:1280,height:850}}]]) {
    const context=await browser.newContext(opts); const page=await context.newPage();
    let html, activeStyle=modelCss, releaseAudio, requested=false, holdAudio=true;
    let markRequested; const requestStarted=new Promise(r=>markRequested=r);
    await page.route(origin+"/**",async route=>{
      const p=new URL(route.request().url()).pathname;
      if(p==="/") return route.fulfill({contentType:"text/html; charset=utf-8",body:`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${activeStyle}</style><body class="card night_mode"><div id="qa">${bridge}${html}</div></body>`});
      if(p==="/fixture.wav") {requested=true;if(holdAudio) await new Promise(r=>{ releaseAudio=r; markRequested(); });return route.fulfill({contentType:"audio/wav",body:wav});}
      if(!assets.has(p)) return route.fulfill({status:404});
      return route.fulfill({contentType:p.endsWith(".js")?"text/javascript":p.endsWith(".css")?"text/css":"text/plain",body:await read(assets.get(p))});
    });
    const measure=()=>page.evaluate(()=>{
      const button=document.querySelector('[data-langcloze-hint], #hint-button'), player=document.querySelector('#playerContainer');
      const b=button.getBoundingClientRect(), p=player?.getBoundingClientRect();const viewport=document.documentElement.clientHeight;
      return {width:document.documentElement.clientWidth,innerWidth,scrollWidth:document.documentElement.scrollWidth,position:getComputedStyle(button).position,top:b.top,bottom:b.bottom,playerTop:p?.top??viewport,playerBottom:p?.bottom??viewport,viewport,hit:document.elementFromPoint((b.left+b.right)/2,(b.top+b.bottom)/2)===button,scroll:scrollY,full:document.documentElement.scrollHeight};
    });
    const assertDocked=async msg=>{
      await page.waitForFunction(()=>{const b=document.querySelector('[data-langcloze-hint], #hint-button'),p=document.querySelector('#playerContainer');if(!b)return false;const r=b.getBoundingClientRect(),target=p?.getBoundingClientRect().top??document.documentElement.clientHeight;return getComputedStyle(b).position==='fixed'&&r.top>=0&&Math.abs(r.bottom-target)<2&&document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2)===b;},null,{timeout:3500});
      const m=await measure();console.log(label,msg,JSON.stringify(m));assert.ok(m.hit);assert.ok(m.scrollWidth<=m.width+1,"no horizontal viewport overflow");assert.ok(Math.abs(m.playerBottom-m.viewport)<2,"dock must stay in visible reviewer viewport");
    };
    const assertVoiceDocked=async msg=>{
      await page.locator("[data-langcloze-record]").waitFor({state:"visible"});
      await page.locator("[data-langcloze-retry]").waitFor({state:"visible"});
      const result=await page.evaluate(()=>{
        const dock=document.querySelector(".langcloze-voice-dock"), hint=document.querySelector("[data-langcloze-hint]");
        const root=dock.closest("[data-langcloze-front]"), h=hint.getBoundingClientRect();
        const buttons=[...dock.querySelectorAll("button")], rect=dock.getBoundingClientRect();
        const hits=buttons.map(b=>{const r=b.getBoundingClientRect();return {
          left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height,
          hit:document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2)===b
        };});
        return {position:getComputedStyle(dock).position,top:rect.top,bottom:rect.bottom,left:rect.left,
          right:rect.right,viewport:document.documentElement.clientHeight,width:document.documentElement.clientWidth,
          hintTop:h.top,hintRight:h.right,hintBottom:h.bottom,hintFixed:getComputedStyle(hint).position==="fixed",
          compact:root.hasAttribute("data-langcloze-voice-compact"),hits};
      });
      console.log(label,msg,"speech dock",JSON.stringify(result));
      assert.equal(result.position,"fixed");
      assert.ok(result.top>=-1 && result.bottom<=result.viewport+1);
      assert.ok(result.width-result.right<24,"dock near right edge");
      assert.ok(result.hits.every(b=>b.height>=44&&b.hit&&b.left>=0&&b.right<=result.width+1&&b.top>=0&&b.bottom<=result.viewport+1));
      if (result.hintFixed) {
        if (result.compact) {
          assert.ok(result.left>=result.hintRight-1 && result.bottom<=result.hintBottom+1,
            "compact speech controls share the hint row without covering it");
        } else assert.ok(result.bottom<=result.hintTop+1,"speech dock is above Show Hint and player");
      }
      if(label==="short landscape" && result.hintTop<60) assert.ok(result.compact,"short landscape uses compact row");
      return result;
    };
    const testGrowingTranscript=async()=>{
      const before=await assertVoiceDocked("before transcript");
      await page.locator("[data-langcloze-voice-status]").evaluate(el=>{
        el.textContent="Heard (live): "+"Ich lerne deutsche Grammatik und spreche Deutsch. ".repeat(20);
      });
      const after=await assertVoiceDocked("long transcript");
      assert.ok(Math.abs(before.hits[0].bottom-after.hits[0].bottom)<1,"growing transcript cannot shift controls vertically");
      const size=await page.locator("[data-langcloze-voice-status]").evaluate(el=>({full:el.scrollHeight,visible:el.clientHeight}));
      assert.ok(size.full>size.visible,"long transcript remains scrollable");
      // The end of the card can be scrolled clear of all the docks.
      await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
      const last=await assertVoiceDocked("scrolled with transcript");
      const contentBottom=await page.locator("#cloze").evaluate(el=>el.getBoundingClientRect().bottom);
      assert.ok(contentBottom<=last.top+1,"prompt can scroll above speech dock");
    };

    html=card(true);await page.goto(origin);await page.locator("[data-langcloze-front][data-langcloze-ready]").waitFor();
    await page.waitForFunction(()=>Boolean(window.currentWaveSurfer));
    await requestStarted;
    console.log(label, "initial", JSON.stringify(await measure()));
    if(label!=="desktop") {
      await assertDocked("before audio decode");
      await testGrowingTranscript();
      assert.ok(await measure().then(m=>m.full>m.viewport));
      await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));await assertDocked("scrolled to bottom");
      assert.ok(await page.evaluate(()=>document.querySelector("#cloze").getBoundingClientRect().bottom<=document.querySelector("[data-langcloze-hint]").getBoundingClientRect().top+1),"last exercise stays above both docked controls");
      const hidden=await page.locator("#cloze .blurred-rest").count();await page.locator("[data-langcloze-hint]").tap();assert.ok(await page.locator("#cloze .blurred-rest").count()<hidden);
      // Resize the same real player without a window/orientation event (e.g. font settings).
      await page.locator("#playerContainer").evaluate(el=>el.style.paddingTop="35px");await assertDocked("player grew");await assertVoiceDocked("player grew");
    } else {
      assert.equal((await measure()).position,"static");
      await testGrowingTranscript();
    }
    // The real wave request can finish now; hint layout must not depend on decoding.
    holdAudio=false; if(requested) releaseAudio();
    await page.waitForFunction(()=>window.currentWaveSurfer?.getDuration()>0,{},{timeout:5000});
    if(label!=="desktop") {
      await assertDocked("audio decoded");await assertVoiceDocked("audio decoded");
      const play=page.locator("#playPauseButton"), restart=page.locator("#prevMarkButton");
      const playBox=await play.boundingBox(), restartBox=await restart.boundingBox();
      assert.ok(Math.abs(playBox.width-restartBox.width)<1 && Math.abs(playBox.height-restartBox.height)<1,
        "actual assembled template gives Play the full grid-cell touch target");
      const glyph=await play.evaluate(el=>getComputedStyle(el,"::before").maskImage);
      // Tap the two outer portions of the button, well outside the old 44px icon hitbox.
      await play.tap({position:{x:8,y:playBox.height/2}});
      await page.waitForFunction(()=>document.querySelector("#playPauseButton").dataset.playing==="true");
      assert.notEqual(await play.evaluate(el=>getComputedStyle(el,"::before").maskImage),glyph);
      await play.tap({position:{x:playBox.width-8,y:playBox.height/2}});
      await page.waitForFunction(()=>document.querySelector("#playPauseButton").dataset.playing==="false");
      assert.equal(await play.evaluate(el=>getComputedStyle(el,"::before").maskImage),glyph);
      // Simulate reviewer replacement in the same document. No stale dock offset.
      await page.evaluate(()=>{document.querySelector('#playerContainer').remove();document.querySelector('#playerSafetySpacer').remove();});
      await assertDocked("player removed");await assertVoiceDocked("player removed");
      await page.waitForFunction(()=>window.__ankiWaveRegistry.size===0 && !document.documentElement.style.getPropertyValue("--player-height"));
    }
    html=card(false);await page.goto(origin);await page.locator("[data-langcloze-front][data-langcloze-ready]").waitFor();
    if(label!=="desktop") await assertDocked("no wave");else assert.equal((await measure()).position,"static");
    await testGrowingTranscript();
    if(label === "phone") {
      for(const wave of [true,false]) {
        activeStyle="";html=speakingCard(wave);await page.goto(origin);
        await page.locator("#de-container .blurred-rest").first().waitFor();
        // Existing installed template still writes bottom:280px inline. The
        // stylesheet must win both with and without a waveform.
        await page.waitForFunction(()=>document.querySelector("#hint-button").style.bottom==="280px");
        console.log("speaking initial",wave,JSON.stringify(await measure()));
        await assertDocked(wave?"legacy speaking with wave":"legacy speaking without wave");
        const hidden=await page.locator("#de-container .blurred-rest").count();
        await page.locator("#hint-button").tap();
        assert.ok(await page.locator("#de-container .blurred-rest").count()<hidden);
      }
    }
    await context.close();
  }
} finally {await browser.close();}
console.log("Langcloze speech controls remain visible and tappable above the actual mobile hint/player and on desktop");
