import assert from 'node:assert/strict'
import RAPIER from '@dimforge/rapier3d-compat'
import { Group, Quaternion, Vector3 } from 'three'
import { CarState } from '../src/car/CarState.ts'
import { findRecoveryPose } from '../src/car/VehicleRecovery.ts'
import { VehiclePhysics } from '../src/car/VehiclePhysics.ts'
import { installEnvironmentCollision, SOLID_GROUP } from '../src/world/EnvironmentCollision.ts'
import { createNeighborhoodLayout } from '../src/world/NeighborhoodLayout.ts'
import { RoadLoop } from '../src/world/RoadLoop.ts'
import { createTerrainGeometry, installWorldSurfaces } from '../src/world/WorldSurfaces.ts'
import { WorldCameraClearance } from '../src/camera/WorldCameraClearance.ts'

const physics = await VehiclePhysics.create(), state = new CarState(), road = new RoadLoop()
const terrain = createTerrainGeometry()
const { mountains } = installWorldSurfaces(physics, road, terrain)
const layout = createNeighborhoodLayout(road)
const tree = { name: 'Tree trunk fixture', kind: 'trunk', x: 19, y: 1.25, z: 0, width: .28, height: 2.5, depth: .28, yaw: 0 }
installEnvironmentCollision(physics, [...layout.solids, ...layout.secondary, tree])
physics.update(1 / 60, state)
const { position: bridge } = road.sample(road.bridgeProgress)
const approach = road.spawn(road.bridgeProgress - 14 / road.length)
const spawn = road.spawn()
const upright = new Quaternion()
const fromSolid = name => {
  const solid = layout.solids.find(s => s.name === name)
  assert.ok(solid, name)
  return new Vector3(solid.x, .2, solid.z)
}
const samples = [
  ['normal road', spawn.position, 1],
  ['grass', new Vector3(6, 0, 7), 5],
  ['residential boundary', fromSolid('Plot 1 side wall 1'), 18],
  ['JINCHELIS', fromSolid('JINCHELIS shell'), 12],
  ['tree', new Vector3(tree.x, .2, tree.z), 20],
  ['wall', fromSolid('Plot 1 entrance wall'), 16],
  ['river', new Vector3(58, -1.5, 39), 20],
  ['bridge', bridge.clone().add(new Vector3(0, .2, 0)), 1],
  ['bridge approach', approach.position, 1],
  ['JINDEV', new Vector3(29, 1, 69), 28],
  ['perimeter', new Vector3(-46, .2, 21), 46],
  ['rolled over', spawn.position, 1, new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI)],
  ['wedged at rail', fromSolid('Bridge rail 1/0').setY(2.3), 6],
  ['below world', new Vector3(0, -10, 0)],
  ['remote from road', new Vector3(-80, 0, 130)],
]
const renderRoot = new Group()
for (const [name, position, localLimit, rotation = upright] of samples) {
  physics.reset(state, { position, rotation })
  physics.body.setLinvel({ x: 3, y: 1, z: 4 }, true)
  physics.body.setAngvel({ x: 0, y: 1, z: 1 }, true)
  state.ignition = 'RUNNING'
  state.driveDemand = 1
  const pose = findRecoveryPose(road, physics)
  if (localLimit === undefined) assert.equal(pose, undefined, name)
  else {
    assert.ok(pose && pose.position.distanceTo(position) < localLimit, name)
    const nearest = road.nearest(pose.position)
    assert.ok(Math.abs(nearest.elevation - pose.position.y) < .3, name + ' road or deck elevation')
    const forward = new Vector3(0, 0, 1).applyQuaternion(pose.rotation)
    assert.ok(Math.abs(forward.dot(nearest.tangent)) > .98, name + ' aligned to the road')
  }
  physics.reset(state, pose)
  assert.ok(new Vector3().copy(physics.body.linvel()).length() < 1e-6, name)
  assert.ok(new Vector3().copy(physics.body.angvel()).length() < 1e-6, name)
  assert.equal(state.ignition, 'RUNNING')
  assert.equal(state.driveDemand, 0)
  assert.ok(physics.render(renderRoot).every(wheel => !wheel.contact && wheel.rotation === 0), name)
  assert.ok(renderRoot.position.distanceTo((pose ?? spawn).position) < 1e-5, name)
  assert.ok(new Vector3(0, 1, 0).applyQuaternion(renderRoot.quaternion).y > .99, name)
  let maxSpeed = 0
  for (let i = 0; i < 90; i++) {
    physics.update(1 / 60, state)
    maxSpeed = Math.max(maxSpeed, new Vector3().copy(physics.body.linvel()).length())
  }
  assert.ok(maxSpeed < (pose ? 1.2 : 1.65) && physics.wheelState.every(wheel => wheel.contact), name + ' settles onto all wheels')
  state.driveDemand = .55
  for (let i = 0; i < 48; i++) physics.update(1 / 60, state)
  assert.ok(state.speed > .65, name + ' can drive after recovery')
}

const blocked = road.sample(.045)
const collider = physics.world.createCollider(RAPIER.ColliderDesc.cuboid(4, 1, 2)
  .setTranslation(blocked.position.x, 1, blocked.position.z).setCollisionGroups(SOLID_GROUP))
physics.update(1 / 60, state)
physics.reset(state, { position: blocked.position, rotation: upright })
const alternate = findRecoveryPose(road, physics)
assert.ok(alternate && alternate.position.distanceTo(blocked.position) > 3 &&
  alternate.position.distanceTo(blocked.position) < 9, 'search skips blocked positions')
assert.equal(physics.world.intersectionWithShape(alternate.position, alternate.rotation,
  new RAPIER.Cuboid(.9, .15, 2.2), RAPIER.QueryFilterFlags.ONLY_FIXED, 0xffff0002), null)
physics.world.removeCollider(collider, false)

const reversePose = road.spawn(.33)
reversePose.rotation.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI))
physics.reset(state, reversePose)
const reversed = findRecoveryPose(road, physics)
assert.ok(reversed && Math.abs(reversed.rotation.dot(reversePose.rotation)) > .99, 'uses reverse tangent when closer')

const camera = new WorldCameraClearance(physics, 2.5)
const mountainSide = new Vector3(24, 2, 63), throughHill = new Vector3(24, 9, 98)
camera.resolve(mountainSide, throughHill, 1 / 60)
assert.ok(throughHill.z < 98 || throughHill.y > 15, 'camera retracts or rises before the mountain')
const view = throughHill.clone().sub(mountainSide)
assert.ok(mountains[0].castRay(new RAPIER.Ray(mountainSide, view), 1, true) < 0, 'camera line of sight clears the mountain')
const deckAnchor = bridge.clone().add(new Vector3(0, .65, 0))
const underDeck = deckAnchor.clone().add(new Vector3(0, -10, 0))
camera.resolve(deckAnchor, underDeck, 0)
assert.ok(underDeck.y >= deckAnchor.y, 'blocked bridge view lifts overhead')
physics.dispose()
terrain.dispose()
console.log('PASS 15 recovery locations, blocked alternative, tangent directions, suspension settling, resumed driving, mountain and bridge camera clearance')
