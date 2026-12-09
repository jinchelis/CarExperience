import assert from 'node:assert/strict'
import { engineAudioMix, slsAudioSamples } from '../src/car/EngineAudioMix.ts'
import { WebAudioEngineVoice } from '../src/car/WebAudioEngineVoice.ts'
import { EngineAudioController } from '../src/car/EngineAudioController.ts'
import { CarState } from '../src/car/CarState.ts'
import { prepareEngineLoop } from '../src/car/EngineAudioLoop.ts'
for (const load of [0, .5, 1]) for (let rpm=0; rpm<=8000; rpm+=10) {
 const mix=engineAudioMix('RUNNING',rpm,load,slsAudioSamples)
 assert.ok(mix.reduce((n,l)=>n+l.gain,0)<=1+1e-12)
 assert.ok(mix.every(l=>l.gain>=0 && l.rate>=.88 && l.rate<=1.12))
 if(rpm<=1400) assert.ok(mix.every(l=>l.gain===0))
 const next=engineAudioMix('RUNNING',rpm+1,load,slsAudioSamples)
 assert.ok(mix.every((l,i)=>Math.abs(l.gain-next[i].gain)<.002))
}
assert.ok(engineAudioMix('OFF',6500,1,slsAudioSamples).every(l=>l.gain===0))
assert.ok(engineAudioMix('STOPPING',6500,1,slsAudioSamples).every(l=>l.gain===0))
assert.ok(engineAudioMix('RUNNING',3800,1,slsAudioSamples)[1].gain>engineAudioMix('RUNNING',3800,0,slsAudioSamples)[1].gain)
class TrackedTarget extends EventTarget { listeners=new Set(); addEventListener(t,f,...args){this.listeners.add(f);super.addEventListener(t,f,...args)} removeEventListener(t,f,...args){this.listeners.delete(f);super.removeEventListener(t,f,...args)} }
globalThis.window=new TrackedTarget();globalThis.document=new TrackedTarget();document.hidden=false
globalThis.KeyboardEvent=class extends Event { repeat=false;ctrlKey=false;altKey=false;metaKey=false }
class Param { value=0; setTargetAtTime(v){assert.ok(Number.isFinite(v));this.value=v} }
class Node { disconnected=false; connect(){return this} disconnect(){this.disconnected=true} }
class Gain extends Node { gain=new Param() }
class Source extends Node { playbackRate=new Param(); onended=null; started=false; stopped=false; stopAt=Infinity; constructor(ctx){super();this.ctx=ctx;ctx.sources.push(this)} start(){assert.equal(this.started,false);this.started=true} stop(at=this.ctx.currentTime){assert.ok(this.started);this.stopAt=at} end(){if(!this.stopped){this.stopped=true;this.onended?.(new Event('ended'))}} }
const contexts=[]
class Buffer { constructor(channels=1,length=33600,sampleRate=48000){this.numberOfChannels=channels;this.length=length;this.sampleRate=sampleRate;this.duration=length/sampleRate;this.data=Array.from({length:channels},()=>Float32Array.from({length},(_,i)=>Math.sin(i*.02)*.2))} getChannelData(c){return this.data[c]} }
class Context { state='suspended';currentTime=0;sampleRate=48000;sources=[];closeCount=0;destination=new Node(); constructor(){contexts.push(this)} createBuffer(...args){return new Buffer(...args)} createGain(){return new Gain()} createBiquadFilter(){const n=new Node();n.Q=new Param();n.frequency=new Param();return n} createBufferSource(){return new Source(this)} async decodeAudioData(data){if(data.byteLength===1)throw Error('decode');return new Buffer()} async resume(){this.state='running'} async suspend(){this.state='suspended'} async close(){this.state='closed';this.closeCount++;for(const s of this.sources)s.end()} advance(dt){this.currentTime+=dt;for(const s of this.sources)if(s.stopAt<=this.currentTime)s.end()} }
globalThis.AudioContext=Context
const inputBuffer=new Buffer(2),pcmContext=new Context(),fixed=prepareEngineLoop(pcmContext,inputBuffer);contexts.pop();assert.equal(fixed.length,inputBuffer.length-1200);assert.equal(fixed.numberOfChannels,2);for(let c=0;c<2;c++){const p=fixed.getChannelData(c);assert.ok(Math.abs(p[0]-p.at(-1))<.005)}
let fail='',decodeFail=false,requested=[]
globalThis.fetch=async url=>{requested.push(url);return{ok:!fail || !url.includes(fail),status:404,arrayBuffer:async()=>new ArrayBuffer(decodeFail?1:2)}}
const voice=new WebAudioEngineVoice(),adapter=new EngineAudioController(voice),state=new CarState()
assert.equal(contexts.length,0);window.dispatchEvent(new Event('pointerdown'));await Promise.resolve();assert.equal(contexts.length,0)
await voice.unlock();assert.equal(contexts.length,1);assert.equal(requested.length,3);assert.equal(voice.available,true)
state.toggleEngine();adapter.update(state);const ctx=contexts[0];assert.equal(voice.diagnostics.layers.length,3);assert.ok(voice.diagnostics.layers.every(l=>l.gain===0))
state.update(2);adapter.update(state)
assert.ok(voice.diagnostics.syntheticIdleGain > .5)
const idle=voice.idle.source.buffer
assert.equal(idle.numberOfChannels,2)
const left=idle.getChannelData(0), right=idle.getChannelData(1)
assert.ok(left.some((value,i)=>Math.abs(value-right[i])>.1))
assert.ok(Math.abs(left[0]-left.at(-1))<.04)
state.setThrottle(1);state.update(3);adapter.update(state)
assert.equal(voice.diagnostics.syntheticIdleGain,0)
assert.ok(voice.diagnostics.layers.at(-1).gain>.9)
const sources=ctx.sources.length
for(let i=0;i<36000;i++){ctx.advance(1/60);adapter.update(state,i%2?'cockpit':'exterior')}
assert.equal(ctx.sources.length,sources);assert.equal(voice.diagnostics.layers.length,3)
state.setThrottle(0);state.update(10);for(let i=0;i<36000;i++){ctx.advance(1/60);adapter.update(state)}assert.equal(ctx.sources.length,sources);assert.ok(voice.diagnostics.layers.every(l=>l.gain===0));state.setThrottle(1);state.update(3)
adapter.update(state,'cockpit');assert.equal(voice.diagnostics.mode,'cockpit');assert.equal(voice.filter.frequency.value,2700);assert.ok(voice.master.gain.value<.22)
voice.options.masterGain=100;adapter.update(state);assert.ok(voice.master.gain.value<=.35);voice.options.muted=true;adapter.update(state);assert.equal(voice.master.gain.value,0)
voice.options.muted=false;state.toggleEngine();adapter.update(state);assert.equal(voice.diagnostics.layers.length,0);assert.equal(voice.diagnostics.retiringCount,3);ctx.advance(.2);assert.equal(voice.diagnostics.retiringCount,0)
state.update(2);adapter.update(state)
for(let i=0;i<100;i++){state.toggleEngine();adapter.update(state);state.update(2);adapter.update(state);state.toggleEngine();adapter.update(state);ctx.advance(.2);state.update(2);adapter.update(state);assert.equal(voice.diagnostics.layers.length,0);assert.equal(voice.diagnostics.retiringCount,0)}
state.toggleEngine();state.update(2);adapter.update(state);window.dispatchEvent(new Event('blur'));ctx.advance(.2);await new Promise(r=>setTimeout(r,170));assert.equal(ctx.state,'suspended');assert.equal(voice.diagnostics.paused,true)
document.hidden=true;await voice.unlock();assert.equal(ctx.state,'suspended');document.hidden=false;await voice.unlock();assert.equal(ctx.state,'running');assert.equal(contexts.length,1)
await ctx.suspend();adapter.update(state);await voice.unlock();assert.equal(ctx.state,'running')
state.toggleEngine();adapter.update(state);voice.dispose();voice.dispose();assert.equal(ctx.closeCount,1);assert.equal(voice.diagnostics.retiringCount,0);assert.ok(ctx.sources.every(s=>s.disconnected));assert.equal(window.listeners.size,0);assert.equal(document.listeners.size,0)
fail='mid';const partial=new WebAudioEngineVoice();await partial.unlock();partial.transition('RUNNING');partial.update(3800,1);assert.equal(partial.available,true);assert.equal(partial.diagnostics.errors.length,1);assert.equal(partial.diagnostics.layers.length,2);partial.dispose()
fail='';decodeFail=true;const missing=new WebAudioEngineVoice();await missing.unlock();missing.transition('STARTING');missing.update(6500,1);assert.equal(missing.available,false);assert.equal(missing.diagnostics.errors.length,3);assert.equal(missing.diagnostics.loading,false);missing.dispose()
decodeFail=false
const transient=new WebAudioEngineVoice({loops:[],start:'audio/start.ogg',stop:'audio/stop.ogg'});await transient.unlock();transient.transition('STARTING');assert.equal(transient.diagnostics.transientCount,1);transient.transition('STOPPING');assert.equal(transient.diagnostics.transientCount,1);transient.transition('OFF');assert.equal(transient.diagnostics.transientCount,0);transient.dispose()
// Dispose while assets are pending: no late buffer/node resurrection.
let resolveFetch;globalThis.fetch=()=>new Promise(r=>resolveFetch=r)
const late=new WebAudioEngineVoice({loops:[slsAudioSamples.loops[0]]});const pending=late.unlock();await Promise.resolve();late.dispose();resolveFetch({ok:true,arrayBuffer:async()=>new ArrayBuffer(2)});await pending;assert.equal(late.available,false);assert.equal(late.diagnostics.layers.length,0)
assert.equal(window.listeners.size,0);assert.equal(document.listeners.size,0)
console.log('PASS: continuous bounded RPM/load mix, source gaps, trusted-gesture gate, one context, 10-minute idle/update node stability, 100 ignition cycles, shutdown/retiring cleanup, suspension/visibility, camera mix, master/mute safety, partial/decode failures, optional transient lifecycle, late-load disposal and listener cleanup')
