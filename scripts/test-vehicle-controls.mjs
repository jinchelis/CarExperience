import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { Group, Mesh, MeshStandardMaterial, Color, Vector3 } from 'three'
import { readGeometry } from './read-glb-geometry.mjs'
import { CarState } from '../src/car/CarState.ts'
import { ExteriorLights } from '../src/car/ExteriorLights.ts'
import { createWiperAssembly } from '../src/car/WiperAssembly.ts'
import { WiperController } from '../src/car/WiperController.ts'
import { VehicleInput } from '../src/car/VehicleInput.ts'
import { EngineInput } from '../src/car/EngineInput.ts'
import { analyzeIslands } from '../src/debug/GeometryIslands.ts'
import { IslandInspector } from '../src/debug/IslandInspector.ts'
const root=new Group(), originals=new Map(), hash=()=>createHash('sha256').update(readFileSync('public/models/cars/2010_mercedes-benz_sls_amg.glb')).digest('hex'), before=hash()
for(const name of ['Object_9','Object_10','Object_29','Object_30','Object_31','Object_33','Object_34','Object_35','Object_36','Object_37','Object_45']){
 const {geometry,json,primitive}=readGeometry(name),def=json.materials[primitive.material],material=new MeshStandardMaterial({color:0x888888,emissive:new Color().fromArray(def.emissiveFactor??[0,0,0]),emissiveIntensity:def.extensions?.KHR_materials_emissive_strength?.emissiveStrength??1})
 material.name=def.name;const mesh=new Mesh(geometry,material);mesh.name=name;root.add(mesh);originals.set(name,{geometry,material,attributes:Object.fromEntries(Object.entries(geometry.attributes).map(([k,v])=>[k,Array.from(v.array)]))})
}
const lights=new ExteriorLights(root),assembly=createWiperAssembly(root),wipers=new WiperController(assembly),state=new CarState()
console.log('Fitted wiper shafts',assembly.wipers.map(w=>({id:w.id,pivot:w.pivot.toArray(),axis:w.axis.toArray(),error:w.ringError,triangles:w.triangles.length})))
lights.update(state)
for(const lamp of lights.lamps){assert.equal(lamp.material.emissiveIntensity,0);assert.notEqual(lamp.material,lamp.original);assert.ok(lamp.material.color.equals(lamp.original.color));if(lamp.beam){assert.equal(lamp.beam.visible,true);assert.equal(lamp.beam.intensity,0);assert.equal(lamp.beam.castShadow,false)}}
state.toggleHeadlights();lights.update(state)
for(const lamp of lights.lamps.filter(l=>l.kind==='head')){assert.ok(lamp.material.emissiveIntensity>0);assert.ok(lamp.beam.visible);assert.equal(Math.sign(lamp.mesh.geometry.boundingBox.getCenter(new Vector3()).x),lamp.side==='left'?1:-1)}
// Photometric check at each beam's intersection with a level road, not just a state flag.
for (const lamp of lights.lamps.filter(l=>l.kind==='head')) {
 const beam=lamp.beam, direction=beam.target.position.clone().sub(beam.position).normalize()
 assert.ok(direction.z>0 && direction.y<0)
 const distance=beam.position.y/-direction.y
 const roadLux=beam.intensity*(-direction.y)/(distance*distance)
 assert.ok(distance>3 && distance<7 && roadLux>2, `Insufficient near-road illumination: ${roadLux} lux at ${distance} m`)
 assert.equal(lamp.material.emissiveMap,lamp.original.emissiveMap)
}
lights.options.headlightIntensity=.5;lights.options.beamIntensity=10000;lights.options.beamDistance=35;lights.update(state)
for(const lamp of lights.lamps.filter(l=>l.kind==='head')){assert.equal(lamp.beam.intensity,5000);assert.equal(lamp.beam.distance,35)}
lights.options.headlightIntensity=1;lights.options.beamIntensity=340;lights.options.beamDistance=36
const signals=side=>lights.lamps.filter(l=>['frontSignal','rearSignal'].includes(l.kind)&&l.side===side)
state.toggleHeadlights();state.toggleIndicator('left');lights.update(state);assert.ok(signals('left').every(l=>l.material.emissiveIntensity>2));assert.ok(signals('right').every(l=>l.material.emissiveIntensity===0))
assert.ok(lights.lamps.filter(l=>l.beam).every(l=>l.beam.visible && l.beam.intensity===0 && l.material.emissiveIntensity===0))
state.update(.4);lights.update(state);assert.ok(signals('left').every(l=>l.material.emissiveIntensity===0))
state.toggleIndicator('right');assert.equal(state.leftIndicator,false);assert.equal(state.rightIndicator,true)
state.toggleHazards();assert.equal(state.leftIndicator,false);assert.equal(state.rightIndicator,false);lights.update(state);assert.ok([...signals('left'),...signals('right')].every(l=>l.material.emissiveIntensity>2))
state.toggleIndicator('left');assert.equal(state.hazardLights,false);assert.equal(state.leftIndicator,true);state.toggleHazards();state.toggleHazards();assert.equal(state.blinkOn,false)
state.brakeLights=true;state.reverseLights=true;lights.update(state);assert.ok(lights.lamps.filter(l=>['brake','tail','reverse'].includes(l.kind)).every(l=>l.material.emissiveIntensity>0));state.brakeLights=false;state.reverseLights=false;lights.update(state);assert.ok(lights.lamps.every(l=>l.material.emissiveIntensity===0))
state.toggleHeadlights();lights.update(state)
const running = lights.lamps.find(l=>l.kind==='tail').material.emissiveIntensity
state.brakeLights=true;lights.update(state)
assert.ok(lights.lamps.filter(l=>l.kind==='tail').every(l=>l.material.emissiveIntensity>running))
assert.ok(lights.lamps.filter(l=>l.kind==='reverse').every(l=>l.material.emissiveIntensity===0))
state.brakeLights=false;state.toggleHeadlights();lights.update(state)
assert.ok(lights.lamps.filter(l=>l.kind.startsWith('cover')).every(l=>l.material.color.equals(l.original.color)))
// Sweep envelope remains below the actual windshield's top edge.
const glass=readGeometry('Object_9').geometry, top=analyzeIslands(glass).islands[3].bounds.max.y
for(const w of assembly.wipers){w.group.quaternion.setFromAxisAngle(w.axis,-wipers.options.sweepDegrees[w.id]*Math.PI/180);const p=w.mesh.geometry.attributes.position;for(let i=0;i<p.count;i++){const v=new Vector3().fromBufferAttribute(p,i).applyQuaternion(w.group.quaternion).add(w.pivot);assert.ok(v.y<top)}}
const phaseSamples=[]
for(const fps of [30,60,144]){
 const s=new CarState();s.toggleHazards();let flashes=0,last=s.blinkOn
 for(let i=0;i<fps*6;i++){s.update(1/fps);if(s.blinkOn&&!last)flashes++;last=s.blinkOn}assert.equal(flashes,8)
 s.cycleWipers();assert.equal(s.wiperMode,'LOW');for(let i=0;i<fps;i++)wipers.update(1/fps,s)
 phaseSamples.push(wipers.phase)
 s.cycleWipers();assert.equal(s.wiperMode,'HIGH');const previous=wipers.sweep;wipers.update(0,s);assert.equal(wipers.sweep,previous)
 for(let i=0;i<fps;i++)wipers.update(1/fps,s)
 s.cycleWipers();assert.equal(s.wiperMode,'OFF');for(let i=0;i<fps*2;i++)wipers.update(1/fps,s);assert.equal(wipers.phase,0);assert.equal(wipers.sweep,0)
 for(const w of assembly.wipers)assert.ok(w.group.quaternion.angleTo(new Group().quaternion)<1e-9)
}
assert.ok(Math.max(...phaseSamples)-Math.min(...phaseSamples)<1e-9)
const source=assembly.source,original=assembly.original,moved=new Set(assembly.wipers.flatMap(w=>w.triangles));assert.equal(moved.size,assembly.wipers.reduce((n,w)=>n+w.triangles.length,0));assert.equal(source.geometry.index.count/3+moved.size,original.index.count/3)
for(const w of assembly.wipers){const g=w.mesh.geometry;for(let t=0;t<w.triangles.length;t++)for(let c=0;c<3;c++)for(const name of Object.keys(original.attributes)){
 const a=original.attributes[name],b=g.attributes[name],i=original.index.getX(w.triangles[t]*3+c),j=g.index.getX(t*3+c);assert.equal(a.itemSize,b.itemSize);assert.equal(a.normalized,b.normalized);assert.equal(a.array.constructor,b.array.constructor)
 for(let k=0;k<a.itemSize;k++)assert.ok(Math.abs(a.array[i*a.itemSize+k]-b.array[j*b.itemSize+k]-(name==='position'?w.pivot.getComponent(k):0))<1e-7)
}}
for(const [name,o] of originals){const mesh=root.getObjectByName(name);if(name!=='Object_45'){assert.equal(mesh.geometry.index.count+lights.lamps.filter(l=>l.mesh.parent===mesh).reduce((n,l)=>n+l.mesh.geometry.index.count,0),o.geometry.index.count)}for(const [k,values] of Object.entries(o.attributes))assert.deepEqual(Array.from(o.geometry.attributes[k].array),values)}
for(const name of ['Object_45','Object_37']){const inspector=new IslandInspector(root,name),mesh=root.getObjectByName(name),runtime=mesh.geometry;inspector.enable(root);assert.equal(mesh.geometry,originals.get(name).geometry);inspector.disable();assert.equal(mesh.geometry,runtime);inspector.dispose()}
globalThis.window=new EventTarget();globalThis.document=new EventTarget();globalThis.HTMLElement=class{}
const s=new CarState(),input=new VehicleInput(s),engine=new EngineInput(s)
const key=(code,repeat=false,target)=>{const e=new Event('keydown',{cancelable:true});Object.assign(e,{code,repeat});if(target)Object.defineProperty(e,'target',{value:target});window.dispatchEvent(e)}
key('KeyL');assert.ok(s.headlights);key('KeyL',true);assert.ok(s.headlights);key('KeyQ');assert.ok(s.leftIndicator);key('KeyR');assert.ok(s.rightIndicator&&!s.leftIndicator);key('KeyH');assert.ok(s.hazardLights);key('KeyX');assert.equal(s.wiperMode,'LOW');key('KeyX',true);assert.equal(s.wiperMode,'LOW')
const button=new HTMLElement();button.tagName='BUTTON';for(let i=0;i<6;i++){const previous=s.headlights;key('KeyL',false,button);assert.equal(s.headlights,!previous)}
const checkbox=new HTMLElement();checkbox.tagName='INPUT';checkbox.type='checkbox';const beforeCheckbox=s.headlights;key('KeyL',false,checkbox);assert.equal(s.headlights,!beforeCheckbox);key('KeyL',false,checkbox);
const field=new HTMLElement();field.tagName='INPUT';const previousLights=s.headlights;key('KeyL',false,field);assert.equal(s.headlights,previousLights);key('KeyX',false,field);assert.equal(s.wiperMode,'LOW');key('KeyE');assert.equal(s.ignition,'STARTING');s.update(3);key('KeyW');assert.equal(s.throttle,1);window.dispatchEvent(new Event('blur'));assert.equal(s.throttle,0)
input.dispose();engine.dispose();key('KeyX');assert.equal(s.wiperMode,'LOW')
assembly.dispose();lights.dispose();for(const [name,o] of originals){const mesh=root.getObjectByName(name);assert.equal(mesh.geometry,o.geometry);assert.equal(mesh.material,o.material);assert.equal(mesh.children.length,0)}assert.equal(hash(),before)
console.log('PASS: independent lamps, shared front/rear blink clock at 30/60/144 FPS, hazard policy, brake/reverse actions, wiper modes/parking/attributes/partition, keyboard coexistence, inspection/disposal and immutable GLB')
