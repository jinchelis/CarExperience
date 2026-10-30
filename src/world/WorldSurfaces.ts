import { PlaneGeometry } from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import type { VehiclePhysics } from '../car/VehiclePhysics.ts'
import { riverDistance, type RoadLoop } from './RoadLoop.ts'

export function createTerrainGeometry() {
  const geometry=new PlaneGeometry(152,170,76,85);geometry.rotateX(-Math.PI/2);geometry.translate(30,0,25)
  const pos=geometry.getAttribute('position')
  for(let i=0;i<pos.count;i++){const distance=riverDistance(pos.getX(i),pos.getZ(i));pos.setY(i,distance<4.5?-1.65:distance<8?-1.65+(distance-4.5)/3.5*1.57:-.08)}
  geometry.computeVertexNormals();return geometry
}

export function installWorldSurfaces(physics:VehiclePhysics,road:RoadLoop,terrain:PlaneGeometry) {
  const ribbon=road.ribbon()
  physics.world.removeCollider(physics.ground,false)
  for(const geometry of [terrain,ribbon])physics.world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(geometry.getAttribute('position').array),new Uint32Array(geometry.index!.array)).setFriction(.9))
  ribbon.dispose();physics.setSpawn(road.spawn())
}
