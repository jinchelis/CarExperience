import { Vector3 } from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import type { VehiclePhysics } from '../car/VehiclePhysics.ts'
import type { Solid } from './NeighborhoodLayout.ts'
import { createJindevGeometry } from './JindevTerrain.ts'

export { hillHeight } from './JindevTerrain.ts'

export function installMountainCollision(physics: VehiclePhysics) {
  const terrain = createJindevGeometry()
  const collider = physics.world.createCollider(RAPIER.ColliderDesc.trimesh(
    new Float32Array(terrain.getAttribute('position').array), new Uint32Array(terrain.index!.array),
    RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES).setCollisionGroups(0x0008ffff).setFriction(.9))
  terrain.dispose()
  return [collider]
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
