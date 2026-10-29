import { Matrix4, Vector3, Quaternion } from 'three'
import { readGeometry } from './read-glb-geometry.mjs'
import { analyzeIslands } from '../src/debug/GeometryIslands.ts'
import { fitSteeringRim } from '../src/car/SteeringRimFit.ts'
const {geometry,json}=readGeometry(),fit=fitSteeringRim(geometry,analyzeIslands(geometry).islands[68].triangles)
const matrices=new Map();function visit(i,parent=new Matrix4()){const n=json.nodes[i],m=n.matrix?new Matrix4().fromArray(n.matrix):new Matrix4().compose(new Vector3().fromArray(n.translation??[0,0,0]),new Quaternion().fromArray(n.rotation??[0,0,0,1]),new Vector3().fromArray(n.scale??[1,1,1]));m.premultiply(parent);matrices.set(n.name,m);for(const c of n.children??[])visit(c,m)}for(const i of json.scenes[0].nodes)visit(i)
const inverse=matrices.get('Object_20').clone().invert(),candidates=[]
for(const node of json.nodes.filter(n=>n.mesh!==undefined)){
 const {geometry,primitive}=readGeometry(node.name),matrix=inverse.clone().multiply(matrices.get(node.name)),position=geometry.getAttribute('position'),analysis=analyzeIslands(geometry)
 for(const island of analysis.islands){let inside=0,total=0,lo=Infinity,hi=-Infinity;for(const t of island.triangles)for(let c=0;c<3;c++){const p=new Vector3().fromBufferAttribute(position,geometry.index?.getX(t*3+c)??t*3+c).applyMatrix4(matrix).sub(fit.pivot),depth=p.dot(fit.axis),r=p.clone().projectOnPlane(fit.axis).length();total++;if(r<0.21&&depth>-.12&&depth<.12)inside++;lo=Math.min(lo,depth);hi=Math.max(hi,depth)}
 if(inside===total)candidates.push({node:node.name,material:json.materials[primitive.material]?.name,id:island.id,triangles:island.triangles.length,center:island.center.clone().applyMatrix4(matrix).toArray().map(n=>+n.toFixed(4)),depth:[lo,hi].map(n=>+n.toFixed(4))})
 }
}
console.log(JSON.stringify(candidates,null,2))
