import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium, devices } from "playwright";

const files = new URL("../packages/wavesurfer_anki/src/", import.meta.url);
const source = fs.readFileSync(process.env.WAVE_PLAYER_SOURCE || new URL("_player.js", files), "utf8");
const diagnostic = Boolean(process.env.WAVE_PLAYER_SOURCE);
const wav = Buffer.alloc(44 + 8000 * 120 * 2);
wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
wav.write("data", 36); wav.writeUInt32LE(wav.length - 44, 40);
for (let i = 0; i < (wav.length - 44) / 2; i++) wav.writeInt16LE(Math.round(18000 * Math.sin(i / 17)), 44 + 2 * i);
const markup = '<div id="playerContainer"><div id="waveform" style="width: 700px"></div><div id="timestamp"></div><button id="playPauseButton"></button><button id="prevMarkButton"></button><button id="resetRegionButton"></button></div>';
const wrapper = `import Real from "/real-wavesurfer.js";
export default {create(options) {
  const ws = Real.create(options);
  const m = {redraws:0, fallback:0, plays:0, createdAt:performance.now(), ready:null, duration:null};
  window.metrics.push(m);
  ws.on("redraw", () => m.redraws++);
  ws.on("ready", duration => queueMicrotask(() => {m.duration=duration; m.ready=performance.now(); m.readyRedraws=m.redraws; m.density=ws.options.minPxPerSec;}));
  const play=ws.play.bind(ws); ws.play=(...args)=>{m.plays++;return play(...args);};
  const load=ws.load.bind(ws); ws.load=(...args)=>{m.fallback++;return load(...args);};
  if(window.holdNextBlob) {
    window.holdNextBlob=false;
    ws.loadBlob=()=>new Promise((resolve,reject)=>{window.rejectOldBlob=reject;});
  }
  return ws;
}};`;
const browser = await chromium.launch();
const results = [];
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage(mobile ? devices["Pixel 5"] : { viewport: { width: 1000, height: 600 }});
    try {
      await page.route("https://wave-performance.test/**", async route => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith(".wav")) return route.fulfill({ contentType: "audio/wav", body: wav });
        if (path === "/") return route.fulfill({contentType:"text/html",body:'<main id="qa">'+markup+'</main>'});
        if (path === "/_player.js") return route.fulfill({contentType:"text/javascript",body:source});
        if (path.includes("wavesurfer.esm")) return route.fulfill({contentType:"text/javascript",body:wrapper});
        const name = path === "/real-wavesurfer.js" ? "_7.10.1_wavesurfer.esm.min.js" : path.slice(1);
        return route.fulfill({contentType:"text/javascript",body:fs.readFileSync(new URL(name,files),"utf8")});
      });
      await page.goto("https://wave-performance.test/");
      await page.evaluate(async () => {
        window.metrics=[];
        window.initPlayer=(await import("/_player.js")).default;
        window.initPlayer({ wave:"test.wav", start01:"4", end01:"12" });
      });
      await page.waitForFunction(()=>window.metrics[0]?.ready);
      const first=await page.evaluate(()=>({ ...window.metrics[0], position:window.currentWaveSurfer.getCurrentTime() }));
      assert.equal(first.duration,120);
      assert.equal(first.density, Math.max(6, Math.min(24, 2500/120)));
      assert.ok(Math.abs(first.position-4)<0.05, `initial position ${first.position}`);
      await page.evaluate(() => {
        window.staleLoad=window.loadNewAudio;
        document.getElementById("qa").textContent="next card without waveform";
      });
      await page.waitForFunction(()=>window.__ankiWaveRegistry.size===0);
      const retained=await page.evaluate(()=>({wave:Boolean(window.currentWaveSurfer),controls: ["playPause","stopPlayback","setSpeed","resetRegion","loadNewAudio"].filter(k=>typeof window[k]==="function"),keyOwner:Boolean(window._waveDetachKeys)}));
      await page.evaluate(()=>window.staleLoad("old.wav"));
      await page.waitForTimeout(100);
      const staleCreated=await page.evaluate(()=>window.metrics.length-1);
      const result={mobile,firstRedraws:first.readyRedraws,readyMs:Math.round(first.ready-first.createdAt),retained,staleCreated};
      results.push(result);
      if (!diagnostic) {
        assert.equal(first.readyRedraws,1,"one initial waveform render at final density");
        assert.deepEqual(retained,{wave:false,controls:[],keyOwner:false});
        assert.equal(staleCreated,0,"captured obsolete control must not recreate a player");
      }
      // Fresh reviewer document: a rejected decode is deliberately delivered after
      // loadNewAudio has replaced that wave on the same DOM root.
      await page.goto("https://wave-performance.test/");
      await page.evaluate(async () => {
        window.metrics=[];
        window.holdNextBlob=true;
        window.initPlayer=(await import("/_player.js")).default;
        window.initPlayer({ wave:"test.wav", start01:"4", end01:"12" });
      });
      await page.waitForFunction(()=>typeof window.rejectOldBlob==="function");
      await page.evaluate(()=>window.loadNewAudio("replacement.wav"));
      await page.waitForFunction(()=>window.metrics[1]?.ready);
      await page.evaluate(()=>window.rejectOldBlob(new Error("synthetic late decode error")));
      await page.waitForTimeout(100);
      result.staleFallbacks=await page.evaluate(()=>window.metrics[0].fallback);
      // Queue playback and immediately replace the wave before the next animation frame.
      await page.evaluate(()=>{
        window.playPause();
        window.loadNewAudio("next.wav");
      });
      await page.waitForFunction(()=>window.metrics[2]?.ready);
      const reloaded=await page.evaluate(()=>({oldPlays:window.metrics[1].plays,
        newPlays:window.metrics[2].plays, position:window.currentWaveSurfer.getCurrentTime(),
        registry:window.__ankiWaveRegistry.size, controls:typeof window.loadNewAudio==="function"}));
      Object.assign(result,reloaded);
      if (!diagnostic) {
        assert.equal(result.staleFallbacks,0,"late decode must not start another fetch on a destroyed wave");
        assert.deepEqual(reloaded,{oldPlays:0,newPlays:0,position:4,registry:1,controls:true});
      }
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
console.log(JSON.stringify(results));
