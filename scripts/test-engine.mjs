import assert from 'node:assert/strict'
import { CarState } from '../src/car/CarState.ts'
import { DashboardLighting } from '../src/car/DashboardLighting.ts'
import { EngineAudioController } from '../src/car/EngineAudioController.ts'
import { EngineInput } from '../src/car/EngineInput.ts'
import { IslandInspector } from '../src/debug/IslandInspector.ts'
import { Group, Mesh, MeshStandardMaterial } from 'three'
import { readGeometry } from './read-glb-geometry.mjs'
for (const fps of [30, 60, 144]) {
 const state = new CarState(), run = seconds => {for(let i=0;i<Math.round(seconds*fps);i++)state.update(1/fps)}
 assert.equal(state.ignition,'OFF');state.setThrottle(1);run(1);assert.equal(state.rpm,0)
 state.toggleEngine();assert.equal(state.ignition,'STARTING');state.toggleEngine();assert.equal(state.ignition,'STARTING')
 run(.8);assert.ok(state.rpm>state.options.idleRpm);run(4);assert.equal(state.ignition,'RUNNING');assert.ok(Math.abs(state.rpm-800)<1)
 state.setThrottle(1);run(3);assert.ok(state.rpm>6000);assert.equal(state.speed,0)
 state.setThrottle(0);run(6);assert.ok(Math.abs(state.rpm-800)<1)
 state.setThrottle(1);run(2);state.toggleEngine();const start=state.rpm
 state.toggleEngine();assert.equal(state.ignition,'STOPPING');run(.5);assert.ok(state.rpm<start&&state.rpm>0);run(2);assert.equal(state.rpm,0);assert.equal(state.ignition,'OFF')
 for(let i=0;i<500;i++){state.toggleEngine();state.update(1/fps);assert.ok(Number.isFinite(state.rpm)&&state.rpm>=0&&state.rpm<=6500)}
}
const state=new CarState();state.toggleEngine();state.update(3);assert.equal(state.ignition,'RUNNING')
state.update(NaN);assert.ok(Number.isFinite(state.rpm))
globalThis.window=new EventTarget();globalThis.document=new EventTarget();globalThis.HTMLElement=class {}
const input=new EngineInput(state)
const key=(code,repeat=false,target)=>{const e=new Event('keydown',{cancelable:true});Object.assign(e,{code,repeat});if(target)Object.defineProperty(e,'target',{value:target});window.dispatchEvent(e)}
key('KeyE',true);assert.equal(state.ignition,'RUNNING');key('KeyW');assert.equal(state.throttle,1);window.dispatchEvent(new Event('blur'));assert.equal(state.throttle,0)
const field=new HTMLElement();field.tagName='INPUT';key('KeyE',false,field);assert.equal(state.ignition,'RUNNING');key('KeyE');assert.equal(state.ignition,'STOPPING');input.dispose()
const root=new Group(), originals=[]
for(const [name,materialName] of [['Object_24','int_display'],['Object_25','int_needles']]){const material=new MeshStandardMaterial({emissive:0xffffff,emissiveIntensity:3});material.name=materialName;const mesh=new Mesh(readGeometry(name).geometry,material);mesh.name=name;root.add(mesh);originals.push(material)}
const lighting=new DashboardLighting(root),off=new CarState();lighting.update(off)
for(let i=0;i<2;i++){assert.notEqual(root.children[i].material,originals[i]);assert.equal(root.children[i].material.emissiveIntensity,0);assert.equal(originals[i].emissiveIntensity,3)}
off.toggleEngine();off.update(3);lighting.update(off);assert.equal(root.children[0].material.emissiveIntensity,3)
const inspector=new IslandInspector(root,'Object_25');assert.equal(inspector.analysis.islands.length,2);const geometry=root.children[1].geometry;inspector.enable(root);assert.match(inspector.select(1),/Object_25/);inspector.disable();assert.equal(root.children[1].geometry,geometry);assert.ok(root.children[0].visible);inspector.dispose()
lighting.dispose();for(let i=0;i<2;i++)assert.equal(root.children[i].material,originals[i])
const silent=new EngineAudioController();assert.equal(silent.available,false);silent.update(off);silent.dispose()
const transitions=[],voice=new EngineAudioController({transition:s=>transitions.push(s),update(){},dispose(){}});voice.update(off);voice.update(off);off.toggleEngine();voice.update(off);assert.deepEqual(transitions,['RUNNING','STOPPING']);voice.dispose()
console.log('PASS: ignition, flare/idle/rev/stop at 30/60/144 FPS, repeated actions, keyboard lifecycle, stationary speed, silent audio, material and inspector restoration')
