import assert from 'node:assert/strict'
import {createHash}from'node:crypto'
import {readFileSync}from'node:fs'
import {Group,Vector3,Matrix4}from'three'
import {readCarFixture}from'./read-car-fixture.mjs'
import {CarState}from'../src/car/CarState.ts'
import {ExteriorLights}from'../src/car/ExteriorLights.ts'
import {createWiperAssembly}from'../src/car/WiperAssembly.ts'
import {createSteeringAssembly}from'../src/car/SteeringAssembly.ts'
import {createNeedleAssembly}from'../src/car/NeedleAssembly.ts'
import {createDoorAssembly,mapRuntimeTriangles}from'../src/car/DoorAssembly.ts'
import {DoorController}from'../src/car/DoorController.ts'
import {IslandInspector}from'../src/debug/IslandInspector.ts'
import {VehicleInput}from'../src/car/VehicleInput.ts'
const hash=()=>createHash('sha256').update(readFileSync('public/models/cars/2010_mercedes-benz_sls_amg.glb')).digest('hex'),before=hash(),root=readCarFixture(),count=()=>{let total=0;root.traverse(n=>{if(n.isMesh)total+=(n.geometry.index?.count??n.geometry.attributes.position.count)/3});return total},total=count()
const originalSources=new Map();root.traverse(n=>{if(n.isMesh)originalSources.set(n.name,{geometry:n.geometry,material:n.material})})
const lights=new ExteriorLights(root),wipers=createWiperAssembly(root),steering=createSteeringAssembly(root),needles=createNeedleAssembly(root,steering.movedTriangles)
assert.equal(count(),total)
const previous=new Map();root.traverse(n=>{if(n.isMesh&&n.name.startsWith('Object_'))previous.set(n.name,n.geometry)})
const assembly=createDoorAssembly(root),controller=new DoorController(assembly),state=new CarState()
assert.equal(count(),total);assert.equal(assembly.doors.length,2);console.log('DOOR FITS',assembly.doors.map(d=>({side:d.side,pivot:d.fit.pivot.toArray(),axis:d.fit.axis.toArray(),samples:d.fit.samples,parts:d.parts.map(p=>[p.name,p.geometry.index.count/3])})))
for(const source of assembly.partitions){
 const oldIds=mapRuntimeTriangles(source.original,source.runtime),remaining=mapRuntimeTriangles(source.original,source.remainder),selected=new Set()
 for(const door of assembly.doors)for(const mesh of door.parts.filter(p=>p.name.endsWith('_'+source.mesh.name))){const ids=mapRuntimeTriangles(source.original,mesh.geometry)
  assert.equal(mesh.material,source.mesh.material)
  for(const t of ids){assert.ok(!selected.has(t));selected.add(t)}
  // Exact corner attribute checks catch seams, normals, UVs, types and normalization loss.
  for(const name of Object.keys(source.original.attributes)){
   const a=source.original.attributes[name],b=mesh.geometry.attributes[name];assert.equal(a.itemSize,b.itemSize);assert.equal(a.normalized,b.normalized);assert.equal(a.array.constructor,b.array.constructor)
   for(let t=0;t<ids.length;t++)for(let c=0;c<3;c++){const i=source.original.index.getX(ids[t]*3+c),j=mesh.geometry.index.getX(t*3+c);for(let k=0;k<a.itemSize;k++)assert.equal(a.array[i*a.itemSize+k],b.array[j*b.itemSize+k])}
  }
 }
 assert.equal(remaining.length+selected.size,oldIds.length);assert.ok(remaining.every(t=>!selected.has(t)));assert.deepEqual(new Set([...remaining,...selected]),new Set(oldIds))
}
const closed=new Map();controller.update(0,state);root.updateWorldMatrix(true,true)
for(const door of assembly.doors){assert.ok(Math.abs(door.fit.pivot.x)>.20&&Math.abs(door.fit.pivot.x)<.24);assert.ok(door.fit.pivot.y>1.29);assert.ok(door.fit.axis.z>.99);for(const part of door.parts)closed.set(part,part.matrixWorld.clone())}
const samples=[]
for(const fps of[30,60,144]){
 state.leftDoor.openness=state.rightDoor.openness=0;state.leftDoor.targetOpen=state.rightDoor.targetOpen=false
 const control=new DoorController(assembly),run=t=>{for(let i=0;i<Math.round(t*fps);i++)control.update(1/fps,state)}
 control.update(0,state);state.toggleDoor('left');run(1);samples.push(state.leftDoor.openness);assert.equal(state.rightDoor.openness,0)
 const old=state.leftDoor.openness;state.toggleDoor('left');control.update(0,state);assert.equal(state.leftDoor.openness,old);run(3);assert.equal(state.leftDoor.openness,0)
 state.toggleDoor('left');state.toggleDoor('right');run(3);assert.equal(state.leftDoor.openness,1);assert.equal(state.rightDoor.openness,1)
 root.updateWorldMatrix(true,true)
 for(const door of assembly.doors){const part=door.parts.find(p=>p.name.endsWith('Object_78')),point=new Vector3(door.side==='left'?.9:-.9,-.2,-.4),oldWorld=point.clone().applyMatrix4(closed.get(part)),openWorld=point.clone().applyMatrix4(part.matrixWorld);assert.ok(openWorld.y>oldWorld.y+.5)}
 state.toggleDoor('left');state.toggleDoor('right');run(3);assert.equal(state.leftDoor.openness,0);assert.equal(state.rightDoor.openness,0)
}
assert.ok(Math.max(...samples)-Math.min(...samples)<1e-12)
// Observable velocity continuity during a reversal, sampled through openness.
const reversingState=new CarState(),reversing=new DoorController(assembly);reversingState.toggleDoor('left');reversing.update(.25,reversingState)
const x0=reversingState.leftDoor.openness;reversing.update(1e-5,reversingState);const x1=reversingState.leftDoor.openness
reversingState.toggleDoor('left');reversing.update(1e-5,reversingState);const x2=reversingState.leftDoor.openness
assert.ok(Math.abs((x2-x1)/1e-5-(x1-x0)/1e-5)<.002)
reversing.update(3,reversingState)
for(let i=0;i<100;i++){state.toggleDoor('left');state.toggleDoor('right');controller.update(3,state);state.toggleDoor('left');state.toggleDoor('right');controller.update(3,state)}
assert.equal(state.leftDoor.openness,0);assert.equal(state.rightDoor.openness,0)
// Hinge calibration must also retain the exact closed placement.
assembly.doors[0].fit.pivot.add(new Vector3(.01,-.01,.02));controller.update(0,state);root.updateWorldMatrix(true,true)
for(const [mesh,matrix]of closed)for(let i=0;i<16;i++)assert.ok(Math.abs(mesh.matrixWorld.elements[i]-matrix.elements[i])<1e-12)
for(const name of['Object_9','Object_20','Object_45','Object_78']){const inspector=new IslandInspector(root,name),mesh=root.getObjectByName(name),runtime=mesh.geometry;inspector.enable(root);assert.equal(mesh.geometry,originalSources.get(name).geometry);assert.ok(assembly.doors.every(d=>d.parts.every(p=>!p.visible)));inspector.disable();assert.equal(mesh.geometry,runtime);assert.ok(assembly.doors.every(d=>d.parts.every(p=>p.visible)));inspector.dispose()}
// Assemblies follow a moved/rotated/scaled vehicle root, without baking source transforms.
root.position.set(5,2,-3);root.rotation.y=.7;root.scale.setScalar(.8);root.updateWorldMatrix(true,true);const local=root.matrixWorld.clone().invert();for(const [mesh,matrix]of closed){const actual=new Matrix4().multiplyMatrices(local,mesh.matrixWorld);for(let i=0;i<16;i++)assert.ok(Math.abs(actual.elements[i]-matrix.elements[i])<1e-10)}
globalThis.window=new EventTarget();globalThis.HTMLElement=class{};const input=new VehicleInput(state),key=(code,repeat=false,target)=>{const e=new Event('keydown',{cancelable:true});Object.assign(e,{code,repeat});if(target)Object.defineProperty(e,'target',{value:target});window.dispatchEvent(e)}
key('KeyZ');assert.ok(state.leftDoor.targetOpen);assert.equal(state.rightDoor.targetOpen,false);key('KeyZ',true);assert.ok(state.leftDoor.targetOpen);key('KeyV');assert.ok(state.rightDoor.targetOpen);const field=new HTMLElement();field.tagName='INPUT';key('KeyV',false,field);assert.ok(state.rightDoor.targetOpen);input.dispose();key('KeyZ');assert.ok(state.leftDoor.targetOpen)
lights.attachMirrors(assembly)
const repeaters=lights.lamps.filter(lamp=>lamp.kind==='mirrorSignal')
assert.equal(repeaters.length,2)
const beforeOpen=repeaters.map(lamp=>lamp.mesh.localToWorld(lamp.mesh.geometry.boundingBox.getCenter(new Vector3())))
controller.update(3,state)
root.updateWorldMatrix(true,true)
for (const [i,lamp] of repeaters.entries()) {
 const door=assembly.doors[i]
 assert.equal(lamp.mesh,door.mirrorLens)
 assert.equal(lamp.mesh.parent,door.restFrame)
 assert.equal(lamp.mesh.geometry.index.count,(door.side==='left'?109:110)*3)
 assert.ok(beforeOpen[i].distanceTo(lamp.mesh.localToWorld(lamp.mesh.geometry.boundingBox.getCenter(new Vector3())))>.4)
}
const channels=side=>lights.lamps.filter(lamp=>lamp.side===side&&['mirrorSignal','frontSignal','rearSignal','coverSignal'].includes(lamp.kind))
const emitted=(side,on)=>channels(side).every(lamp=>(lamp.material.emissiveIntensity>0)===on)
state.toggleIndicator('left');lights.update(state);assert.ok(emitted('left',true)&&emitted('right',false))
state.toggleHazards();lights.update(state);assert.ok(emitted('left',true)&&emitted('right',true))
assert.ok(repeaters.every(lamp=>lamp.material.opacity>lamp.original.opacity && lamp.material.transmission>0))
state.update(.375);lights.update(state);assert.ok(emitted('left',false)&&emitted('right',false))
assert.ok(repeaters.every(lamp=>lamp.material.opacity===lamp.original.opacity && lamp.material.transmission===lamp.original.transmission))
state.toggleIndicator('right');lights.update(state);assert.ok(emitted('left',false)&&emitted('right',true))
const inspector=new IslandInspector(root,'Object_9')
inspector.enable(root);assert.ok(repeaters.every(lamp=>!lamp.mesh.visible))
inspector.disable();assert.ok(repeaters.every(lamp=>lamp.mesh.visible));inspector.dispose()
assembly.dispose();for(const [name,geometry]of previous)assert.equal(root.getObjectByName(name).geometry,geometry)
needles.dispose();steering.dispose();wipers.dispose();lights.dispose();assert.equal(count(),total);for(const[name,source]of originalSources){assert.equal(root.getObjectByName(name).geometry,source.geometry);assert.equal(root.getObjectByName(name).material,source.material)}assert.equal(hash(),before)
assert.ok(repeaters.every(lamp=>lamp.mesh.material===lamp.original))
console.log('PASS: full-car partition composition, exact attributes/materials/transforms, independent doors, frame rates, smooth reversal, simultaneous opening, 100-cycle closure/no drift, calibration closure, inspectors, scene migration, keyboard and source hash')
