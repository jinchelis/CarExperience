import { installMountainCollision } from './WorldIntegrity.ts'
import { PlaneGeometry } from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import type { VehiclePhysics } from '../car/VehiclePhysics.ts'
import { riverDistance, type RoadLoop } from './RoadLoop.ts'

export function createTerrainGeometry() {
  const geometry=new PlaneGeometry(160,216,80,108);geometry.rotateX(-Math.PI/2);geometry.translate(30,0,44)
  const pos=geometry.getAttribute('position')
  for(let i=0;i<pos.count;i++){const distance=riverDistance(pos.getX(i),pos.getZ(i));pos.setY(i,distance<4.5?-1.65:distance<8?-1.65+(distance-4.5)/3.5*1.57:-.08)}
  geometry.computeVertexNormals();return geometry
}

/** Walkable beveled shoulders join the raised road to terrain without a chassis-catching ledge. */
export function createVergeGeometry(road:RoadLoop,side:number){
  const g=road.ribbon(1.4,side*4.7),p=g.getAttribute('position')
  for(let i=0;i<p.count;i++){const outer=i%2===(side>0?1:0);if(outer)p.setY(i,p.getY(i)>.15?p.getY(i)-.055:-.08)}
  g.computeVertexNormals();return g
}

export function installWorldSurfaces(physics:VehiclePhysics,road:RoadLoop,terrain:PlaneGeometry) {
  const ribbon=road.ribbon()
  physics.world.removeCollider(physics.ground,false)
  for(const [index,geometry] of [terrain,ribbon].entries())physics.world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(geometry.getAttribute('position').array),new Uint32Array(geometry.index!.array)).setFriction(.9).setCollisionGroups(index===0?0x0008ffff:0x0001ffff))
  for(const side of [-1,1]){const g=createVergeGeometry(road,side);physics.world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(g.getAttribute('position').array),new Uint32Array(g.index!.array)).setFriction(.9).setCollisionGroups(0x0004ffff));g.dispose()}
  const mountains=installMountainCollision(physics)
  ribbon.dispose();physics.setSpawn(road.spawn())
  return {mountains}
}
