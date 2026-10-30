import { readCarFixture } from './read-car-fixture.mjs'
import { Box3, Vector3 } from 'three'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
const root=readCarFixture(), bounds=new Box3().setFromObject(root,true), size=bounds.getSize(new Vector3()), center=bounds.getCenter(new Vector3())
const wheels=[]
root.traverse(node=>{
 if(!/^wheel/.test(node.name))return
 const parts=[];let tire
 node.traverse(mesh=>{if(mesh.isMesh){const b=new Box3().setFromObject(mesh,true);parts.push({name:mesh.name,material:mesh.material.name,min:b.min.toArray(),max:b.max.toArray()});if(mesh.material.name==='tire')tire=mesh}})
 if(!tire)throw Error('Missing tire')
 const b=new Box3().setFromObject(tire,true), c=b.getCenter(new Vector3()), s=b.getSize(new Vector3())
 // Circle fit in the measured tire YZ plane, using unique outer tread vertices.
 const points=[],seen=new Set(),p=tire.geometry.attributes.position
 for(let i=0;i<p.count;i++){const v=new Vector3().fromBufferAttribute(p,i).applyMatrix4(tire.matrixWorld),key=v.toArray().join(',');if(!seen.has(key)){seen.add(key);if(Math.hypot(v.y-c.y,v.z-c.z)>Math.max(s.y,s.z)*.48)points.push(v)}}
 // Algebraic least-squares circle, with coordinates centered for conditioning.
 const a=Array.from({length:3},()=>[0,0,0,0]);for(const v of points){const row=[2*(v.y-c.y),2*(v.z-c.z),1],rhs=(v.y-c.y)**2+(v.z-c.z)**2;for(let i=0;i<3;i++){for(let j=0;j<3;j++)a[i][j]+=row[i]*row[j];a[i][3]+=row[i]*rhs}}
 for(let i=0;i<3;i++){const d=a[i][i];if(Math.abs(d)<1e-12)throw Error('Degenerate tire fit');for(let j=i;j<4;j++)a[i][j]/=d;for(let k=0;k<3;k++)if(k!==i){const f=a[k][i];for(let j=i;j<4;j++)a[k][j]-=f*a[i][j]}}
 c.y+=a[0][3];c.z+=a[1][3];const radius=Math.sqrt(a[2][3]+a[0][3]**2+a[1][3]**2)
 wheels.push({id:(c.z>0?'F':'R')+(c.x>0?'L':'R'),node:node.name,center:c.toArray(),radius,outerRadius:Math.max(s.y,s.z)/2,width:s.x,tireBottom:b.min.y,fitRms:Math.sqrt(points.reduce((sum,v)=>sum+(Math.hypot(v.y-c.y,v.z-c.z)-radius)**2,0)/points.length),rollingAxis:[1,0,0],localMatrix:node.matrix.toArray(),rootMatrix:node.matrixWorld.toArray(),determinant:node.matrixWorld.determinant(),parts})
})
wheels.sort((a,b)=>a.id.localeCompare(b.id));const wheel=id=>wheels.find(w=>w.id===id),axle=side=>wheel(side+'L').center.map((v,i)=>(v+wheel(side+'R').center[i])/2)
const front=axle('F'),rear=axle('R')
const report={sourceSha256:createHash('sha256').update(readFileSync('public/models/cars/2010_mercedes-benz_sls_amg.glb')).digest('hex'),coordinates:{forward:'+Z',up:'+Y',left:'+X',units:'meter-scale working assumption; GLB has no physical unit metadata'},bounds:{min:bounds.min.toArray(),max:bounds.max.toArray(),size:size.toArray(),center:center.toArray()},placement:[-center.x,-bounds.min.y,-center.z],studioGroundY:-Math.max(...size.toArray())*.0002,frontAxle:front,rearAxle:rear,wheelbase:front[2]-rear[2],frontTrack:wheel('FL').center[0]-wheel('FR').center[0],rearTrack:wheel('RL').center[0]-wheel('RR').center[0],wheels}
if(process.argv.includes('--write'))writeFileSync('docs/driving-geometry.json',JSON.stringify(report,null,2)+'\n')
console.log(JSON.stringify(report,null,2))
