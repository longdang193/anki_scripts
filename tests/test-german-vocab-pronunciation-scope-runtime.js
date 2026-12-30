import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium, devices } from "playwright";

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
const exact = {show_reverse:"1",image_question:"Question",word:"Aperitif",word_inf:"",word_variants:"",
  meaning:'der Aperitif = the aperitif (a <font color="#ff4500">pre-meal drink</font> that is served before a meal to stimulate the appetite. It is usually light, dry, and slightly bitter or refreshing rather than sweet)',
  de_1:"Vor dem Essen servierte der Gastgeber [('gast\u00b7gee\u00b7ber)]&nbsp;einen leichten Aperitif.",
  en_1:"Before dinner, the host served a light aperitif."};
const fronts = ["german_vocab_card_2_reversed_01_front.html","german_vocab_image_q_01_front.html"];
const back = "german_vocab_card_2_reversed_02_back.html";
const origin = "https://gv-pronunciation-scope.test/";
const readyAttr = "data-gv-pronunciation-ready";
const htmlFor = (source, dark) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><body class="card${dark ? " nightMode" : ""}">${source}`;
const cssLinks='<link rel="stylesheet" href="_gv_card-base.css"><link rel="stylesheet" href="_gv_card-components.css">';
const previousDir=process.env.GV_PRONUNCIATION_PREVIOUS_MEDIA;
const browser=await chromium.launch();
try {
  for (const options of [{viewport:{width:1720,height:800}},devices["Pixel 7"]]) {
    const context=await browser.newContext(options);
    const page=await context.newPage();
    let html, previousAssets=new Set();
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.route(origin+"**",async route=>{
      const p=new URL(route.request().url()).pathname;
      if(p==="/") return route.fulfill({contentType:"text/html; charset=utf-8",body:html});
      if(!assets.has(p)) return route.fulfill({status:404});
      const body=previousAssets.has(p)?await fs.readFile(path.join(previousDir,p.slice(1)),"utf8"):await read(assets.get(p));
      return route.fulfill({contentType:p.endsWith(".js")?"text/javascript":p.endsWith(".css")?"text/css":"text/plain",body});
    });
    const dot=selector=>page.locator(selector+" .pronunciation-tooltip").first();
    const visible=async selector=>(await dot(selector).evaluate(el=>getComputedStyle(el).visibility))==="visible";
    const assertVisible=async(selector,want=true)=>{
      const el=dot(selector);
      assert.equal(await visible(selector),want,selector+" wrapper visibility");
      assert.equal(await el.evaluate(n=>getComputedStyle(n).pointerEvents),want?"auto":"none",selector+" pointer access");
      if (!want) {
        assert.equal(await el.locator(".tooltiptext").evaluate(n=>getComputedStyle(n).visibility),"hidden",selector+" bubble visibility");
      }
    };
    async function openTooltip(selector) {
      await assertVisible(selector);
      const el=dot(selector);
      if(options.hasTouch) await el.tap(); else await el.click();
      assert.equal(await el.locator(".tooltiptext").evaluate(n=>getComputedStyle(n).visibility),"visible");
      await page.evaluate(()=>document.activeElement?.blur());
      await page.mouse.move(0,0);
    }
    async function renderActual(template,fields,waitMasks=true) {
      html=htmlFor(substitute(await read("note_types/german_vocab/"+template),fields),Boolean(options.hasTouch));
      await page.goto(origin);
      if(waitMasks) await page.locator("#contextShuffled .blurred-rest").first().waitFor();
      else await page.locator(".gv-meaning-context .pronunciation-tooltip").first().waitFor();
    }
    async function revealDirect(selector) {
      const concealed=page.locator(selector+" .blurred-rest");
      for(let n=0;n<40 && await concealed.count();n++) await concealed.first().click();
      assert.equal(await concealed.count(),0,selector+" fully revealed");
    }
    for(const template of fronts) {
      await renderActual(template,exact);
      assert.ok(await page.locator('#contextShuffled .blurred-rest').count()>0);
      assert.equal(await dot('#contextShuffled').getAttribute('data-pronunciation-source'),"[('gast\u00b7gee\u00b7ber)]");
      assert.equal(await dot('#contextShuffled').getAttribute(readyAttr),"");
      await openTooltip('#contextShuffled');
      const masked=await page.locator('#contextShuffled .blurred-rest').count();
      await page.locator('#hintButton').click();
      assert.equal(await page.locator('#contextShuffled .blurred-rest').count(),masked-1);
      await assertVisible('#contextShuffled');
    }
    await renderActual(back,exact,false);
    await openTooltip('.gv-meaning-context');
    assert.equal(await dot('.gv-meaning-context').getAttribute(readyAttr),null,"back needs no exemption");

    const fixture=`<style>.custom-hide{display:none}.transparent-source{opacity:0}.content-hide{content-visibility:hidden}</style><div id="context" data-gv-pronunciation-conceal>
      <span id="first">auf<b>machen</b> [(auf\u00b7ma\u00b7chen)]</span>
      <span id="second">auf<i>machen</i> [(auf\u00b7ma\u00b7chen)]</span>
      <span id="phrase"><span id="phraseFirst">gro\u00dfe</span> <b id="phraseLast">Pr\u00fcfung</b> [(groh-se pruef-ung)]</span>
      <span id="excluded"><span id="excludedFirst">au\u00dfer</span> <b id="excludedLast">Zweifel</b> [(au-ser tsvai-fel)]</span>
      <span id="visible">Gast<b>geber</b> [<i>('gast\u00b7gee</i>\u00b7ber)]</span>
      <span id="ambiguous">Wort. [(maybe)]</span>
      <span id="multi">Gastgeber [(not one word)]</span>
      <div>Wort </div><div id="block">[(annotation)]</div>
      <span id="embedded">foo[(bad)]bar</span>
      <span id="hiddenSource"><span hidden>Gastgeber</span> [(other)]</span>
      <span id="inlineHidden"><span style="display:none">Gastgeber</span> [(other)]</span>
      <span id="cssHidden"><span class="custom-hide">Gastgeber</span> [(other)]</span>
      <span id="opacityHidden"><span class="transparent-source">Gastgeber</span> [(other)]</span>
      <span id="contentHidden"><span class="content-hide">Gastgeber</span> [(other)]</span>
      <span id="separateFields"><span data-pronunciation-field>Gastgeber</span> <span data-pronunciation-field>[(other)]</span></span>
    </div><button id="hint" type="button">Show Hint</button>`;
    const boot = (mode,targets,exclude=[]) => `<script type="module">
      import {wrapPronunciations} from './_pronunciationTooltips.js';
      import {initHintReveal} from './_gv_hintReveal.js';
      wrapPronunciations('#context');
      window.cleanup=await initHintReveal({content:'#context',mode:${JSON.stringify(mode)},hideTargetValues:${JSON.stringify(targets)},excludeWords:new Set(${JSON.stringify(exclude)}),initialReveal:1,keyboardKey:'8',button:'#hint'});
      document.body.dataset.ready='true';
    </script>`;
    async function renderFixture(markup,mode,targets,exclude=[]) {
      html=htmlFor(cssLinks+markup+boot(mode,targets,exclude),Boolean(options.hasTouch));
      await page.goto(origin);
      await page.locator('body[data-ready]').waitFor({state:'attached'});
    }
    await renderFixture(fixture,'progressive',['aufmachen','gro\u00dfe Pr\u00fcfung','au\u00dfer Zweifel'],['zweifel']);
    for (const selector of ['#first','#second','#phrase','#excluded','#ambiguous','#multi','#block','#embedded','#hiddenSource','#inlineHidden','#cssHidden','#opacityHidden','#contentHidden','#separateFields']) {
      await assertVisible(selector,false);
    }
    await openTooltip('#visible');
    assert.equal(await page.locator('#excludedLast .blurred-rest').count(),0,"target phrase's final word is excluded");
    // Revealing the second repeated occurrence cannot expose the first.
    await revealDirect('#second');
    await openTooltip('#second');
    await assertVisible('#first',false);
    const oldCount=await page.locator('#first .blurred-rest').count();
    await page.keyboard.press('8');
    await page.waitForFunction(count=>document.querySelectorAll('#first .blurred-rest').length===count-1,oldCount);
    // Existing global hint semantics remask manually revealed suffixes.
    await assertVisible('#second',false);
    await revealDirect('#phraseLast');
    await assertVisible('#phrase',false);
    await revealDirect('#phraseFirst');
    await assertVisible('#phrase');
    await revealDirect('#excludedFirst');
    await assertVisible('#excluded');
    for (const selector of ['#ambiguous','#multi','#block','#embedded','#hiddenSource','#inlineHidden','#cssHidden','#opacityHidden','#contentHidden','#separateFields']) {
      await assertVisible(selector,false);
      assert.equal(await dot(selector).getAttribute(readyAttr),null);
    }
    // Whole-region blur always wins, even with a valid opt-in marker.
    await page.locator('#context').evaluate(el=>el.classList.add('blurred'));
    await assertVisible('#visible',false);
    await page.locator('#context').evaluate(el=>el.classList.remove('blurred'));
    await assertVisible('#visible');
    await page.locator('body').evaluate(el=>el.classList.add('blurred'));
    await assertVisible('#visible',false);
    await page.locator('body').evaluate(el=>el.classList.remove('blurred'));
    await assertVisible('#visible');
    // A changed source class is checked at the next hint, without observing or
    // rescanning the entire document. The associated tooltip stays fail closed.
    await page.locator('#visible .exp-word').first().evaluate(el=>el.classList.add('transparent-source'));
    await page.locator('#hint').click();
    await assertVisible('#visible',false);
    await page.locator('#visible .exp-word').first().evaluate(el=>el.classList.remove('transparent-source'));
    await page.locator('#hint').click();
    await assertVisible('#visible');
    for(let n=0;n<20&&await page.locator('#context .blurred-rest').count();n++) await page.locator('#hint').click();
    assert.equal(await page.locator('#context .blurred-rest').count(),0);
    for(const selector of ['#first','#second','#phrase','#excluded','#ambiguous','#multi','#block','#embedded','#hiddenSource','#inlineHidden','#cssHidden','#opacityHidden','#contentHidden','#separateFields','#visible']) await assertVisible(selector);
    await page.evaluate(()=>window.cleanup?.());
    assert.equal(await page.locator("["+readyAttr+"]").count(),0,"cleanup clears opt-in state");

    const showAll='<div id="context" data-gv-pronunciation-conceal><span id="hiddenWord">aufmachen [(aufmachen)]</span> <span id="hiddenPhrase">gro\u00dfe Pr\u00fcfung [(groh-se pruef-ung)]</span> <span id="unrelated">Gastgeber [(gastgeber)]</span> <span id="unknown">Wort. [(maybe)]</span></div>';
    await renderFixture(showAll,'show-all',['aufmachen','gro\u00dfe Pr\u00fcfung']);
    for(const selector of ['#hiddenWord','#hiddenPhrase','#unknown']) await assertVisible(selector,false);
    await openTooltip('#unrelated');
    await page.keyboard.press('8');
    await page.locator('#context .blurred-rest').first().waitFor({state:'detached'});
    for(const selector of ['#hiddenWord','#hiddenPhrase','#unrelated','#unknown']) await assertVisible(selector);

    // The adaptive reverse mount prepares concealed letters in a temporarily
    // hidden root, then exposes the whole field. A visible-word pronunciation
    // must not depend on a first hint merely because of that staging.
    await renderFixture('<section data-gv-adaptive-word hidden>'+showAll+'</section>',
      'progressive',['aufmachen','gro\u00dfe Pr\u00fcfung']);
    await page.locator('[data-gv-adaptive-word]').evaluate(el=>el.hidden=false);
    await assertVisible('#hiddenWord',false);
    await openTooltip('#unrelated');

    // No target WORD-forward contexts remain on CSS whole-region reveal.
    await renderFixture('<div id="context" class="noun hide_context blurred" data-gv-pronunciation-conceal><span id="whole">Gastgeber [(gastgeber)]</span></div>','show-all',[]);
    await assertVisible('#whole',false);
    assert.equal(await dot('#whole').getAttribute(readyAttr),null);
    await page.locator('#context').evaluate(el=>el.classList.remove('blurred'));
    await page.keyboard.press('8');
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('#context')).filter==='none');
    await assertVisible('#whole');

    // Other card types do not receive a new pronunciation opt-in.
    await renderFixture(showAll.replace(' data-gv-pronunciation-conceal',''),'progressive',['aufmachen','gro\u00dfe Pr\u00fcfung']);
    assert.equal(await page.locator("["+readyAttr+"]").count(),0);
    assert.ok(await page.locator('#context .blurred-rest').count()>0);
    await assertVisible('#unrelated');

    // Many visible pronunciation annotations share the same enclosing prose.
    // The visibility pass must read each shared ancestor only once per hint,
    // and must still notice theme/author-driven visibility changes next time.
    const count=120;
    await renderFixture('<style>.theme-hidden{opacity:0}</style><div id="context" data-gv-pronunciation-conceal><div id="shared"><p>'+('Gastgeber [(gastgeber)] '.repeat(count))+'</p></div> <span>Wortschatzwiederholung</span></div><button id="hint">Show Hint</button>',
      'progressive',['Wortschatzwiederholung']);
    const measures=await page.evaluate(()=>{
      const getStyle=window.getComputedStyle, hint=document.querySelector('#hint');
      const samples=[];
      try {
        for(let i=0;i<5;i++) {
          let reads=0;
          window.getComputedStyle=function(...args){reads++;return getStyle.apply(this,args);};
          const start=performance.now();
          hint.click();
          samples.push({reads,ms:performance.now()-start});
        }
      } finally {window.getComputedStyle=getStyle;}
      return samples;
    });
    const ready=page.locator('#shared ['+readyAttr+']');
    assert.equal(await ready.count(),count);
    assert.ok(measures.every(sample=>sample.reads<=count+4),JSON.stringify(measures));
    console.log('Pronunciation style reads per hint:',JSON.stringify(measures));
    await page.locator('#shared').evaluate(el=>el.classList.add('theme-hidden'));
    await page.locator('#hint').click();
    assert.equal(await ready.count(),0,"visibility changes invalidate the next hint pass");
    await page.locator('#shared').evaluate(el=>el.classList.remove('theme-hidden'));
    await page.locator('#hint').click();
    assert.equal(await ready.count(),count);

    if(previousDir) {
      for (const prior of ['/_gv_hintReveal.js','/_gv_card-components.css']) {
        previousAssets=new Set([prior]);
        await renderActual(fronts[0],exact);
        await assertVisible('#contextShuffled',false);
        for(let n=0;n<20&&await page.locator('.blurred-rest').count();n++) await page.locator('#hintButton').click();
        await assertVisible('#contextShuffled');
      }
      previousAssets=new Set();
    }
    assert.deepEqual(errors,[]);
    console.log(`Scoped GV pronunciation: exact Aperitif front/back, phrase/rich/repeated/ambiguous association, direct and keyboard hint reveal, ${options.hasTouch?'mobile dark':'desktop light'} passed${previousDir?', both exact old/new media orders':''}`);
    await context.close();
  }
} finally { await browser.close(); }
