import assert from "node:assert/strict";
import fs from "node:fs";
import { readReviewContext, resolveReviewStage } from "../src/adaptiveReview.js";

// A third layout can use the same package without using either card renderer.
const stages = [[7, "recognition"], [21, "production"], [90, "recall"]];
for (const [days, stage] of [[null,"intro"], [-1,"intro"], [6,"intro"], [7,"recognition"], [20,"recognition"], [21,"production"], [89,"production"], [90,"recall"]]) {
  assert.equal(resolveReviewStage(days, "intro", stages), stage);
}
const config = JSON.parse(fs.readFileSync(new URL("../tools/deploy-config.json", import.meta.url), "utf8"));
assert.equal(config.packages.adaptive_review.scripts["src/adaptiveReview.js"], "_adaptiveReview.js");
for (const packageName of ["gv", "langcloze"]) assert.ok(config.packageDependencies[packageName].includes("adaptive_review"));
const root = { isConnected:true };
const ok = value => ({success:true,value});
const savedNavigator = Object.getOwnPropertyDescriptor(globalThis,"navigator");
const savedTimer = globalThis.setTimeout;
try {
  Object.defineProperty(globalThis,"navigator",{ configurable:true,value:{userAgent:"Desktop"} });
  // Missing bridge is remembered across distinct callers, not the card's data.
  await readReviewContext(root,{timeoutMs:30});
  // A short-budget caller must not poison the reviewer's full lookup.
  let lateReads = 0;
  savedTimer(() => {
    globalThis.anki={mutateNextCardStates(){}};
    globalThis.gvAdaptiveWordDesktop={read:()=>{lateReads++;return 60;}};
  },50);
  assert.equal((await readReviewContext(root)).days,60);
  assert.equal(lateReads,1);
  delete globalThis.anki;delete globalThis.gvAdaptiveWordDesktop;
  await readReviewContext(root);
  let timers=0;
  globalThis.setTimeout=(...args)=>{timers++;return savedTimer(...args);};
  assert.equal(await readReviewContext({isConnected:true},{timeoutMs:30}),null);
  assert.equal(timers,0,"warm missing bridge must not poll again");
  globalThis.setTimeout=savedTimer;
  let reads=0;
  globalThis.anki={mutateNextCardStates(){}};
  globalThis.gvAdaptiveWordDesktop={read:question=>{reads++;return Promise.resolve(question.days);}};
  assert.deepEqual(await readReviewContext({...root,days:59}),{source:"desktop",reviewType:null,days:59,reps:null});
  assert.deepEqual(await readReviewContext({...root,days:60}),{source:"desktop",reviewType:null,days:60,reps:null});
  assert.deepEqual(await readReviewContext({...root,days:null}),{source:"desktop",reviewType:null,days:null,reps:null});
  assert.equal(reads,3,"terminal null and independent ticket reads must each be consumed only once");
  delete globalThis.anki;delete globalThis.gvAdaptiveWordDesktop;

  let repCalls=0, type=2, days=14, changed=false, cardCalls=0;
  globalThis.AnkiDroidJS=class{
    async ankiGetCardId(){return ok(changed?++cardCalls:123);}
    async ankiGetCardType(){return ok(type);}
    async ankiGetCardInterval(){return ok(days);}
    async ankiGetCardReps(){repCalls++;return ok(8);}
  };
  const describe = ({source,reviewType,days,reps})=>[source,reviewType,days,reps];
  assert.deepEqual(describe(await readReviewContext(root)),["android",2,14,null]);
  assert.equal(repCalls,0,"WORD-like callers require no repetition API");
  const repetitionsFor = interval=>interval<14;
  assert.deepEqual(describe(await readReviewContext(root,{repetitionsFor})),["android",2,14,null]);
  days=13;
  assert.deepEqual(describe(await readReviewContext(root,{repetitionsFor})),["android",2,13,8]);
  assert.equal(repCalls,1);
  for (const cardType of [0,1,3]){
    type=cardType;days=99;
    assert.deepEqual(describe(await readReviewContext(root)),["android",cardType,0,null]);
  }
  type=2;changed=true;
  assert.equal(await readReviewContext(root),null,"identity change must discard native data");
  delete globalThis.AnkiDroidJS;

  // Cold native injection and late completion after navigation.
  Object.defineProperty(globalThis,"navigator",{configurable:true,value:{userAgent:"Android"}});
  const mobile = readReviewContext(root,{timeoutMs:250});
  savedTimer(()=>{globalThis.AnkiDroidJS=class{
    async ankiGetCardId(){return ok(5);}
    async ankiGetCardType(){return ok(2);}
    async ankiGetCardInterval(){return ok(60);}
  };},40);
  assert.deepEqual(describe(await mobile),["android",2,60,null]);
  let release, entered, laterCalls=0;
  const started = new Promise(resolve=>{entered=resolve;});
  globalThis.AnkiDroidJS=class{
    async ankiGetCardId(){entered();return new Promise(resolve=>{release=resolve;});}
    async ankiGetCardType(){laterCalls++;return ok(2);}
    async ankiGetCardInterval(){laterCalls++;return ok(60);}
  };
  const detached={isConnected:true};
  const pending=readReviewContext(detached,{timeoutMs:200});
  await started;detached.isConnected=false;release(ok(5));
  assert.equal(await pending,null);
  assert.equal(laterCalls,0,"obsolete questions must not start more native calls");
} finally {
  globalThis.setTimeout=savedTimer;
  delete globalThis.anki;delete globalThis.gvAdaptiveWordDesktop;delete globalThis.AnkiDroidJS;
  if(savedNavigator) Object.defineProperty(globalThis,"navigator",savedNavigator);
  else delete globalThis.navigator;
}
console.log("Adaptive review package: independent layout policies, shared bridge, optional repetitions, late injection and stale-question protection passed");
