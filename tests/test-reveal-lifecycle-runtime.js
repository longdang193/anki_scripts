import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { chromium } from "playwright";

const assets = new Map(await Promise.all([
  ["/_gv_hintReveal.js", "../src/hintReveal.js"],
  ["/_blurReveal.js", "../src/blurReveal.js"],
  ["/_domUtils.js", "../src/domUtils.js"],
].map(async ([name, file]) => [name, await fs.readFile(new URL(file, import.meta.url), "utf8")])));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.route("https://reveal-lifecycle.test/**", route => {
    const name = new URL(route.request().url()).pathname;
    if (assets.has(name)) return route.fulfill({ contentType: "text/javascript", body: assets.get(name) });
    return route.fulfill({contentType:"text/html",body:"<!doctype html><body></body>"});
  });
  await page.goto("https://reveal-lifecycle.test/");
  const result = await page.evaluate(async () => {
    const { loadExcludeWords, clearExcludeWordsCache, initBlurReveal, initPhraseHiding, initWordByWordBlur } = await import("/_blurReveal.js");
    const { initHintReveal } = await import("/_gv_hintReveal.js");
    const drain = () => new Promise(resolve => setTimeout(resolve, 0));
    const key = () => document.body.dispatchEvent(new KeyboardEvent("keydown", {key:"8", bubbles:true, cancelable:true}));
    const count = selector => document.querySelectorAll(selector+" .blurred-rest").length;
    const response = words => ({ok:true,text:async()=>words});
    let calls=0;
    globalThis.fetch=async()=> ++calls===1 ? {ok:false} : response("custom\nword");
    const [fallback1,fallback2] = await Promise.all([loadExcludeWords("retry"),loadExcludeWords("retry")]);
    const recovered = await loadExcludeWords("retry");
    await loadExcludeWords("retry");
    const cache = {calls,fallback:[...fallback1],shared:fallback1===fallback2,recovered:[...recovered]};
    clearExcludeWordsCache();
    let rejectOld;
    globalThis.fetch=()=>new Promise((_resolve,reject)=>{rejectOld=reject;});
    const oldRequest=loadExcludeWords("replacement");
    clearExcludeWordsCache();
    let replacementCalls=0;
    globalThis.fetch=async()=>{replacementCalls++;return response("replacement");};
    await loadExcludeWords("replacement");rejectOld(new Error("old request"));await oldRequest;
    await loadExcludeWords("replacement");
    // An old exclusion load completes after the question is replaced. Its
    // renderer must not mutate the replacement or take over shortcut 8.
    let release;
    globalThis.fetch=()=>new Promise(resolve=>{release=resolve;});
    document.body.innerHTML='<div id="old">old word</div><button id="hint"></button>';
    const late=initBlurReveal({container:"#old",button:"#hint",keyboardKey:"8",excludeWordsFile:"slow-blur"});
    await drain();
    document.body.innerHTML='<div id="new">fresh</div><button id="hint"></button>';
    const current=await initBlurReveal({container:"#new",button:"#hint",keyboardKey:"8",excludeWords:[]});
    const before=count("#new");release(response(""));await late;key();await drain();
    const staleBlur={before,after:count("#new")};current();
    // Older cleanup must not remove the listener installed on the same button.
    document.body.innerHTML='<div id="same">fresh</div><button id="hint"></button>';
    const dispose1=await initBlurReveal({container:"#same",button:"#hint",keyboardKey:"8",excludeWords:[]});
    key(); // zero-delay click is queued for the first owner
    const dispose2=await initBlurReveal({container:"#same",button:"#hint",keyboardKey:"8",excludeWords:[]});
    await drain();const afterHandoff=count("#same");dispose1();key();await drain();const afterNew=count("#same");dispose2();
    // Phrase initializers must retain captured element identities across the fetch.
    document.body.innerHTML='<div id="hide">stale</div><div id="example">stale phrase</div><button id="hint"></button>';
    globalThis.fetch=()=>new Promise(resolve=>{release=resolve;});
    const latePhrase=initPhraseHiding({hideFieldSelector:"#hide",exampleSelectors:["#example"],button:"#hint",keyboardKey:"8",excludeWordsFile:"slow-phrase"});
    await drain();document.body.innerHTML='<div id="hide">fresh</div><div id="example"><b>stale phrase</b></div><button id="hint"></button>';
    release(response(""));await latePhrase;const stalePhrase=document.querySelector("#example").innerHTML;
    // Partial retention of a prior card must not attach old progressive hints to the next button.
    globalThis.fetch=()=>new Promise(resolve=>{release=resolve;});
    document.body.innerHTML='<div id="retained">stale</div><div id="old">old word</div><button id="hint"></button>';
    const lateHint=initHintReveal({content:["#retained","#old"],mode:"progressive",button:"#hint",keyboardKey:"8",excludeWords:{source:"file",filePath:"slow-hint"}});
    await drain();document.querySelector("#old").outerHTML='<div id="new">fresh</div>';document.querySelector("#hint").outerHTML='<button id="hint"></button>';
    const newHint=await initHintReveal({content:["#new","#new"],mode:"progressive",button:"#hint",keyboardKey:"8",excludeWords:[]});
    const wrappers=document.querySelectorAll("#new .exp-word").length;
    release(response(""));await lateHint;key();await drain();
    const staleHint={retained:count("#retained"),new:count("#new"),wrappers};newHint();
    // Same DOM, different pending requests: the newer initialization wins.
    document.body.innerHTML='<div id="same">fresh</div><button id="hint"></button>';
    globalThis.fetch=()=>new Promise(resolve=>{release=resolve;});
    const pendingBlur=initBlurReveal({container:"#same",button:"#hint",keyboardKey:"8",excludeWordsFile:"same-blur"});
    await drain();const newerBlur=await initBlurReveal({container:"#same",button:"#hint",keyboardKey:"8",excludeWords:[]});
    document.querySelector("#hint").click();release(response(""));await pendingBlur;
    const sameBlur=count("#same");newerBlur();
    document.body.innerHTML='<div id="same">fresh word</div><button id="hint"></button>';
    globalThis.fetch=()=>new Promise(resolve=>{release=resolve;});
    const pendingHint=initHintReveal({content:"#same",hideTargetValues:["word"],mode:"progressive",button:"#hint",keyboardKey:"8",excludeWords:{source:"file",filePath:"same-hint"}});
    await drain();const newerHint=await initHintReveal({content:"#same",hideTargetValues:["fresh"],mode:"progressive",button:"#hint",keyboardKey:"8",excludeWords:[]});
    release(response(""));await pendingHint;document.querySelector("#hint").click();
    const sameHint=[count("#same"),document.querySelectorAll("#same .exp-word").length];newerHint();
    // Both independent speaking modes can still share one button.
    document.body.innerHTML='<div id="hide">phrase</div><div id="example">phrase</div><div id="word">fresh</div><button id="hint"></button>';
    const phrase=await initPhraseHiding({hideFieldSelector:"#hide",exampleSelectors:["#example"],button:"#hint",keyboardKey:"8",excludeWords:[]});
    const word=await initWordByWordBlur({container:"#word",button:"#hint",keyboardKey:"8",excludeWords:[]});
    document.querySelector("#hint").click();const combined=[count("#example"),count("#word")];phrase();word();
    document.body.innerHTML='<div id="hide">absent</div><div id="example"><b>untouched</b></div><button id="hint"></button>';
    const child=document.querySelector("#example b");
    const unmatched=await initPhraseHiding({hideFieldSelector:"#hide",exampleSelectors:["#example"],button:"#hint",keyboardKey:"8",excludeWords:[]});
    const noMatchRetained=child===document.querySelector("#example b");unmatched();
    // Detached owners must not consume a later card's key if it doesn't use hints.
    document.body.innerHTML='<div id="last">fresh</div><button id="hint"></button>';
    const last=await initHintReveal({content:"#last",mode:"progressive",button:"#hint",keyboardKey:"8",excludeWords:[]});
    document.body.innerHTML='<div>new card</div>';
    const shortcutNotConsumed=key();last();
    return {cache,replacementCalls,staleBlur,afterHandoff,afterNew,stalePhrase,staleHint,sameBlur,sameHint,combined,noMatchRetained,shortcutNotConsumed};
  });
  assert.deepEqual(result,{
    cache:{calls:2,fallback:["ich","er","sie"],shared:true,recovered:["custom","word"]},replacementCalls:1,
    staleBlur:{before:5,after:4},afterHandoff:5,afterNew:4,stalePhrase:"<b>stale phrase</b>",
    staleHint:{retained:0,new:4,wrappers:1},sameBlur:4,sameHint:[4,2],combined:[5,4],noMatchRetained:true,shortcutNotConsumed:true,
  });
} finally { await browser.close(); }
console.log("Reveal lifecycle, transient media cache and ownership regression tests passed");
