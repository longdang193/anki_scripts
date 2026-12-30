import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { chromium, devices } from "playwright";

const read = file => fs.readFile(new URL("../" + file, import.meta.url), "utf8");
const config = JSON.parse(await read("tools/deploy-config.json"));
const assets = new Map();
for (const entries of [config.sharedScripts, config.sharedScriptAliases, config.sharedData,
  config.sharedDataAliases, config.sharedStyles,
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
const sentence = "Ich lerne neue Ausdrücke, damit ich mich in einer fremden Sprache sicher verständigen kann.";
const explanation = "<p>Ein Beispiel für die natürliche Verwendung im Gespräch.</p><p>Weitere Informationen zur grammatischen Form und Bedeutung.</p>";
const vocab = {show_reverse:"1",word:"sich verständigen",word_inf:"sich verständigen",word_ipa:"[fɛɐ̯ˈʃtɛndɪɡn̩]",
  meaning:"sich verständigen = to communicate",de_1:sentence,en_1:"I learn new expressions so that I can communicate confidently in another language.",
  de_2:"Wir können uns auf Deutsch verständigen.",other_1:sentence,noun_forms:"1",see_also:explanation};
const spoken = {de_1:sentence,en_1:"I learn new expressions to communicate in another language.",hide_1:"neue Ausdrücke"};
const tf = {Card:"TF_reversed_clozeanything1",reversed:"1",nodeid:"1234567890123",Q:explanation,A:"INSTART-c1::Ich lerne INSTART-c2::neue Ausdrücke::c2-INEND::c1-INEND, damit ich sicher sprechen kann.<p>Dies ist die nächste Zeile.</p>"};
const lang = {...tf,Card:"langcloze_reversed_clozeanything1"};
const fixtures = [
  ["vocab-forward","german_vocab/german_vocab_card_1_01_front.html",vocab,"german_vocab/styles/model.css",".gv-word-header",".gv-card","vocab"],
  ["vocab-adaptive-reverse","german_vocab/german_vocab_card_1_01_front.html",vocab,"german_vocab/styles/model.css","#reverseWord",".gv-card","vocab"],
  ["vocab-reverse","german_vocab/german_vocab_card_2_reversed_01_front.html",vocab,"german_vocab/styles/model.css",".gv-meaning-text",".gv-card"],
  ["vocab-other","german_vocab/german_vocab_other_1_01_front.html",vocab,"german_vocab/styles/model.css","#variant","#variant"],
  ["speaking","speaking_a2/ex_1_front.html",spoken,null,".sa2-expression-text",".sa2-card"],
  ["listening","listening_2/1-front.html",{de_1:sentence.split(" ").map((word,i)=>`<span data-start="${i}" data-end="${i+1}">${word}</span>`).join(" ")},null,"#sentence-container","#sentence-container"],
  ["legacy-dialogue","speaking/german_speaking_1-front.html",{speaker1:"1",topic:"Gespräch",Card:"Speaker 1",transcript:"Speaker 1: ((c1::"+sentence+"::hint))"},null,".transcript",".transcript"],
  ["tf","TF/TF_reversed_clozeanything1_01_front.html",tf,"TF/styles/model.css","#cloze","#tf-front"],
  ["langcloze","langcloze/langcloze_reversed_clozeanything1_01_front.html",lang,"TF/styles/model.css","#cloze","#tf-front","langcloze"]
];
const baseline = process.env.CARD_SPACING_BASELINE;
const snapshots = process.env.CARD_SPACING_SCREENSHOTS;
const versions = baseline ? [baseline,"working"] : ["working"];
const modified = baseline ? new Set(execFileSync("git",["diff","--name-only",baseline],{encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim().split(/\r?\n/)) : new Set();
const cache = new Map();
async function load(file, version) {
  const key=version+":"+file;
  if (!cache.has(key)) {
    cache.set(key, version!=="working" && modified.has(file) ? execFileSync("git",["show",version+":"+file],{encoding:"utf8"}) : await read(file));
  }
  return cache.get(key);
}
const screens = [
  ["desktop",{viewport:{width:1366,height:768}}],
  ["phone",{...devices["Pixel 7"],viewport:{width:393,height:851},deviceScaleFactor:1}],
  ["narrow",{...devices["Pixel 7"],viewport:{width:320,height:640},deviceScaleFactor:1}],
  ["landscape",{...devices["Pixel 7"],viewport:{width:640,height:280},screen:{width:640,height:280},deviceScaleFactor:1}]
];
const browser=await chromium.launch();
const results=[];
try {
  if(snapshots) await fs.mkdir(snapshots,{recursive:true});
  for (const [screen, opts] of screens) {
    const context=await browser.newContext(opts);
    const page=await context.newPage();
    let html, version;
    const origin="https://card-spacing.test";
    await context.route(origin+"/**",async route=>{
      const url=new URL(route.request().url()).pathname;
      if(url==="/") return route.fulfill({ contentType:"text/html; charset=utf-8",body:html });
      if(url==="/_langclozeFrequencyDe.js" || !assets.has(url)) return route.fulfill({status:404});
      return route.fulfill({contentType:url.endsWith(".js")?"text/javascript":url.endsWith(".css")?"text/css":"text/plain",body:await load(assets.get(url),version)});
    });
    for (const fixture of fixtures) {
      const [name,file,fields,style,selector,box,generated] = fixture;
      for(version of versions) {
        const card=generated ? execFileSync(process.env.PYTHON || "python",["tools/setup_note_types.py",generated==="vocab"?"vocab_german_v3":"langcloze","--print-front",generated==="vocab"?"WORD":fields.Card],{encoding:"utf8"}) : await load("note_types/"+file,version);
        const interval=name==="vocab-adaptive-reverse"?60:32;
        const css=style?await load("note_types/"+style,version):"";
        html='<!doctype html><html class="nightMode" style="font-family:Arial,sans-serif"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'</style><body class="card nightMode '+(screen==="desktop"?"":"mobile android")+'"><script>globalThis.gvAdaptiveWordDesktop={read:()=>Promise.resolve('+interval+')};globalThis.AnkiDroidJS=class{async ankiGetCardId(){return {success:true,value:1}} async ankiGetCardType(){return {success:true,value:2}} async ankiGetCardInterval(){return {success:true,value:'+interval+'}} async ankiGetCardReps(){return {success:true,value:0}}};</script>'+substitute(card,fields);
        await page.goto(origin);
        // Adaptive forward selection is schedule-dependent: explicitly inspect
        // the retained classic branch in the forward fixture.
        if (generated==="vocab") {
          await page.locator("[data-gv-adaptive-word]:not([hidden])").waitFor();
        }
        await page.locator(selector).first().waitFor({state:"visible"});
        if(generated==="langcloze") await page.locator("[data-langcloze-front][data-langcloze-ready]").waitFor();
        if(name==="vocab-adaptive-reverse") {
          assert.equal(await page.locator("[data-gv-adaptive-word]").getAttribute("data-direction"),"reverse");
          assert.ok(await page.locator("#reverseWord .blurred-rest").count()>0,"adaptive WORD masks the leading word");
          assert.equal(await page.locator("#reverseWord").evaluate(el=>el.nextElementSibling.querySelector("#meaning")!==null),true);
        }
        await page.evaluate(()=>document.fonts.ready);
        const m=await page.evaluate(({selector,box})=>{
          const el=document.querySelector(selector);
          const area=el.closest(box)||document.querySelector(box)||el;
          const root=getComputedStyle(document.body), item=getComputedStyle(el), wrapper=getComputedStyle(area);
          const rect=area.getBoundingClientRect();
          return {font:parseFloat(root.fontSize),contentFont:parseFloat(item.fontSize),pad:parseFloat(root.paddingLeft),top:parseFloat(root.paddingTop),gap:parseFloat(wrapper.gap)||0,
            height:Math.round(rect.height),width:Math.round(rect.width),overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};
        },{selector,box});
        results.push({name,screen,version,...m});
        if(version==="working"){
          assert.ok(m.font>=18&&m.font<=20.1,name+" "+screen+" body font "+JSON.stringify(m));
          assert.ok(m.contentFont>=16&&m.contentFont<=26.1,name+" "+screen+" content font "+JSON.stringify(m));
          assert.ok(m.pad>=8&&m.pad<=24.1,name+" "+screen+" gutter "+JSON.stringify(m));
          assert.ok(m.overflow<=1,name+" "+screen+" no horizontal overflow "+JSON.stringify(m));
        }
        if(snapshots&&["desktop","phone","landscape"].includes(screen)) await page.screenshot({path:path.join(snapshots,screen+"-"+name+"-"+(version==="working"?"after":"before")+".png")});
      }
    }
    await context.close();
  }
} finally { await browser.close(); }
console.log(JSON.stringify(results));
console.log("Responsive card typography: 9 card fixtures x 4 viewports passed; readable sizes, compact gutters and no horizontal overflow.");
