import{readCarFixture}from'./read-car-fixture.mjs'
import{analyzeIslands}from'../src/debug/GeometryIslands.ts'
import{createDoorAssembly}from'../src/car/DoorAssembly.ts'
import{createHash}from'node:crypto'
import{readFileSync}from'node:fs'
const root=readCarFixture();root.updateWorldMatrix(true,true)
console.log('GLB SHA-256',createHash('sha256').update(readFileSync('public/models/cars/2010_mercedes-benz_sls_amg.glb')).digest('hex'))
for(const[name,ids]of[['Object_78',[0,4,7,8,9,10,11,12,13]],['Object_45',[35,36,37,38,46,47,48,49]],['Object_16',[0,1]],['Object_18',[25,26,27,28]]]){
 const mesh=root.getObjectByName(name),a=analyzeIslands(mesh.geometry)
 console.log(name,JSON.stringify(ids.map(id=>{const i=a.islands[id],bounds=i.bounds.clone().applyMatrix4(mesh.matrixWorld);return{id,triangles:i.triangles.length,min:bounds.min.toArray(),max:bounds.max.toArray()}}),null,2))
}
const assembly=createDoorAssembly(root)
for(const door of assembly.doors)console.log(JSON.stringify({side:door.side,pivot:door.fit.pivot.toArray(),axis:door.fit.axis.toArray(),roofSeamSamples:door.fit.samples,parts:door.parts.map(part=>({name:part.name,triangles:part.geometry.index.count/3,material:[part.material].flat().map(m=>m.name)}))},null,2))
assembly.dispose()
