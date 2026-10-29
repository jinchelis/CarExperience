import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Group, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { readGeometry } from './read-glb-geometry.mjs'
import { createSteeringAssembly } from '../src/car/SteeringAssembly.ts'
import { analyzeIslands } from '../src/debug/GeometryIslands.ts'
import { createNeedleAssembly } from '../src/car/NeedleAssembly.ts'
import { DashboardController } from '../src/car/DashboardController.ts'
import { DashboardLighting } from '../src/car/DashboardLighting.ts'
import { CarState } from '../src/car/CarState.ts'
import { IslandInspector } from '../src/debug/IslandInspector.ts'
const path='public/models/cars/2010_mercedes-benz_sls_amg.glb', hash=()=>createHash('sha256').update(readFileSync(path)).digest('hex'), before=hash()
const root=new Group(),face=new Mesh(readGeometry().geometry,new MeshStandardMaterial()),geometry=readGeometry('Object_25').geometry,material=new MeshStandardMaterial(),source=new Mesh(geometry,material)
face.name='Object_20';source.name='Object_25';material.name='int_needles';root.add(face,source)
const originalFace=face.geometry
const lighting=new DashboardLighting(root),assembly=createNeedleAssembly(root),controller=new DashboardController(assembly)
assert.equal(face.geometry.index.count/3,21844-902);assert.equal(source.geometry.index.count,0);assert.equal(assembly.needles.reduce((n,v)=>n+v.mesh.geometry.index.count/3,0),36)
console.log('FITS',assembly.needles.map(n=>({id:n.id,pivot:n.fit.pivot.toArray(),axis:n.fit.axis.toArray(),zeroAngle:n.fit.zeroAngle,planeError:n.fit.planeError})))
for(const needle of assembly.needles){
 assert.ok(needle.fit.pivot.x> (needle.id===1?.33:.53));assert.ok(needle.fit.axis.z<-.9)
 const from=geometry,subset=needle.mesh.geometry,triangles=Array.from({length:18},(_,i)=>i+needle.id*18)
 // Reconstruction by triangle order proves no UV/normal/position loss or source mutation.
 for(let t=0;t<18;t++)for(let c=0;c<3;c++)for(const name of Object.keys(from.attributes)){
  const a=from.attributes[name],b=subset.attributes[name],i=from.index.getX(triangles[t]*3+c),j=subset.index.getX(t*3+c)
  assert.equal(a.itemSize,b.itemSize);assert.equal(a.normalized,b.normalized);assert.equal(a.array.constructor,b.array.constructor)
  for(let k=0;k<a.itemSize;k++)assert.ok(Math.abs(a.array[i*a.itemSize+k]-b.array[j*b.itemSize+k]-(name==='position'?needle.fit.pivot.getComponent(k):0))<1e-7)
 }
}
// Backing geometry uses the same partition and exact attribute preservation contract.
for (const needle of assembly.needles) {
 const subset=needle.backing.geometry
 for(let t=0;t<needle.backingTriangles.length;t++)for(let c=0;c<3;c++)for(const name of Object.keys(originalFace.attributes)){
  const a=originalFace.attributes[name],b=subset.attributes[name],i=originalFace.index.getX(needle.backingTriangles[t]*3+c),j=subset.index.getX(t*3+c)
  for(let k=0;k<a.itemSize;k++)assert.ok(Math.abs(a.array[i*a.itemSize+k]-b.array[j*b.itemSize+k]-(name==='position'?needle.fit.pivot.getComponent(k):0))<1e-7)
 }
}
// The real dial center UVs corroborate semantics from the readable atlas:
// upper raw patch = km/h; lower raw patch = x1000/min.
const faceIslands=analyzeIslands(originalFace).islands
for(const [island,targetV] of [[87,.686],[88,.231]]){
 const p=originalFace.attributes.position,uv=originalFace.attributes.uv
 const hub=[...new Set(faceIslands[island].triangles.flatMap(t=>[0,1,2].map(c=>originalFace.index.getX(t*3+c))))].sort((a,b)=>Math.abs(uv.getX(a)-.227)+Math.abs(uv.getY(a)-targetV)-Math.abs(uv.getX(b)-.227)-Math.abs(uv.getY(b)-targetV))[0]
 assert.ok(Math.abs(p.getX(hub)-(island===87?.334:.537))<.002)
}
for(const fps of [30,60,144]){
 const state=new CarState(),run=seconds=>{for(let i=0;i<seconds*fps;i++){state.update(1/fps);controller.update(state)}}
 controller.update(state);const zero=controller.angle,speedPose=assembly.needles[0].pivot.quaternion.clone()
 assert.equal(controller.angle,controller.calibration.zeroAngle)
 state.toggleEngine();run(.8);assert.ok(controller.angle<zero-20);run(3);assert.equal(state.rpm,800);const idle=controller.angle
 state.setThrottle(1);run(3);assert.ok(controller.angle<idle-150)
 const needle=assembly.needles[1],p=needle.mesh.geometry.attributes.position
 for(let i=0;i<p.count;i++){
  const point=new Vector3().fromBufferAttribute(p,i),rotated=point.clone().applyQuaternion(needle.pivot.quaternion)
  assert.ok(Math.abs(point.dot(needle.fit.axis)-rotated.dot(needle.fit.axis))<1e-10)
  assert.ok(Math.abs(point.length()-rotated.length())<1e-10)
 }
 state.setThrottle(0);run(6);assert.ok(Math.abs(controller.angle-idle)<.01)
 state.toggleEngine();run(2);assert.equal(controller.angle,zero);assert.equal(state.rpm,0);assert.ok(assembly.needles[0].pivot.quaternion.equals(speedPose))
 for(let i=0;i<300;i++){state.toggleEngine();state.setThrottle(i%2);state.update(1/fps);controller.update(state);assert.ok(Number.isFinite(controller.angle))}
}
const inspection=new IslandInspector(root,'Object_25');inspection.enable(root);assert.equal(source.geometry,geometry);assert.equal(inspection.analysis.islands.length,2);assert.ok(assembly.needles.every(n=>!n.mesh.visible));inspection.disable();assert.equal(face.geometry.index.count/3,21844-902);assert.equal(source.geometry.index.count,0);assert.ok(assembly.needles.every(n=>n.mesh.visible));inspection.dispose()
assembly.dispose();assert.equal(source.geometry,geometry);assert.equal(source.children.length,0);lighting.dispose();assert.equal(source.material,material);assert.equal(hash(),before)
console.log('PASS: needle extraction, all attributes, plane/radius invariants, ignition/RPM mapping at 30/60/144 FPS, stationary speedometer, rapid inputs, inspection/lighting/disposal and immutable GLB')

// Steering and dashboard partitions compose without resurrecting either component.
const combined=new Group()
for(const name of ['Object_20','Object_21','Object_25']){const mesh=new Mesh(readGeometry(name).geometry,new MeshStandardMaterial());mesh.name=name;combined.add(mesh)}
const combinedFace=combined.getObjectByName('Object_20'),combinedOriginal=combinedFace.geometry
const steering=createSteeringAssembly(combined),steeringRemainder=combinedFace.geometry
const gauges=createNeedleAssembly(combined,steering.movedTriangles)
assert.equal(combinedFace.geometry.index.count/3,21844-steering.movedTriangles.length-902)
const faceInspector=new IslandInspector(combined);faceInspector.enable(combined);assert.equal(combinedFace.geometry,combinedOriginal);assert.ok(gauges.needles.every(n=>!n.backing.visible));faceInspector.disable();assert.equal(combinedFace.geometry.index.count/3,21844-steering.movedTriangles.length-902);faceInspector.dispose()
gauges.dispose();assert.equal(combinedFace.geometry,steeringRemainder);steering.dispose();assert.equal(combinedFace.geometry,combinedOriginal)
console.log('PASS: shared Object_20 extraction composes with steering and restores all geometry')
