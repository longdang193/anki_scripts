import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";

// Test the streaming event reducer separately from the optional WASM model.
// Feed the exact event shapes used by the pinned TinyASR web demo.
const messages = [];
const context = vm.createContext({
  TextDecoder, TextEncoder, self: { postMessage: m => messages.push(m) }
});
vm.runInContext(await fs.readFile(new URL("../src/langclozeVoiceWorker.js", import.meta.url), "utf8"), context);
vm.runInContext('readString = value => value; sessionId = 42;', context);
function send(events) {
  context.events = JSON.stringify(events);
  vm.runInContext("consume(events); preview()", context);
}
const w = (text, join = false) => ({ text, join });
const partial = (open, tail) => ({ type: "partial", open, tail });
send([partial([w("Ein")], [w("Vor")])]);
assert.equal(messages.at(-1).transcript, "Ein Vor");
send([partial([w("Ein")], [w("Vor")])]);
assert.equal(messages.length, 1, "identical preview is not emitted again");
send([partial([w("Ein")], [w("Vorteil")])]);
assert.equal(messages.at(-1).transcript, "Ein Vorteil");
send([{ type: "commit", words: [w("Ein"), w("Vorteil")] }, partial([w("ist")], [w("gut")])]);
assert.equal(messages.at(-1).transcript, "Ein Vorteil ist gut");
send([{ type: "replace", words: [w("Das"), w("ist"), w("gut"), w(".", true)] }]);
assert.equal(messages.at(-1).transcript, "Das ist gut.");
assert.equal(messages.at(-1).id, 42);
assert.equal(vm.runInContext("renderWords(words)", context), "Das ist gut.");
send([partial([], [{text: null}])]);
assert.equal(messages.at(-1).transcript, "Das ist gut.", "malformed advisory data ignored");
vm.runInContext("dropSession(); sessionId = 44", context);
send([partial([w("Ein")], [w("Vor")])]);
assert.equal(messages.at(-1).transcript, "Ein Vor");
assert.equal(messages.at(-1).id, 44);
assert.equal(vm.runInContext("renderWords(words)", context), "", "uncommitted preview cannot enter final transcript");
// Retry must free the active session without finalizing, reset every bit of
// recognition history, and make the next final transcript session-local.
context.freed = [];
vm.runInContext(
  'x={tinyasr_session_free:value=>freed.push(value),tinyasr_session_finish:()=>{throw Error("unexpected finalization")}};' +
  'model=1;session=9;sessionId=44;samples=960000;createSession=()=>10;', context);
send([{type:"commit",words:[w("old transcript")]},partial([w("unfinished")],[w("old tail")])]);
const beforeRestart=messages.length;
context.self.onmessage({data:{type:"restart",id:45}});
assert.equal(messages.length,beforeRestart+1);
assert.equal(messages.at(-1).type,"started");
assert.equal(messages.at(-1).id,45);
assert.deepEqual(context.freed,[9]);
assert.equal(vm.runInContext('JSON.stringify({session,sessionId,samples,words,openWords,tail,lastPreview})',context),
  '{"session":10,"sessionId":45,"samples":0,"words":[],"openWords":[],"tail":[],"lastPreview":""}');
send([partial([w("new transcript")],[])]);
assert.equal(messages.at(-1).id,45);
assert.equal(messages.at(-1).transcript,"new transcript");
vm.runInContext('x.tinyasr_session_finish=()=>JSON.stringify([{type:"replace",words:[{text:"fresh answer"}]}])',context);
context.self.onmessage({data:{type:"stop",id:46}});
assert.equal(messages.at(-1).type,"final");
assert.equal(messages.at(-1).transcript,"fresh answer");
assert.deepEqual(context.freed,[9,10]);

// Run the actual inline resampler (not a duplicate) in an isolated worklet
// fixture. Partially buffered PCM and interpolation history are discarded;
// samples arriving while paused cannot enter the fresh capture.
const revealModule=await fs.readFile(new URL("../src/langclozeVoiceReveal.js",import.meta.url),"utf8");
const workletSource=revealModule.match(/const WORKLET = `([\s\S]*?)`;/)?.[1];
assert(workletSource);
let Mic;
const workletMessages=[];
const workletContext=vm.createContext({
  sampleRate:48000,
  AudioWorkletProcessor:class{constructor(){this.port={postMessage:data=>workletMessages.push(data)}}},
  registerProcessor(name,implementation){assert.equal(name,"langcloze-mic");Mic=implementation;},
});
vm.runInContext(workletSource,workletContext);
const mic=new Mic();
mic.process([[new Float32Array(128).fill(.8)]]);
assert.equal(mic.count,0,"model/permission setup does not accumulate microphone PCM");
mic.port.onmessage({data:"resume"});
mic.process([[new Float32Array(128).fill(.8)]]);
assert(mic.count>0 && mic.p>.5,"old capture is partially buffered");
mic.port.onmessage({data:"discard"});
assert.equal(workletMessages.at(-1),"discarded");
assert.equal(mic.count,0);
assert(mic.o.every(value=>value===0) && mic.filtered.every(value=>value===0),"Retry clears scratch PCM");
assert.deepEqual([mic.t,mic.p,mic.q],[0,0,0]);
mic.process([[new Float32Array(128).fill(.8)]]);
assert.equal(mic.count,0,"paused worklet accepts no PCM");
mic.port.onmessage({data:"resume"});
mic.process([[new Float32Array(128).fill(.3)]]);
mic.port.onmessage({data:"flush"});
const freshChunk=workletMessages.at(-2);
assert(freshChunk.length>0);
assert(Array.from(freshChunk).every(sample=>sample>0 && sample<=.301),"only fresh samples after retry");
assert.equal(workletMessages.at(-1),"flushed");

// The WASM scratch buffer is bounded to one allocation per active session.
// Verify short chunks, WASM memory growth and Retry release with the actual
// message dispatcher; empty event arrays must not rebuild the transcript.
vm.runInContext(`
  const allocated=[],released=[],pushed=[];
  const oldPreview=preview; let previewCalls=0;
  preview=()=>{previewCalls++;oldPreview()};
  memory={buffer:new ArrayBuffer(70000)};
  session=20;sessionId=47;model=1;
  createSession=()=>21;
  let eventQueue=['[]','[{"type":"partial","open":[{"text":"neu"}],"tail":[]}]','[]'];
  x={
    tinyasr_alloc:size=>{allocated.push(size);return 64},
    tinyasr_dealloc:(ptr,size)=>released.push([ptr,size]),
    tinyasr_session_free:()=>{},
    tinyasr_session_push:(id,ptr,len)=>{
      pushed.push([id,ptr,...new Float32Array(memory.buffer,ptr,len)]);
      return eventQueue.shift() ?? '[]';
    },
    tinyasr_session_finish:()=>JSON.stringify([{type:"replace",words:[{text:"answer"}]}]),
  };
  self.onmessage({data:{type:"audio",chunk:new Float32Array([1,2,3])}});
  self.onmessage({data:{type:"audio",chunk:new Float32Array([4])}});
  memory.buffer=new ArrayBuffer(90000);
  self.onmessage({data:{type:"audio",chunk:new Float32Array([5,6])}});
`,context);
assert.equal(vm.runInContext("previewCalls",context),1,"empty events do not assemble a transcript");
assert.equal(vm.runInContext("allocated.length",context),1);
assert.equal(vm.runInContext("released.length",context),0);
assert.deepEqual(JSON.parse(vm.runInContext("JSON.stringify(pushed)",context)),
  [[20,64,1,2,3],[20,64,4],[20,64,5,6]]);
context.self.onmessage({data:{type:"restart",id:48}});
assert.deepEqual(JSON.parse(vm.runInContext("JSON.stringify(released)",context)),[[64,65536]]);
vm.runInContext('self.onmessage({data:{type:"audio",chunk:new Float32Array([7])}})',context);
assert.equal(vm.runInContext("allocated.length",context),2);
context.self.onmessage({data:{type:"stop",id:49}});
assert.equal(messages.at(-1).transcript,"answer");
assert.equal(vm.runInContext("pcmPointer",context),0);
assert.deepEqual(JSON.parse(vm.runInContext("JSON.stringify(released)",context)),[[64,65536],[64,65536]]);

// Reference calculation of the previous floating-point resampler. Compare
// chunk boundaries and exact PCM, including fractional and upsampled rates,
// varying render quanta, a large quantum and a discard mid-buffer.
function referenceMic(rate) {
  let r=rate/16000,t=0,p=0,q=0,o=[],chunks=[];
  return {
    process(c) {
      const n=c.length,x=new Float32Array(n);
      for(let j=0;j<n;j++) {
        const a=j>0?c[j-1]:p,b=c[j],d=j+1<n?c[j+1]:c[j];
        x[j]=r>=2?(a+b+d)/3:b;
      }
      while(t<n-1) {
        const k=Math.floor(t),f=t-k,a=k<0?q:x[k];
        o.push(a+(x[k+1]-a)*f);t+=r;
      }
      t-=n;p=c[n-1];q=x[n-1];
      if(o.length>=1600)this.flush();
    },
    flush(){if(o.length){chunks.push(Array.from(Float32Array.from(o)));o=[];}},
    discard(){t=0;p=0;q=0;o=[];},
    chunks,
  };
}
for(const rate of [8000,16000,22050,44100,48000,96000]) {
  const actual=[];
  workletContext.sampleRate=rate;
  workletMessages.length=0;
  const optimized=new Mic(),reference=referenceMic(rate);
  optimized.port.onmessage({data:"resume"});
  let seed=rate;
  function feed(size) {
    const frame=new Float32Array(size);
    for(let i=0;i<frame.length;i++) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      frame[i]=seed/0x80000000-1;
    }
    optimized.process([[frame]]);reference.process(frame);
  }
  for(const size of [64,128,256,7,128,1024,64,8192,128])feed(size);
  optimized.port.onmessage({data:"discard"});reference.discard();
  optimized.port.onmessage({data:"resume"});
  for(const size of [128,128,64,2048,5,128,8192,256,128])feed(size);
  optimized.port.onmessage({data:"flush"});reference.flush();
  for(const chunk of workletMessages)if(typeof chunk!=="string")actual.push(Array.from(chunk));
  assert.deepEqual(actual,reference.chunks,"PCM differs at sample rate "+rate);
}
console.log("Langcloze worker: session-local scratch, sparse preview updates, final-only recognition, retry reset and six exact resampler differentials passed.");
