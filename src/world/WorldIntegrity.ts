import { SphereGeometry, Vector3 } from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import type { VehiclePhysics } from '../car/VehiclePhysics.ts'
import type { Solid } from './NeighborhoodLayout.ts'

// Shared by rendering, planting and physics. No independent guessed mountain boxes.
export const hills = [[24,-1,91,25,14,25],[-14,-2,106,31,19,25],[66,-2,118,30,22,28]] as const
export function createHillGeometry(segments=48,rings=24) {
  const g=new SphereGeometry(1,segments,rings),p=g.getAttribute('position')
  for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i);p.setY(i,y*(1+.07*Math.sin(x*11+z*7)+.04*Math.cos(z*17)))}
  g.computeVertexNormals();return g
}
export function hillHeight(x:number,z:number) {
  let height=0
  for(const [hx,hy,hz,sx,sy,sz] of hills){const nx=(x-hx)/sx,nz=(z-hz)/sz,r=1-nx*nx-nz*nz;if(r>0)height=Math.max(height,hy+sy*Math.sqrt(r)*(1+.07*Math.sin(nx*11+nz*7)+.04*Math.cos(nz*17)))}
  return height
}
export function installMountainCollision(physics:VehiclePhysics) {
  // Closed low-resolution surfaces follow the authored undulations, including backs/bases.
  // Terrain query group allows suspension to rest on slopes; chassis contacts all groups.
  return hills.map(([x,y,z,sx,sy,sz])=>{
    const g=createHillGeometry(32,16);g.scale(sx,sy,sz);g.translate(x,y,z)
    const collider=physics.world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(g.getAttribute('position').array),new Uint32Array(g.index!.array)).setCollisionGroups(0x0008ffff).setFriction(.9))
    g.dispose();return collider
  })
}

// Visible woodland retaining wall follows the finite landscape, outside all hill bases.
// The apron beyond is distant scenery, never presented as an accessible continuation.
export const perimeter = [[-48,-60],[-22,-62],[72,-62],[154,-51],[169,-31],[169,63],[149,104],[102,150],[-46,150],[-48,60]] as const
export function perimeterSolids():Solid[] {
  return perimeter.map((a,i)=>{const b=perimeter[(i+1)%perimeter.length]!,dx=b[0]-a[0],dz=b[1]-a[1];return {name:`Woodland retaining boundary ${i}`,kind:'wall',x:(a[0]+b[0])/2,y:.82,z:(a[1]+b[1])/2,width:.55,height:1.8,depth:Math.hypot(dx,dz)+.6,yaw:Math.atan2(dx,dz)}})
}

/** Check the full prop footprint against every nearby bend, not just its placement sample. */
export function roadsideClear(road:{nearest:(p:Vector3)=>{position:Vector3;width:number}},x:number,z:number,radius:number,margin=.65) {
  const s=road.nearest(new Vector3(x,0,z))
  return Math.hypot(x-s.position.x,z-s.position.z)>=s.width/2+radius+margin
}
