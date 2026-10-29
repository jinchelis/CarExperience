import { fitNeedle } from '../src/car/NeedleAssembly.ts'
import { readGeometry } from './read-glb-geometry.mjs'
import { analyzeIslands } from '../src/debug/GeometryIslands.ts'
const {json}=readGeometry()
console.log('Interior hierarchy', JSON.stringify(json.nodes.filter(n => /interior|start|button|gauge/i.test(n.name)).map(n => ({...n, children: n.children?.map(i => json.nodes[i].name)})), null, 2))
console.log('Material names', json.materials.map(m => m.name).join(', '))
for(const node of json.nodes.filter(n=>n.mesh!==undefined)){
 const mesh=json.meshes[node.mesh]
 for(const p of mesh.primitives){const material=json.materials[p.material]?.name;if(!/int_display|int_needles|interior_5/.test(material??''))continue
 const {geometry}=readGeometry(node.name),{islands}=analyzeIslands(geometry)
 console.log(JSON.stringify({node:node.name,material,primitives:mesh.primitives.length,attributes:p.attributes,materialDefinition:json.materials[p.material],transform:node,islandCount:islands.length,islands:islands.map(i=>({id:i.id,triangles:i.triangles.length,min:i.bounds.min.toArray(),max:i.bounds.max.toArray(),size:i.size.toArray()}))},null,2))
 }
}

const face=readGeometry('Object_20').geometry, faceIslands=analyzeIslands(face).islands
const needles=readGeometry('Object_25').geometry
for(const island of analyzeIslands(needles).islands){
 const faceId=island.id===1?87:88, fit=fitNeedle(needles,island.triangles,face,faceIslands[faceId].triangles)
 console.log('Needle fit', {id:island.id, identity:island.id===1?'tachometer (x1000/min atlas patch)':'speedometer (km/h atlas patch)', faceIsland:faceId, backingIsland:island.id===1?0:1, pivot:fit.pivot.toArray(),axis:fit.axis.toArray(),zeroAngle:fit.zeroAngle,planeError:fit.planeError})
}
