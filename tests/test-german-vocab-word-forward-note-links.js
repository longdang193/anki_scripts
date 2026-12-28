import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { chromium, devices } from "playwright";

const read = file => fs.readFile(new URL(`../${file}`, import.meta.url), "utf8");
const config = JSON.parse(await read("tools/deploy-config.json"));
const assets = new Map(Object.entries({...config.sharedScripts,...config.sharedStyles,...config.sharedData,...config.packages.gv.styles,...config.packages.adaptive_review.scripts}).map(([file,name]) => [`/${name}`,file]));
const source = execFileSync(process.env.PYTHON || "python",["tools/setup_note_types.py","vocab_german_v3","--print-front","WORD"],{encoding:"utf8"});
const fields = {
  word:"runterkommen",word_ipa:"[(IPA)]",meaning:"to calm down",
  de_1:"Nach dem [Streit|nid1768556946873] konnte er erst sp\u00e4t runterkommen.",
  de_2:"Kannst du bitte kurz in die K\u00fcche [runterkommen|nid1234567890122]?",
  de_3:'[Wort|nid1234567890123] [(IPA)] und <a href="https://example.invalid">Link</a>.',
};
function render(values,desktop) {
  let html=source;const section=/{{([#^])(\w+)}}((?:(?!{{[#^]|{{\/)[\s\S])*){{\/\2}}/g;
  while(html.includes("{{/")){const next=html.replace(section,(_,mode,name,body)=>((mode==="#")===Boolean(values[name]))?body:"");assert.notEqual(next,html);html=next;}
  return html.replace(/{{(?:(edit|text|type):)?(\w+)}}/g,(_,filter,name)=>{
    const value=values[name]??"";
    if(desktop&&filter==="edit"&&/^de_[123]$/.test(name))return `<div data-EFDRCfield="${Buffer.from(name).toString("base64")}" class="EFDRC-outline EFDRC-ctrl">${value}</div>`;
    return value;
  });
}
const origin="https://word-forward-links.test";
const browser=await chromium.launch();
try {
  for(const mode of ["desktop-legacy","desktop-adaptive","android-adaptive","ios-legacy"]) {
    const mobile=mode.startsWith("android")||mode.startsWith("ios");
    const context=await browser.newContext(mobile?devices["Pixel 7"]:{viewport:{width:1097,height:600}});
    const page=await context.newPage();const errors=[];page.on("pageerror",error=>errors.push(error.message));
    await page.addInitScript(mode=>{
      if(mode.startsWith("android")) {
        const ok=value=>({success:true,value});globalThis.AnkiDroidJS=class {async ankiGetCardId(){return ok("fixture")}async ankiGetCardType(){return ok(2)}async ankiGetCardInterval(){return ok(24)}ankiSearchCard(query){globalThis.searchQuery=query;}};
      } else if(mode==="desktop-adaptive") {globalThis.anki={mutateNextCardStates(){}};globalThis.gvAdaptiveWordDesktop={read:()=>24};}
    },mode);
    const values=mode.endsWith("legacy")?{...fields,meaning:""}:fields;
    await page.route(origin+"/**",async route=>{
      const path=new URL(route.request().url()).pathname;
      if(assets.has(path))return route.fulfill({contentType:path.endsWith(".js")?"text/javascript":path.endsWith(".css")?"text/css":"text/plain",body:await read(assets.get(path))});
      if(path==="/")return route.fulfill({contentType:"text/html; charset=utf-8",body:`<!DOCTYPE html><html class="${mode.startsWith("ios")?"iphone":""}"><meta name="viewport" content="width=device-width, initial-scale=1"><body class="card nightMode">${render(values,!mobile)}</body>`});
      return route.fulfill({status:404,body:""});
    });
    await page.goto(origin);
    const card=page.locator('[data-gv-adaptive-word][data-direction="forward"]');await card.waitFor();
    await page.waitForFunction(()=>document.querySelector('[data-forward] .hide_context[data-processed-bold]'));
    const visible=card.locator("[data-forward] .gv-context-line");
    assert.deepEqual(await visible.locator("a.noteLink").allTextContents(),["Streit","runterkommen","Wort"],mode+": all displayed sentences render links before highlighting");
    assert.doesNotMatch((await visible.allTextContents()).join(" "),/\|nid\d{13}/);
    assert.equal(await visible.nth(0).locator("b").textContent(),"runterkommen");
    assert.equal(await visible.nth(1).locator("a.noteLink b").textContent(),"runterkommen","target inside a link remains bold");
    assert.equal(await visible.nth(2).locator(".pronunciation-tooltip").count(),1);
    assert.equal(await visible.nth(2).locator('a[href="https://example.invalid"]').count(),1);
    assert.equal(await card.locator('[data-forward] .gv-context-link a.noteLink').count(),0,"hidden duplicate source fields are not decorated");
    if(!mobile){
      const wrapper=visible.first().locator(".EFDRC-ctrl");
      const sameLine=await wrapper.evaluate(el=>{
        const line=el.closest(".gv-context-line");const number=document.createRange(),first=document.createRange();
        number.selectNodeContents(line.firstChild);first.setStart(el.firstChild,0);first.setEnd(el.firstChild,4);
        return Math.abs(number.getBoundingClientRect().top-first.getBoundingClientRect().top)<2;
      });
      assert.equal(sameLine,true,"the native edit add-on wrapper must not force a separate number line");
      await wrapper.evaluate(el=>{el.setAttribute("contenteditable","true");el.focus()});
      assert.equal(await wrapper.evaluate(el=>getComputedStyle(el).display),"block","active editing retains the original block layout");
      await wrapper.evaluate(el=>el.blur());
      assert.equal(await wrapper.evaluate(el=>getComputedStyle(el).display),"inline","review layout restored after editing");
    }
    const link=visible.first().locator("a.noteLink");
    const href=mode.startsWith("android")?"javascript:window.jsAPI.ankiSearchCard('nid:1768556946873')":mode.startsWith("ios")?"anki://x-callback-url/search?query=nid%3a1768556946873":"https://ankiuser.net/edit/1768556946873";
    assert.equal(await link.getAttribute("href"),href);
    if(mode.startsWith("android")){await link.click();await page.waitForFunction(()=>globalThis.searchQuery==="nid:1768556946873");}
    await page.evaluate(()=>document.querySelector('[data-gv-adaptive-word]').dispatchEvent(new Event('gv-forward-ready')));
    assert.equal(await visible.locator("a.noteLink").count(),3,"repeated readiness cannot duplicate links");
    assert.deepEqual(errors,[]);await context.close();
  }
}finally{await browser.close();}
console.log("WORD forward links render on legacy, adaptive desktop/mobile and iOS, preserving targets and annotations");
