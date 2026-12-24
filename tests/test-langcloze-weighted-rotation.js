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
  function priorityIds(value) {
    return value.split(".").at(-1).split(",").filter(pair=>pair && !pair.startsWith("00:")).map(pair=>pair.split(":")[0]);
  }
  function simulate(list, rounds, ratingFor, seed=0, budget=80, initial=null) {
    let prior=initial;
    const trace=[], counts=Array(list.length).fill(0);
    for(let i=0;i<rounds;i++){
      const model=createWeightedRotation(prior,key,seed,budget);
      assert.equal(model.round,seed+i);
      const selected=[...model.choose(list,new Map())];
      const count=list.length>=6?3:list.length>=3?2:1;
      assert.equal(selected.length,count);
      const ids=selected.map(w=>w.ratingId);
      trace.push(ids);
      for(const w of selected)counts[list.indexOf(w)]++;
      const data=model.candidates(ids);assert.ok(data);
      for(const value of Object.values(data)) {
        assert.ok(Buffer.byteLength(JSON.stringify({lcw:value,sentinel:9}))<=100);
        assert.ok(priorityIds(value).length<=3);
      }
      prior=data[ratingFor(selected,i)];
    }
    return {trace,counts,prior};
  }
  for(let n=1;n<=32;n++){
    const list=words(n), count=n>=6?3:n>=3?2:1;
    // Without differential weakness, weighted mode MUST be exactly ordinary
    // rotation, including two-word clozes and three-slot clozes.
    for(const seed of [0,1,7,20600]){
      for(const grade of ["good","easy"]){
        const result=simulate(list,3*n,()=>grade,seed);
        for(let i=0;i<result.trace.length;i++){
          assert.deepEqual(result.trace[i],[...limitedWords(list,seed+i)].map(w=>w.ratingId),`neutral n=${n}/${seed}/${i}`);
        }
      }
    }
    const result=simulate(list,8*n,(selected,i)=>selected.includes(list[0])?"hard":i%3===0?"again":"good");
    const sweep=Math.ceil(n/count);
    // Any 3-sweep-minus-one consecutive rounds contain one unmodified
    // sweep, even with arbitrary feedback or saturation.
    const window=3*sweep-1;
    for(let start=0;start+window<=result.trace.length;start++) {
      assert.equal(new Set(result.trace.slice(start,start+window).flat()).size,n,`coverage ${n}/${start}`);
    }
  }
  // Stronger evidence may replace only the last slot of a ranked group.
  // Already selected words and equal evidence do not displace coverage.
  const six=words(6), first=six[0], last=six[5];
  const priorSix=`1.${key}.0.00:3,${first.ratingId}:4,${last.ratingId}:3`;
  const sixModel=createWeightedRotation(priorSix,key,0,80);
  assert.deepEqual([...sixModel.choose(six,new Map())],[six[0],six[1],six[5]]);
  const equalModel=createWeightedRotation(`1.${key}.0.00:3,${six[2].ratingId}:3,${last.ratingId}:3`,key,0,80);
  assert.deepEqual([...equalModel.choose(six,new Map())],six.slice(0,3));
  const coverageModel=createWeightedRotation(`1.${key}.2.00:3,${last.ratingId}:4`,key,2,80);
  assert.deepEqual([...coverageModel.choose(six,new Map())],six.slice(0,3));
  // Uniform Hard or Again is not evidence that an arbitrary first word is
  // worse. Initial evidence fades; a complete neutral tail is balanced.
  const list=words(12), baseline=list.map(()=>36);
  const uniform=simulate(list,144,()=>"hard");
  assert.ok(Math.max(...uniform.counts)-Math.min(...uniform.counts)<=4,JSON.stringify(uniform.counts));
  assert.equal(priorityIds(uniform.prior).length,0);
  for(const grade of ["hard","again"]){
    const uniformLong=simulate(list,144,()=>grade);
    const tail=uniformLong.trace.slice(-48).flat();
    for(const word of list)assert.equal(tail.filter(id=>id===word.ratingId).length,12);
  }
  // A genuinely harder synthetic target is still practiced more often;
  // the other occurrences remain covered. This is group-level feedback.
  const target=simulate(list,144,selected=>selected.includes(list[0])?"hard":"good");
  assert.ok(target.counts[0]>baseline[0],JSON.stringify(target.counts));
  assert.ok(target.counts.every(n=>n>0));
  const recovery=simulate(list,144,()=> "good",144,80,target.prior);
  assert.equal(priorityIds(recovery.prior).length,0);
  // Old v1 payloads retain history/cursor and are migrated through the same
  // old native bridge grammar; legacy hashes remain valid.
  const legacyState=createWeightedRotation(`1.${key}.2.${list[0].ratingId}:4`,key,0,80);
  assert.equal(legacyState.round,2);
  assert.ok(legacyState.candidates([list[1].ratingId]).hard.includes("00:2"));
  // Marker cannot collide with canonical hash IDs or be submitted as a word.
  assert.equal(createWeightedRotation(null,key,0,80).candidates(["00"]),null);
  const prior=target.prior;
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
  console.log("Coverage and rating simulation:",JSON.stringify({baseline,uniformHard:uniform.counts,hardTarget:target.counts,bytes:Buffer.byteLength(JSON.stringify({lcw:prior,sentinel:9}))}));
} finally {fs.rmSync(dir,{recursive:true,force:true});}
