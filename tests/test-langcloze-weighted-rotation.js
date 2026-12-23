import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";
// Exercise deployed module paths, not a duplicate implementation.
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"langcloze-weighted-"));
try {
  for(const name of ["langclozeWeightedRotation.js","langclozeRotation.js"])
    fs.copyFileSync(new URL("../src/"+name,import.meta.url),path.join(dir,"_"+name));
  fs.writeFileSync(path.join(dir,"package.json"),'{"type":"module"}');
  const {createWeightedRotation,ratingWordId}=await import(pathToFileURL(path.join(dir,"_langclozeWeightedRotation.js")));
  const {limitedWords}=await import(pathToFileURL(path.join(dir,"_langclozeRotation.js")));
  const key="0123456789abcdef", otherKey="1123456789abcdef";
  const words=n=>Array.from({length:n},(_,i)=>({text:"Wort"+i,total:5,ratingId:ratingWordId("t0:0",i)}));
  assert.notEqual(ratingWordId("t0:0",0),ratingWordId("t0:0",1));
  assert.notEqual(ratingWordId("t0:0",0),ratingWordId("m0:0",0));
  assert.equal(createWeightedRotation("foreign",key,0,90),null);
  assert.equal(createWeightedRotation(null,key,0,5),null);
  assert.equal(createWeightedRotation("1.0123456789abcdef.1.a:1,a:2",key,0,90),null);
  const reset=createWeightedRotation("1.0123456789abcdef.4.a:4",otherKey,0,80);
  assert.equal(reset.round,0);
  for(let n=1;n<=16;n++){
    const list=words(n), trace=[];let prior=null;
    for(let i=0;i<4*n;i++){
      const model=createWeightedRotation(prior,key,0,80);assert.equal(model.round,i);
      const selected=[...model.choose(list,new Map())];assert.equal(selected.length,n>=6?3:n>=3?2:1);
      const ids=selected.map(w=>w.ratingId);trace.push(ids);
      const data=model.candidates(ids);assert.ok(data);
      for(const value of Object.values(data))assert.ok(Buffer.byteLength(JSON.stringify({lcw:value,sentinel:9}))<=100);
      prior=selected.includes(list[0])?data.hard:data.good;
    }
    const window=n>=3?n:n*2;
    for(let start=0;start+window<=trace.length;start++) assert.equal(new Set(trace.slice(start,start+window).flat()).size,n,`coverage ${n}/${start}`);
  }
  // Three slots: two ranked coverage positions and one optional weak
  // position. An already reserved weak word cannot consume a second slot.
  const six=words(6), first=six[0], last=six[5];
  const priorSix=`1.${key}.0.${first.ratingId}:4,${last.ratingId}:3`;
  const sixModel=createWeightedRotation(priorSix,key,0,80);
  assert.deepEqual([...sixModel.choose(six,new Map())],[six[0],six[1],six[5]]);
  const nextSix=createWeightedRotation(sixModel.candidates([first.ratingId,six[1].ratingId,last.ratingId]).hard,key,0,80);
  assert.deepEqual([...nextSix.choose(six,new Map())],[six[1],six[2],six[3]]);
  const list=words(5),baseline=Array(5).fill(0),weighted=Array(5).fill(0);let prior=null;
  for(let i=0;i<30;i++){
    for(const word of limitedWords(list,i))baseline[list.indexOf(word)]++;
    const model=createWeightedRotation(prior,key,0,80);const selected=[...model.choose(list,new Map())];
    for(const word of selected)weighted[list.indexOf(word)]++;
    const candidates=model.candidates(selected.map(word=>word.ratingId));prior=selected.includes(list[0])?candidates.hard:candidates.good;
  }
  assert.deepEqual(baseline,[12,12,12,12,12]);assert.deepEqual(weighted,[21,12,9,9,9]);
  assert.equal(createWeightedRotation(null,key,0,22),null,"not enough space for priority data must fall back");
  // An older synchronized rotation asset must not break the new weighted
  // module at import time. It keeps the legacy threshold until media sync.
  const legacy=path.join(dir,"legacy");fs.mkdirSync(legacy);
  fs.copyFileSync(path.join(dir,"_langclozeWeightedRotation.js"),path.join(legacy,"_langclozeWeightedRotation.js"));
  const source=fs.readFileSync(path.join(dir,"_langclozeRotation.js"),"utf8");
  fs.writeFileSync(path.join(legacy,"_langclozeRotation.js"),source.replace("export function limitedWordCount","function limitedWordCount").replace("eligibleCount >= 3","eligibleCount >= 4"));
  const oldMedia=await import(pathToFileURL(path.join(legacy,"_langclozeWeightedRotation.js")));
  assert.equal(oldMedia.createWeightedRotation(null,key,0,80).choose(words(3),new Map()).size,1);
  // The immediately preceding shared helper supports up to two gaps; new
  // weighted media must honor it until the updated rotation media syncs.
  const previous=path.join(dir,"previous");fs.mkdirSync(previous);
  fs.copyFileSync(path.join(dir,"_langclozeWeightedRotation.js"),path.join(previous,"_langclozeWeightedRotation.js"));
  fs.writeFileSync(path.join(previous,"_langclozeRotation.js"),source.replace("eligibleCount >= 6 ? 3 : ",""));
  const previousMedia=await import(pathToFileURL(path.join(previous,"_langclozeWeightedRotation.js")));
  assert.equal(previousMedia.createWeightedRotation(null,key,0,80).choose(words(6),new Map()).size,2);
  console.log("Coverage and rating simulation:",JSON.stringify({baseline,weighted,bytes:Buffer.byteLength(JSON.stringify({lcw:prior,sentinel:9}))}));
} finally {fs.rmSync(dir,{recursive:true,force:true});}
