import RAPIER from '@dimforge/rapier3d-compat'
import type { VehiclePhysics } from '../car/VehiclePhysics.ts'
import type { Solid } from './NeighborhoodLayout.ts'

/** Chassis collides with these solids; suspension rays only use road/terrain/paving. */
export const SOLID_GROUP = 0x0002ffff
export function installEnvironmentCollision(physics:VehiclePhysics,solids:readonly Solid[]) {
  return solids.map(s=>{const desc=s.kind==='trunk'?RAPIER.ColliderDesc.cylinder(s.height/2,s.width/2):RAPIER.ColliderDesc.cuboid(s.width/2,s.height/2,s.depth/2)
    const a=s.yaw/2,b=(s.pitch??0)/2
    const collider=physics.world.createCollider(desc.setTranslation(s.x,s.y,s.z).setRotation({x:Math.cos(a)*Math.sin(b),y:Math.sin(a)*Math.cos(b),z:-Math.sin(a)*Math.sin(b),w:Math.cos(a)*Math.cos(b)}).setFriction(s.kind==='secondary'?.9:.35).setCollisionGroups(s.kind==='secondary'?0x0004ffff:SOLID_GROUP))
    return {solid:s,collider}
  })
}
