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
assert(mic.o.length>0 && mic.p>.5,"old capture is partially buffered");
mic.port.onmessage({data:"discard"});
assert.equal(workletMessages.at(-1),"discarded");
assert.equal(mic.o.length,0);
assert.deepEqual([mic.t,mic.p,mic.q],[0,0,0]);
mic.process([[new Float32Array(128).fill(.8)]]);
assert.equal(mic.o.length,0,"paused worklet accepts no PCM");
mic.port.onmessage({data:"resume"});
mic.process([[new Float32Array(128).fill(.3)]]);
mic.port.onmessage({data:"flush"});
const freshChunk=workletMessages.at(-2);
assert(freshChunk.length>0);
assert(Array.from(freshChunk).every(sample=>sample>0 && sample<=.301),"only fresh samples after retry");
assert.equal(workletMessages.at(-1),"flushed");

console.log("Langcloze worker preview and retry: correction, final isolation, model session reset and microphone-buffer discard passed.");
