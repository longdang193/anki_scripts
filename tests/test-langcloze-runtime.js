import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { chromium, devices } from "playwright";

const read = file => fs.readFile(new URL("../" + file, import.meta.url), "utf8");
const { note_types: models } = JSON.parse(await read("tools/note-type-config.json"));
const tf = models.tf_obsidian_v2;
const lang = models.langcloze;
assert.equal(lang.name, "langcloze");
assert.deepEqual(lang.fields, tf.fields, "no field addition, reordering or renaming");
assert.equal(lang.templates.length, tf.templates.length);
assert.equal(await read("note_types/langcloze/" + lang.styling_file), await read("note_types/TF/" + tf.styling_file));
const reverse = [];
for (const t of lang.templates) {
  const match = t.template_name.match(/^langcloze_reversed_clozeanything([1-5])$/);
  if (!match) {
    const original = tf.templates.find(item => item.template_name === t.template_name);
    assert.ok(original, t.template_name);
    for (const side of ["front_template", "back_template"]) {
      assert.equal(await read("note_types/langcloze/" + t[side]), await read("note_types/TF/" + original[side]));
    }
    continue;
  }
  reverse.push(t);
  const original = tf.templates.find(item => new RegExp("reversed[-_]clozeanything" + match[1] + "$").test(item.template_name));
  const html = execFileSync(process.env.PYTHON || "python", ["tools/setup_note_types.py","langcloze","--print-front",t.template_name], {encoding:"utf8"});
  const legacyHTML = await read("note_types/TF/" + original.front_template);
  assert.doesNotMatch(html, /data-cloze-input|{{type:/);
  assert.match(html, /data-gv-adaptive-word data-langcloze-front hidden/);
  const refs = source => [...new Set([...source.matchAll(/{{(?:[#^/]|edit:|text:|type:)?(\w+)}}/g)].map(m => m[1]))].sort();
  // nodeid was only needed for typed-answer identity. Every other source field is still referenced.
  assert.deepEqual(refs(html), refs(legacyHTML).filter(name => name !== "nodeid"));
}
assert.deepEqual(reverse.map(t => t.template_name.slice(-1)).sort(), ["1","2","3","4","5"]);
const back = await read("note_types/langcloze/" + reverse[0].back_template);
assert.doesNotMatch(back, /data-cloze-input|{{type:/);
assert.ok(reverse.every(t => t.back_template === reverse[0].back_template));

const deploy = JSON.parse(await read("tools/deploy-config.json"));
const assets = new Map(Object.entries({
  ...deploy.sharedScripts, ...deploy.sharedStyles, ...deploy.sharedData,
  ...Object.assign({}, ...Object.values(deploy.packages).map(pkg => ({ ...pkg.scripts, ...pkg.styles })))
}).map(([source, destination]) => ["/" + destination, source]));
const scheduler = await read("note_types/german_vocab/adaptive-word-desktop-scheduling.js");
const style = await read("note_types/TF/" + tf.styling_file);
const fronts = new Map(reverse.map(t => [
  t.template_name, execFileSync(process.env.PYTHON || "python",
    ["tools/setup_note_types.py","langcloze","--print-front",t.template_name], {encoding:"utf8"})
]));
const name = n => "langcloze_reversed_clozeanything" + n;
function substitute(source, fields) {
  const conditional = /{{([#^])(\w+)}}((?:(?!{{[#^]|{{\/)[\s\S])*){{\/\2}}/g;
  while (source.includes("{{/")) {
    const next = source.replace(conditional, (_, mode, field, content) =>
      ((mode === "#") === Boolean(fields[field])) ? content : "");
    assert.notEqual(next, source);
    source = next;
  }
  return source.replace(/{{(?:(?:edit|text|type):)?(\w+)}}/g, (_, field) => fields[field] ?? "");
}
function card(n=1, active="Ich muss mich <b>gründlich</b> auf die <i>wichtige Prüfung</i> vor<b>bereiten</b>", side="front") {
  const fields = { Card: name(n), Q: "Translate this sentence.", A: "((c" + n + "::" + active + "))! ((c" + (n===5?1:n+1) + "::Other cloze remains visible))", E: "Extra explanation", Obsidian_Link: "https://example.invalid",
    reversed: n===1?"1":"", reversed_2:n===2?"1":"", reversed_3:n===3?"1":"", reversed_4:n===4?"1":"", reversed_5:n===5?"1":"" };
  return substitute(side==="back"?back:fronts.get(name(n)), fields);
}

const base = "https://langcloze.test";
const browser = await chromium.launch();
const errors = [];
try {
  const context = await browser.newContext(devices["Pixel 7"]);
  let html = "";
  let holdAsset = false;
  let missingModule = false;
  let missingCss = false;
  await context.route(base+"/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if(path === "/") {
      return route.fulfill({ contentType:"text/html; charset=utf-8", body:"<!doctype html><meta name='viewport' content='width=device-width, initial-scale=1'><style>"+style+"</style><body class='card nightMode'>"+html });
    }
    if(path === "/_blur-exclude-words.txt" && holdAsset) {
      await new Promise(resolve => setTimeout(resolve,300));
    }
    if(path === "/_langcloze.js" && missingModule || path === "/_langcloze.css" && missingCss) return route.fulfill({status:404});
    if(path === "/_mermaid.min.js") return route.fulfill({ contentType:"text/javascript", body:"" });
    if(!assets.has(path)) return route.fulfill({status:404});
    return route.fulfill({contentType:path.endsWith(".js")?"text/javascript":path.endsWith(".css")?"text/css":"text/plain", body:await read(assets.get(path))});
  });
  const page = await context.newPage();
  page.on("pageerror", e => errors.push(String(e)));
  async function mobile(n, d, input, failure="", cardType=2) {
    await page.goto("about:blank");
    html=card(n,input);
    const config={ d, failure, cardType };
    // Install each simulated mobile API before any card script executes.
    const wire = JSON.stringify(config);
    html="<script>const cfg="+wire+"; let calls=0; globalThis.AnkiDroidJS=class { async ankiGetCardId(){return {success:true,value:cfg.failure==='changed'?++calls:1}} async ankiGetCardType(){return {success:true,value:cfg.cardType}} async ankiGetCardInterval(){if(cfg.failure==='error')return {success:false}; if(cfg.failure==='slow')await new Promise(r=>setTimeout(r,1400));return {success:true,value:cfg.d}} };</script>"+html;
    await page.goto(base);
    await page.locator("[data-langcloze-front][data-langcloze-ready]").waitFor({state:"visible"});
  }
  const blurred = () => page.locator("#cloze .blurred-rest");
  const actual = async () => (await blurred().allTextContents()).join("");
  const stage = () => page.locator("[data-langcloze-front]").getAttribute("data-langcloze-stage");
  for (const [d, expected, letters] of [
    [0,"limited","gründlichvorbereiten"],[13,"limited","gründlichvorbereiten"],
    [14,"initial","ichründlichufieichtigerüfungorbereiten"],[31,"initial","ichründlichufieichtigerüfungorbereiten"],
    [32,"full","michgründlichaufdiewichtigePrüfungvorbereiten"]
  ]) {
    await mobile(1,d);
    assert.equal(await stage(),expected);
    assert.equal(await actual(),letters);
    assert.equal(await page.locator("#cloze input").count(),0);
    assert.ok(await page.locator("#cloze").innerText().then(x=>x.includes("Other cloze remains visible")));
    assert.equal(await page.locator("#cloze .cloze-anything-other .blurred-rest").count(),0);
    assert.equal(await page.locator("#cloze b").count(),2);
    assert.equal(await page.locator("#cloze i").count(),1);
    assert.equal(await blurred().first().evaluate(el=>getComputedStyle(el).filter),"blur(8px)");
  }
  for(const [text, expected] of [
    ["Ich und sie",""],["Ich <b>lerne</b>","lerne"],["Ich lerne <i>Deutsch</i>","Deutsch"],
    ["Ich lerne <b>Deutsch</b> gern","Deutsch"],["Ich lerne <b>Deutsch</b> gern weiter","Deutschweiter"],
    ["I<b>ch</b> und auf<b>heben</b> <i>gern</i>","aufheben"],
    ["lernen lernen lerne lern","lernenlernen"],["Ich und für",""]
  ]) {
    await mobile(1,8,text);
    assert.equal(await actual(),expected,text);
  }
  // Same-number clozes are counted independently (not one combined word pool).
  await mobile(1,8,"Ich lerne Deutsch)) und ((c1::Wir lesen Bücher");
  assert.equal(await actual(),"DeutschBücher");
  await mobile(1,8,"Ich lerne ::German hint");
  assert.equal(await actual(),"lerne");
  assert.equal((await page.locator(".langcloze-explicit-hint").innerText()).trim(),"German hint");
  // Active diagram code remains masked source rather than being replaced by a revealing SVG.
  await mobile(1,32,'<pre><code class="language-mermaid">graph TD; A[Deutsch] --&gt; B</code></pre>');
  assert.equal(await page.locator("#cloze code[data-langcloze-plain-code]").count(),1);
  assert.ok((await blurred().count())>0);
  assert.equal(await page.locator("#cloze svg").count(),0);
  // Start/end marker boundaries can cross inline elements and preserve their identity.
  await mobile(1,14,"I<b>ch</b> und auf<b>heben</b> <i>gern</i>");
  assert.equal(await actual(),"ufhebenern");
  assert.equal(await page.locator("#cloze b").first().innerText(),"ch");
  const b = page.locator("#cloze b").last();
  assert.equal(await b.locator(".blurred-rest").count(),5);
  await page.locator("#cloze b").last().evaluate(node=>window.retainedBold=node);
  await page.locator("[data-langcloze-hint]").click();
  assert.equal(await actual(),"fhebenrn");
  assert.ok(await b.evaluate(node=>node===window.retainedBold));
  const previous = await blurred().count();
  await blurred().first().click();
  assert.equal(await blurred().count(),previous-1);
  await page.locator("[data-langcloze-hint]").dispatchEvent("keydown",{key:"8",code:"Digit8"});
  await page.waitForFunction(count=>document.querySelectorAll("#cloze .blurred-rest").length<count,previous-1);
  while (await page.locator("[data-langcloze-hint]").isEnabled()) {
    await page.locator("[data-langcloze-hint]").click();
  }
  assert.equal(await blurred().count(),0);

  for(let n=1;n<=5;n++) {
    await mobile(n,32,"Ich <b>lerne</b> <i>Deutsch</i>");
    assert.equal(await actual(),"lerneDeutsch");
    html=card(n,"Ich <b>lerne</b> <i>Deutsch</i>","back");
    await page.goto(base);
    await page.locator("[data-langcloze-back][data-langcloze-ready]").waitFor({state:"visible"});
    assert.equal(await blurred().count(),0);
    assert.equal(await page.locator("#cloze b").innerText(),"lerne");
    assert.equal(await page.locator("#cloze i").innerText(),"Deutsch");
    assert.match(await page.locator("#cloze .current-cloze").allTextContents().then(x=>x.join("")),/Ich lerne Deutsch/);
    assert.equal(await page.locator("#cloze input").count(),0);
    assert.equal(await page.locator("[data-langcloze-hint]").count(),0);
    assert.match(await page.locator("#back").innerText(),/Extra explanation/);
  }
  for(const [failure,type] of [["changed",2],["error",2],["slow",2],["",0],["",3]]) {
    await mobile(1,99,"Ich lerne Deutsch",failure,type);
    assert.equal(await stage(),"limited");
    assert.equal(await actual(),"Deutsch");
  }
  await mobile(1,32,"Ich lerne [(lɛʁnə)] Deutsch");
  assert.equal(await actual(),"lerneDeutsch");
  assert.doesNotMatch(await page.locator("#cloze").innerText(),/lɛʁnə/);
  // Marker aliases and formatting spanning the cloze delimiters themselves.
  html=card(1,"unused").replace("((c1::unused))","<b>((c1::auf</b><i>heben))</i>");
  html="<script>globalThis.AnkiDroidJS=class{async ankiGetCardId(){return {success:true,value:1}} async ankiGetCardType(){return {success:true,value:2}} async ankiGetCardInterval(){return {success:true,value:14}}};</script>"+html;
  await page.goto(base);await page.locator("[data-langcloze-front][data-langcloze-ready]").waitFor();
  assert.equal(await actual(),"ufheben");
  assert.equal(await page.locator("#cloze b").innerText(),"auf");
  assert.equal(await page.locator("#cloze i").innerText(),"heben");
  assert.doesNotMatch(await page.locator("#cloze").innerText(),/\(\(c1::|\)\)/);

  // All existing marker aliases retain identical masking semantics.
  for (const marker of ["|(c1::Ich lerne Deutsch|)", "INSTARTc1::Ich lerne Deutsch::INEND", "INSTARTc1::Ich lerne DeutschINEND"]) {
    html=card(1,"unused").replace("((c1::unused))",marker);
    html="<script>globalThis.AnkiDroidJS=class{async ankiGetCardId(){return {success:true,value:1}} async ankiGetCardType(){return {success:true,value:2}} async ankiGetCardInterval(){return {success:true,value:32}}};</script>"+html;
    await page.goto(base);
    await page.locator("[data-langcloze-front][data-langcloze-ready]").waitFor();
    assert.equal(await actual(),"lerneDeutsch");
  }
  // The actual lifecycle: no visible raw answer while a media request is pending.
  holdAsset=true;
  html=card(1,"Ich lerne Deutsch");
  await page.goto(base,{waitUntil:"domcontentloaded"});
  assert.ok(await page.locator("[data-langcloze-front]").isHidden());
  await page.locator("[data-langcloze-front][data-langcloze-ready]").waitFor({state:"visible"});
  holdAsset=false;
  // Incomplete sync must never expose a raw front, but the full answer is recoverable.
  missingModule=true;
  html=card(1,"Ich lerne Deutsch");
  await page.goto(base);
  assert.ok(await page.locator("[data-langcloze-front]").isHidden());
  html=card(1,"Ich lerne Deutsch","back");
  await page.goto(base);
  await page.locator("[data-langcloze-back][data-langcloze-ready=fallback]").waitFor({state:"visible"});
  assert.match(await page.locator("#cloze").innerText(),/Ich lerne Deutsch/);
  missingModule=false;
  missingCss=true;
  html=card(1,"Ich lerne Deutsch");
  await page.goto(base);
  await page.waitForFunction(()=>document.querySelector("[data-langcloze-status]")?.textContent.includes("Langcloze could not load"));
  assert.ok(await page.locator("[data-langcloze-front]").isHidden());
  missingCss=false;
  // Desktop uses the same already-installed scheduling hook and exact question stamp.
  const desktop=await browser.newContext();
  await desktop.route(base+"/**",async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==="/")return route.fulfill({contentType:"text/html",body:"<!doctype html><body><main id='host'></main><script>window.anki={mutateNextCardStates(key,change){return change({current:{normal:{review:{scheduledDays:key}}}})}};window._showQuestion=html=>{const host=document.getElementById('host');host.innerHTML=html;for(const old of host.querySelectorAll('script')){const fresh=document.createElement('script');for(const attr of old.attributes)fresh.setAttribute(attr.name,attr.value);fresh.textContent=old.textContent;old.replaceWith(fresh)}};</script>"});
    if(path==="/scheduler.js")return route.fulfill({contentType:"text/javascript",body:"export function install(states){"+scheduler+"}"});
    if(!assets.has(path))return route.fulfill({status:404});
    return route.fulfill({contentType:path.endsWith(".js")?"text/javascript":path.endsWith(".css")?"text/css":"text/plain",body:await read(assets.get(path))});
  });
  const desk=await desktop.newPage();
  desk.on("pageerror",e=>errors.push(String(e)));
  await desk.goto(base);
  await desk.evaluate(async()=>{const {install}=await import("/scheduler.js");install({current:{normal:{review:{scheduledDays:0}}}})});
  // The actual reviewer keeps its document across questions: simulate WORD's
  // earlier captured key 8 and legacy ClozeAnything's key L before the new profile.
  const oldFront=await read("note_types/TF/TF_reversed_clozeanything1_01_front.html");
  await desk.evaluate(html=>_showQuestion(html),substitute(oldFront,{Card:"TF_reversed_clozeanything1",reversed:"1",Q:"Old",A:"((c1::old answer))"}));
  await desk.locator("#cloze[data-cloze-anything-initialized]").waitFor();
  await desk.evaluate(async()=>{
    const {initHintReveal}=await import("/_gv_hintReveal.js");
    const e=document.createElement("div");e.id="prior-word";e.textContent="Deutsch";document.getElementById("host").append(e);
    await initHintReveal({content:"#prior-word",mode:"progressive",keyboardKey:"8",excludeWords:[]});
  });
  for(const d of [13,14,31,32]){
    await desk.evaluate(({days,html})=>{anki.mutateNextCardStates(days,()=>{});_showQuestion(html);},{days:d,html:card(1,"Ich lerne Deutsch")});
    await desk.locator("[data-langcloze-front][data-langcloze-ready]").waitFor();
    assert.equal(await desk.locator("[data-langcloze-front]").getAttribute("data-langcloze-stage"),d<14?"limited":d<=31?"initial":"full");
    assert.equal(await desk.locator("#cloze[data-cloze-anything-initialized]").count(),0);
    const oldKeyConsumed=await desk.evaluate(()=>!document.body.dispatchEvent(new KeyboardEvent("keydown",{key:"l",bubbles:true,cancelable:true})));
    assert.equal(oldKeyConsumed,false);
    const before=await desk.locator("#cloze .blurred-rest").count();
    await desk.locator("[data-langcloze-hint]").dispatchEvent("keydown",{key:"8",code:"Digit8"});
    await desk.waitForFunction(count=>document.querySelectorAll("#cloze .blurred-rest").length<count,before);
  }
  assert.deepEqual(errors,[]);
  await desktop.close();
  await context.close();
  console.log("Langcloze runtime: five reversed templates, schedule boundaries, per-occurrence counts, HTML formatting, exclusions, hint/reveal, native back, mobile fallback and desktop question tickets passed.");
} finally {
  await browser.close();
}
