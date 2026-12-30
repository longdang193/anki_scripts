import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

const read=file=>fs.readFile(new URL("../"+file,import.meta.url),"utf8");
const shared=await read("src/styles/card-base-shared.css");
const waveCss=await read("packages/wavesurfer_anki/src/_player.css");
const gv=await read("note_types/german_vocab/styles/card-components.css");
const sa2=await read("note_types/speaking_a2/styles/card-components.css");
const lang=await read("src/styles/langcloze.css");
const packageBase={
  german_vocab:await read("note_types/german_vocab/styles/card-base.css"),
  speaking_a2:await read("note_types/speaking_a2/styles/card-base.css"),
  speaking:await read("note_types/german_vocab/styles/card-base.css"),
  TF:await read("note_types/TF/styles/model.css"),
  langcloze:await read("note_types/TF/styles/model.css"),
};
const modelComponents={german_vocab:gv,speaking_a2:sa2,speaking:gv,langcloze:lang};
const fixtureCss="button{margin:1em .5em}";
const sourceFiles=[];
async function visit(dir) {
  for(const entry of await fs.readdir(dir,{withFileTypes:true})){
    const name=path.join(dir,entry.name);
    if(entry.isDirectory()) await visit(name);
    else if(name.endsWith(".html")) sourceFiles.push(name);
  }
}
await visit("note_types");
let waveSources=0;
const variants=[];
const playerPattern=/<div id="playerContainer">[\s\S]*?<div id="controls">[\s\S]*?<\/div>\s*<\/div>/g;
for(const file of sourceFiles){
  const html=await fs.readFile(file,"utf8");
  if(!html.includes('id="playerContainer"')) continue;
  waveSources++;
  assert.match(html, /_player\.css/, file+" uses shared player styling");
  assert.match(html, /_player\.js/, file+" uses shared player runtime");
  assert.match(html, /id="playerSafetySpacer"/,file+" reserves actual dock height");
  const assembled=file.endsWith("langcloze_front_shared.html")
    ?execFileSync(process.env.PYTHON||"python",["tools/setup_note_types.py","langcloze","--print-front","langcloze_reversed_clozeanything1"],{encoding:"utf8"})
    :html;
  const blocks=[...assembled.matchAll(playerPattern)].map(m=>m[0]);
  assert.ok(blocks.length,file+" contains actual player controls");
  for(const block of blocks) variants.push({name:file,model:file.split(path.sep)[1],block});
}
assert.ok(waveSources>0);
console.log("Shared wave assets and markup audited on",waveSources,"wave-bearing source files");

// The installed (unconfigured) Cloze (FITB) model has this older structure:
// no speed row or speed controls, but both primary playback controls.
const fitb='<div id="playerContainer"><div id="waveform"></div><div id="timestamp">0.0</div><div id="controls">'+
  '<button id="skipBackwardButton">-3s (g)</button><button id="prevMarkButton">Prev Mark (h)</button>'+
  '<button id="playPauseButton">Play/Pause (9)</button><button id="stopButton">Stop</button>'+
  '<button id="resetRegionButton">Reset Region</button></div></div>';
variants.push({name:"Legacy Cloze (FITB)",model:"legacy",block:fitb});
variants.push({name:"Play only fallback",model:"legacy",block:fitb.replace(/<button id="(?:prevMarkButton|skipBackwardButton)">.*?<\/button>/g,"")});

// Every actual source is checked; equivalent blocks and styles need only one
// runtime measurement. Preserve different button labels, markup and style sets.
const unique=new Map();
for(const v of variants) {
  const block=v.block.replace(/<!--[\s\S]*?-->/g,"").replace(/\s+/g," ").trim();
  const key=v.model+"\0"+block;
  if(!unique.has(key)) unique.set(key,v);
}
const browser=await chromium.launch();
try {
  const page=await browser.newPage({viewport:{width:320,height:640}});
  const sizes=[];
  for(const viewport of [{width:320,height:640},{width:640,height:280},{width:1280,height:850}]){
    await page.setViewportSize(viewport);
    const mobile=viewport.width<769;
    for(const {name,model,block} of unique.values()){
      const css=fixtureCss+(model==="legacy"?"":shared+(packageBase[model]||"").replace(/@import[^;]+;/g,"")+(modelComponents[model]||""))+waveCss;
      await page.setContent('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'</style><body class="card night_mode">'+block+'</body>');
      const result=await page.evaluate(()=>{
        const p=document.querySelector("#playerContainer"), get=id=>document.getElementById(id);
        // The shared runtime supplies the initial timestamp after mount.
        get("timestamp").textContent="0.0";
        const r=p.getBoundingClientRect();
        const box=el=>el?.getClientRects().length?el.getBoundingClientRect().toJSON():null;
        const buttons=[...p.querySelectorAll("button")].filter(el=>el.getClientRects().length);
        const hit=el=>{const b=el.getBoundingClientRect(),at=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return at===el||el.contains(at)};
        return {height:r.height, width:r.width,top:r.top,bottom:r.bottom,view:document.documentElement.clientHeight,
          wave:box(get("waveform")),play:box(get("playPauseButton")),prev:box(get("prevMarkButton")),skip:box(get("skipBackwardButton")),
          hasPrev:!!get("prevMarkButton"),hasSkip:!!get("skipBackwardButton"),
          speeds:[...p.querySelectorAll("#speedRow button")].filter(el=>el.getClientRects().length).length,
          expectedSpeeds:p.querySelectorAll("#speedRow button:not([hidden])").length,
          hasSpeed:!!get("speedRow"),allHit:buttons.every(hit),scrollWidth:document.documentElement.scrollWidth,
          timestamp:box(get("timestamp")),buttons:buttons.length};
      });
      const label=name+" "+viewport.width+"x"+viewport.height;
      assert.ok(result.wave.width>0&&result.wave.height>=44,label+" has seek surface");
      assert.ok(result.scrollWidth<=viewport.width+1,label+" no viewport overflow");
      if(mobile){
        assert.ok(Math.abs(result.bottom-result.view)<2,label+" sticks to viewport bottom");
        assert.ok(result.height<=(result.hasSpeed&&viewport.width===320?142:108),label+" compact player geometry "+result.height);
        assert.ok(result.play.width>=44&&result.play.height>=44&&result.allHit,label+" all existing controls tappable");
        if(result.hasPrev){
          assert.equal(result.skip,null,label+" redundant skip hidden");
          assert.ok(Math.abs(result.play.width-result.prev.width)<1,label+" equal playback targets");
        }else if(result.hasSkip){
          assert.ok(result.skip.width>=44&&result.skip.height>=44,label+" alternate Skip available");
          assert.ok(Math.abs(result.play.width-result.skip.width)<1,label+" no empty half-toolbar");
        }else{
          assert.ok(Math.abs(result.play.width-result.wave.width)<2,label+" Play-only fills row");
        }
        assert.equal(result.speeds,result.expectedSpeeds,label+" existing speeds preserved");
      }else{
        assert.ok(result.height<=100,label+" compact desktop layout");
        assert.ok(result.timestamp&&result.timestamp.height>0,label+" desktop timestamp stays visible");
      }
      sizes.push(result.height);
    }
  }

  // Existing and newly generated hint templates include all three classes.
  // Validate both link orders, real legacy inline overrides, wave/no-wave and
  // review scrolling, without changing user collection data.
  const cases=[
    ["sa2-card","hint-button","hint-button",sa2],
    ["gv-card gv-card--reverse","gv-hint-button","hintButton",gv],
    ["clozed-content","hint-button","hint-button",gv],
    ["langcloze","langcloze-hint-button","hint",lang],
  ];
  for(const viewport of [{width:320,height:640},{width:640,height:280},{width:1280,height:850}]){
    await page.setViewportSize(viewport);
    const mobile=viewport.width<769;
    for(const [wrapper,hintClass,id,components] of cases){
      for(const withWave of [false,true]){
        for(const linkOrder of [0,1]){
          const isLang=wrapper==="langcloze",isSa=wrapper==="sa2-card",isLazy=wrapper==="clozed-content";
          const button='<button id="'+id+'" class="'+hintClass+'" onclick="window.clicked=(window.clicked||0)+1"'+(isLang?" data-langcloze-hint":"")+'>Show Hint (8)</button>';
          const content='<p>Prompt for review.</p>'.repeat(40)+'<p id="last">Last line</p>';
          const card=isLang?'<section data-langcloze-front>'+content+'<div class="langcloze-hint-row">'+button+'</div></section>':
            '<section class="'+wrapper+'">'+content+button+'</section>';
          const player=withWave?'<div id="playerSafetySpacer"></div>'+fitb:"";
          const css=fixtureCss+(linkOrder===0?shared+components+waveCss:waveCss+components+shared);
          await page.setContent('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'</style><body class="card night_mode" style="margin:0">'+card+player+'</body>');
          await page.evaluate(({mobile,isSa,isLazy,withWave})=>{
            window.clicked=0;
            const button=document.querySelector("button.hint-button");
            if(mobile&&(isSa||isLazy)) Object.assign(button.style,{position:"fixed",left:"0",right:"0",bottom:"280px",width:"100%",margin:"0",borderRadius:"0",zIndex:"100"});
            // Both old per-template resize listeners find this same ID in
            // the reviewer, including after card replacement.
            if(mobile&&(isSa||isLazy)) button.style.display="none";
            const player=document.querySelector("#playerContainer");
            if(player) document.documentElement.style.setProperty("--player-height",player.getBoundingClientRect().height+"px");
            window.scrollTo(0,document.documentElement.scrollHeight);
          },{mobile,isSa,isLazy,withWave});
          const geometry=await page.evaluate(id=>{
            const b=document.getElementById(id),r=b.getBoundingClientRect();
            const p=document.querySelector("#playerContainer")?.getBoundingClientRect();
            return {r:r.toJSON(),position:getComputedStyle(b).position,
              round:parseFloat(getComputedStyle(b).borderRadius),hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b,
              last:document.getElementById("last").getBoundingClientRect().bottom,target:p?.top??document.documentElement.clientHeight,
              viewport:document.documentElement.clientWidth};
          },id);
          const label=wrapper+" "+viewport.width+" wave="+withWave;
          assert.equal(geometry.r.height,mobile?44:32,label+" touch height");
          assert.ok(geometry.r.width>=44&&geometry.r.width<180&&geometry.round>20,label+" compact pill");
          if(mobile){
            assert.equal(geometry.position,"fixed",label);
            assert.ok(Math.abs(geometry.r.bottom-geometry.target)<2,label+" proper measured bottom");
            assert.ok(Math.abs(geometry.r.x+geometry.r.width/2-geometry.viewport/2)<2,label+" centered");
            assert.ok(geometry.last<=geometry.r.top+1,label+" final content scrolls clear of hint");
            assert.ok(geometry.hit,label+" hint accessible");
          }
          await page.locator("#"+id).click();
          assert.equal(await page.evaluate(()=>window.clicked),1,label+" reveal action still reachable");
        }
      }
    }
  }
  // Actual WaveSurfer runtime, not a fake click target, verifies the
  // OTHER front's existing skip action remains usable now that it is visible.
  const deploy=JSON.parse(await read("tools/deploy-config.json"));
  const assets=new Map(Object.entries(Object.assign({},...Object.values(deploy.packages).map(p=>({...p.scripts,...p.styles}))))
    .map(([source,destination])=>["/"+destination,source]));
  const origin="https://wave-variant.test";
  const wav=Buffer.alloc(44+8000*2*2);
  wav.write("RIFF",0);wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);
  wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(wav.length-44,40);
  const other=variants.find(v=>v.name.endsWith("german_vocab_other_1_01_front.html")).block;
  let realBlock=other;
  await page.route(origin+"/**",async route=>{
    const url=new URL(route.request().url()),name=url.pathname;
    if(name==="/") return route.fulfill({contentType:"text/html; charset=utf-8",body:
      '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+
      shared+waveCss+'</style><body class="card"><div id="playerSafetySpacer"></div>'+realBlock+
      '<script type="module">import initPlayer from "./_player.js";initPlayer({wave:"fixture.wav",start01:"0",end01:"2",skipBackwardSeconds:.5});</script></body>'});
    if(name==="/fixture.wav") return route.fulfill({contentType:"audio/wav",body:wav});
    if(!assets.has(name)) return route.fulfill({status:404});
    return route.fulfill({contentType:name.endsWith(".js")?"text/javascript":"text/css",body:await read(assets.get(name))});
  });
  for(const block of [other,fitb]){
    realBlock=block;
    await page.setViewportSize({width:320,height:640});
    await page.goto(origin);
    await page.waitForFunction(()=>window.currentWaveSurfer?.getDuration()>0);
    const play=page.locator("#playPauseButton");
    if(block===other){
      const skip=page.locator("#skipBackwardButton");
      assert.ok(await skip.isVisible());
      await page.evaluate(()=>window.currentWaveSurfer.setTime(1));
      await skip.click();
      await page.waitForFunction(()=>window.currentWaveSurfer.getCurrentTime()<.75);
    }else{
      assert.ok(await page.locator("#prevMarkButton").isVisible());
      assert.equal(await page.locator("#skipBackwardButton").isVisible(),false);
    }
    await play.click();
    await page.waitForFunction(()=>document.querySelector("#playPauseButton").dataset.playing==="true");
    await play.click();
    await page.waitForFunction(()=>document.querySelector("#playPauseButton").dataset.playing==="false");
  }
  console.log("Verified",unique.size,"unique player/style variants across all 3 viewports and",cases.length,"hint wrapper variants with/without wave, stylesheet order, and legacy inline styles. Real alternative control actions passed.");
}finally{await browser.close();}
