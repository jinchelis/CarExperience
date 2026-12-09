import { perimeterSolids } from './WorldIntegrity.ts'
import { Vector3 } from 'three'
import { riverDistance, riverPoints, type RoadLoop } from './RoadLoop.ts'
import type { RoadNetwork } from './RoadNetwork.ts'
import { residentialAdditions } from './ResidentialKit.ts'

export type SolidKind = 'architecture' | 'wall' | 'trunk' | 'bridge' | 'riverbank' | 'secondary'
export interface Solid { name: string; kind: SolidKind; x: number; y: number; z: number; width: number; height: number; depth: number; yaw: number; pitch?:number }
export interface Plot { x: number; z: number; yaw: number; width: number; depth: number; height: number; store: boolean; index: number }
export const localPoint = (p: {x:number;z:number;yaw:number}, x:number,z:number) => ({x:p.x+x*Math.cos(p.yaw)+z*Math.sin(p.yaw),z:p.z-x*Math.sin(p.yaw)+z*Math.cos(p.yaw)})
export const roadDistance = (road: Pick<RoadLoop, 'nearest'> | RoadNetwork,x:number,z:number) => {const p=road.nearest(new Vector3(x,0,z)).position;return Math.hypot(p.x-x,p.z-z)}
export function createNeighborhoodLayout(road:RoadLoop, network?: RoadNetwork) {
  const plots:Plot[]=[],solids:Solid[]=perimeterSolids(),secondary:Solid[]=[]
  const anchors=[[-11,2],[-11,14],[-10,25],[11,10],[14,24],[-25,8],[-25,23],[2,49],[19,54],[30,30],[39,31],[88,39],[91,53],[70,5],[53,-21],[34,-31],[16,-44],[-4,-45],[-25,-23],[-25,-8],[-25,37],[11,-8],[27,13],[42,16],[92,21],[79,-12],[63,-25],[34,-45]]
  // Keep parcels clear of the south entrance and the hillside approach.
  if (network) { anchors[12] = [102, 51]; anchors[13] = [73, 7]; anchors[25] = [79, -16] }
  anchors.forEach(([x,z],index)=>{
    const near=road.nearest(new Vector3(x!,0,z!)).position,store=index===2
    const p:Plot={x:x!,z:z!,yaw:store?Math.PI/2:Math.atan2(near.x-x!,near.z-z!),width:store?8:index%7===5?8:6,depth:store?6:5.4,height:store?3.8:index%7===5?8.1:5.4,store,index}
    // Test the entire eave envelope, not merely the building origin.
    if(!store&&[-1,0,1].some(a=>[-1,0,1].some(b=>{const q=localPoint(p,a*(p.width/2+.6),b*(p.depth/2+.6));return roadDistance(road,q.x,q.z)<5.65||riverDistance(q.x,q.z)<8})))return
    plots.push(p)
    secondary.push({name:`Plot ${index} paving`,kind:'secondary',x:p.x,y:-.115,z:p.z,width:p.width+2,height:.1,depth:p.depth+4,yaw:p.yaw})
    const gate=localPoint(p,store?0:p.width/4,p.depth/2+1.7),nearGate=road.nearest(new Vector3(gate.x,0,gate.z)).position,dx=gate.x-nearGate.x,dz=gate.z-nearGate.z,distance=Math.hypot(dx,dz),length=Math.max(.1,distance-4.1)
    const rise=nearGate.y+.065
    secondary.push({name:`Plot ${index} driveway`,kind:'secondary',x:gate.x-dx/distance*length/2,y:(nearGate.y-.065)/2-.05,z:gate.z-dz/distance*length/2,width:store?7:2.9,height:.1,depth:Math.hypot(length,rise),yaw:Math.atan2(dx,dz),pitch:Math.atan2(rise,length)})
    solids.push({name:store?'JINCHELIS shell':`House ${index}`,kind:'architecture',...p,y:p.height/2,height:p.height,yaw:p.yaw})
    if(!store)for(const side of [-1,1]){const q=localPoint(p,side*(p.width/2+1),0);solids.push({name:`Plot ${index} side wall ${side}`,kind:'wall',...q,y:.55,width:.18,height:1.1,depth:p.depth+2,yaw:p.yaw})}
    if(!store){const q=localPoint(p,-p.width/4,p.depth/2+1.3);solids.push({name:`Plot ${index} entrance wall`,kind:'wall',...q,y:.55,width:p.width/2,height:1.1,depth:.18,yaw:p.yaw})}
    if (!store) for (const part of residentialAdditions(index,p.width,p.depth)) {
      const q = localPoint(p,part.x,part.z)
      solids.push({ ...part, ...q, name: `Plot ${index} ${part.name}`, yaw: p.yaw, kind: 'architecture' })
    }
  })
  const center=road.bridgeProgress*road.length
  for(let d=-14;d<=14;d+=2){const s=road.sample((center+d)/road.length),yaw=Math.atan2(s.tangent.x,s.tangent.z);for(const side of [-1,1]){const x=s.position.x+s.tangent.z*side*5.1,z=s.position.z-s.tangent.x*side*5.1;solids.push({name:`Bridge rail ${side}/${d}`,kind:'bridge',x,y:s.position.y+.6,z,width:.16,height:1.2,depth:2.25,yaw})}}
  // Mitered bank offsets meet at every bend; caps close both canal ends.
  const banks=[-1,1].map(side=>riverPoints.map((p,i)=>{
    const normal=(a:readonly number[],b:readonly number[])=>{const dx=b[0]!-a[0]!,dz=b[1]!-a[1]!,l=Math.hypot(dx,dz);return {x:dz/l,z:-dx/l}}
    const n=normal(riverPoints[Math.max(0,i-1)]!,riverPoints[Math.min(riverPoints.length-1,i+1)]!)
    const edge=i===0?n:normal(riverPoints[i-1]!,p),dot=n.x*edge.x+n.z*edge.z
    return {x:p[0]+n.x*side*8/dot,z:p[1]+n.z*side*8/dot}
  }))
  const fence=(a:{x:number;z:number},b:{x:number;z:number},name:string)=>{
    const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz),count=Math.ceil(length/2),step=length/count
    for(let j=0;j<count;j++){
      const d=(j+.5)/count,x=a.x+dx*d,z=a.z+dz*d
      // Only the actual bridge/shoulder opening is left free, not a broad 7.2m gap.
      if(roadDistance(road,x,z)<5.55)continue
      solids.push({name:`Canal fence ${name}/${j}`,kind:'riverbank',x,y:.55,z,width:.16,height:1.1,depth:step+.12,yaw:Math.atan2(dx,dz)})
    }
  }
  banks.forEach((bank,side)=>{for(let i=1;i<bank.length;i++)fence(bank[i-1]!,bank[i]!,`${i}/${side}`)})
  fence(banks[0]![0]!,banks[1]![0]!,'head cap');fence(banks[0]!.at(-1)!,banks[1]!.at(-1)!,'tail cap')
  // Back-lot paths must not cut through another house or invent a second canal crossing.
  const clearSecondary=secondary.filter(s=>{
    if(!s.name.endsWith('driveway'))return true
    const owner=Number(s.name.split(' ')[1])
    for(let d=-s.depth/2;d<=s.depth/2;d+=.4)for(const side of [-1,0,1]){
      const q=localPoint(s,side*s.width/2,d)
      if(riverDistance(q.x,q.z)<8)return false
      if(plots.some(p=>{if(p.index===owner)return false;const dx=q.x-p.x,dz=q.z-p.z;return Math.abs(dx*Math.cos(p.yaw)-dz*Math.sin(p.yaw))<p.width/2+1.2&&Math.abs(dx*Math.sin(p.yaw)+dz*Math.cos(p.yaw))<p.depth/2+1.6}))return false
    }
    return true
  })
  return {plots,solids,secondary:clearSecondary}
}
