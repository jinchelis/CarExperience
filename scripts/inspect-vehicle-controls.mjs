import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Group, Mesh, MeshStandardMaterial } from 'three'
import { readGeometry } from './read-glb-geometry.mjs'
import { analyzeIslands } from '../src/debug/GeometryIslands.ts'
import { createWiperAssembly } from '../src/car/WiperAssembly.ts'
const path='public/models/cars/2010_mercedes-benz_sls_amg.glb'
console.log('Source SHA-256',createHash('sha256').update(readFileSync(path)).digest('hex'))
for(const name of ['Object_9','Object_10','Object_29','Object_30','Object_31','Object_33','Object_34','Object_35','Object_36','Object_37','Object_45']){
 const {geometry,json,primitive}=readGeometry(name),analysis=analyzeIslands(geometry)
 console.log(JSON.stringify({name,material:json.materials[primitive.material],islands:analysis.islands.filter(i=>name!=='Object_45'||i.id>=7&&i.id<=32).map(i=>({id:i.id,triangles:i.triangles.length,min:i.bounds.min.toArray(),max:i.bounds.max.toArray()}))},null,2))
}
const root=new Group(),source=new Mesh(readGeometry('Object_45').geometry,new MeshStandardMaterial());source.name='Object_45';root.add(source)
const assembly=createWiperAssembly(root)
console.log('Wiper fits',assembly.wipers.map(w=>({id:w.id,pivot:w.pivot.toArray(),axis:w.axis.toArray(),ringError:w.ringError,triangles:w.triangles.length})))
assembly.dispose();source.geometry.dispose();source.material.dispose()
