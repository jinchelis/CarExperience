import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Group, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { readGeometry } from './read-glb-geometry.mjs'
import { createSteeringAssembly } from '../src/car/SteeringAssembly.ts'
import { SteeringController } from '../src/car/SteeringController.ts'
import { IslandInspector } from '../src/debug/IslandInspector.ts'
const {geometry}=readGeometry(),root=new Group(),source=new Mesh(geometry,new MeshStandardMaterial()),dashboard=new Mesh()
source.name='Object_20';const detailSource=new Mesh(readGeometry('Object_21').geometry,new MeshStandardMaterial());detailSource.name='Object_21';const originalDetails=detailSource.geometry;root.add(source,dashboard,detailSource)
const initial=Buffer.from(geometry.attributes.position.array.buffer).toString('base64')
const assembly=createSteeringAssembly(root)
assert.ok(assembly.movedTriangles.length>4590)
assert.equal(source.geometry.index.count/3,21844-assembly.movedTriangles.length)
assert.equal(assembly.wheel.geometry.index.count/3,assembly.movedTriangles.length)
const check=(subset,triangles,offset=new Vector3())=>{
 for(let t=0;t<triangles.length;t++)for(let c=0;c<3;c++)for(const name of Object.keys(geometry.attributes)){
  const original=geometry.attributes[name],copy=subset.attributes[name]
  assert.equal(copy.itemSize,original.itemSize);assert.equal(copy.normalized,original.normalized);assert.equal(copy.array.constructor,original.array.constructor)
  const old=geometry.index.getX(triangles[t]*3+c),id=subset.index.getX(t*3+c)
  for(let k=0;k<copy.itemSize;k++)assert.ok(Math.abs(copy.array[id*copy.itemSize+k]+(name==='position'?offset.getComponent(k):0)-original.array[old*original.itemSize+k])<1e-7, JSON.stringify({name,t,c,k,value:copy.array[id*copy.itemSize+k],original:original.array[old*original.itemSize+k],offset:offset.toArray()}))
 }
}
check(assembly.wheel.geometry,assembly.movedTriangles,assembly.fit.pivot)
assert.equal(detailSource.geometry.index.count/3+assembly.details.geometry.index.count/3,originalDetails.index.count/3)
const moved=new Set(assembly.movedTriangles)
check(source.geometry,Array.from({length:21844},(_,i)=>i).filter(i=>!moved.has(i)))
assert.equal(Buffer.from(geometry.attributes.position.array.buffer).toString('base64'),initial)
console.log('PASS: exact triangle partition, attribute preservation, center pose, immutable source')
const islands=new IslandInspector(root);islands.enable(root);assert.equal(islands.analysis.islands[68].triangles.length,4376);assert.equal(source.geometry,geometry);assert.equal(assembly.wheel.visible,false);islands.disable();assert.notEqual(source.geometry,geometry);assert.equal(assembly.wheel.visible,true);islands.dispose()
console.log('PASS: original island IDs and source geometry restored for inspection, runtime restored on exit')
globalThis.window=new EventTarget();globalThis.document=new EventTarget();globalThis.HTMLElement=class {}
for(const fps of [30,60,144]){
 const controller=new SteeringController(assembly)
 const run=(seconds)=>{for(let i=0;i<seconds*fps;i++)controller.update(1/fps)}
 controller.keyDown({code:'KeyA',preventDefault(){}});run(2);assert.ok(controller.angle>2.3)
 controller.keyUp({code:'KeyA'});run(3);assert.ok(Math.abs(controller.angle)<0.001)
 controller.keyDown({code:'KeyD',preventDefault(){}});run(2);assert.ok(controller.angle< -2.3)
 controller.keyUp({code:'KeyD'});run(3);assert.ok(Math.abs(controller.angle)<0.001)
 for(let i=0;i<60;i++){controller.keys.clear();controller.keys.add(i%2?'KeyA':'KeyD');controller.update(1/fps);assert.ok(Number.isFinite(controller.angle)&&Math.abs(controller.angle)<=controller.options.maxAngle)}
 controller.clear();run(3);assert.ok(Math.abs(controller.angle)<0.001)
 assert.equal(dashboard.quaternion.w,1);assert.equal(source.quaternion.w,1)
 controller.dispose()
}
assembly.dispose();assert.equal(source.geometry,geometry)
assert.equal(createHash('sha256').update(readFileSync('public/models/cars/2010_mercedes-benz_sls_amg.glb')).digest('hex'),'1baa25b8f5e71d6678b216d86157f52031f0337606bfd3ee751d9492afa29c71')
console.log('PASS: left/right, return, rapid switching, frame rates, unrelated transforms, disposal, GLB SHA-256')


