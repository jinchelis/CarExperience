import assert from 'node:assert/strict'
import RAPIER from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'
import { AutoCruise } from '../src/car/AutoCruise.ts'
import { CarState } from '../src/car/CarState.ts'
import { findRecoveryPose } from '../src/car/VehicleRecovery.ts'
import { VehiclePhysics } from '../src/car/VehiclePhysics.ts'
import { DioramaDetails } from '../src/world/DioramaDetails.ts'
import { installEnvironmentCollision } from '../src/world/EnvironmentCollision.ts'
import { createNeighborhoodLayout } from '../src/world/NeighborhoodLayout.ts'
import { rightLanePosition } from '../src/world/RoadLoop.ts'
import { RoadNetwork } from '../src/world/RoadNetwork.ts'
import { createTownLayout, floorHeight } from '../src/world/TownLayout.ts'
import { createTerrainGeometry, installWorldSurfaces, terrainHeight } from '../src/world/WorldSurfaces.ts'

const network = new RoadNetwork()
const { main, hillside } = network
const layout = createNeighborhoodLayout(main, network), town = createTownLayout(network)
const details = new DioramaDetails(main, [...layout.plots, ...town.buildings.map(site => ({
  ...site, height: site.floors * floorHeight, index: -1, store: !!site.sign,
}))], network)
const terrain = createTerrainGeometry(network), physics = await VehiclePhysics.create(), state = new CarState()
installWorldSurfaces(physics, network, terrain)
const trees = town.trees.map(([x, z]) => ({
  name: 'Town tree', kind: 'trunk', x, z, y: terrainHeight(terrain, x, z) + 1, width: .28, depth: .28, height: 2.2, yaw: 0,
}))
installEnvironmentCollision(physics, [...layout.solids, ...layout.secondary, ...town.solids, ...town.secondary, ...details.solids, ...trees])
const cruise = new AutoCruise(network, physics, state)
const tick = count => {
  for (let i = 0; i < count; i++) physics.update(1 / 60, state, cruise.update)
}
const axis = new Vector3(0, 1, 0)
const position = () => new Vector3().copy(physics.body.translation())

try {
  physics.world.step()
  const ray = new RAPIER.Ray(new Vector3(), new Vector3(0, -1, 0))
  const support = (point, tag) => {
    ray.origin = point.clone().addScaledVector(axis, 1.2)
    const asphalt = offset => {
      ray.origin.x = point.x + offset
      const hit = physics.world.castRay(ray, 1.7, true, RAPIER.QueryFilterFlags.ONLY_FIXED, 0xffff000d)
      return hit && hit.collider.collisionGroups() >>> 16 === 1 && Math.abs(1.2 - hit.timeOfImpact) < .13
    }
    // An exact triangle diagonal can miss in Rapier. Both adjacent millimeter probes must hit.
    assert.ok(asphalt(0) || (asphalt(-.001) && asphalt(.001)), tag)
  }
  for (let i = 0; i <= 160; i++) {
    const sample = hillside.sample(i / 160)
    assert.ok(Math.abs(sample.tangent.y) < .13)
    const side = new Vector3(sample.tangent.z, 0, -sample.tangent.x).normalize()
    for (const lane of [-2.7, 0, 2.7]) support(sample.position.clone().addScaledVector(side, lane), `Hillside asphalt ${i}/${lane}`)
  }
  const bay = network.hillsideLookout
  const lookout = hillside.sample((bay.start + bay.end) / 2)
  const side = new Vector3(lookout.tangent.z, 0, -lookout.tangent.x).normalize()
  for (const pad of [-.8, 0, .8]) support(lookout.position.clone().addScaledVector(side, bay.offset + pad), 'lookout pavement')
  physics.reset(state, network.spawn(hillside, .44))
  tick(100)
  const before = position()
  const recovered = findRecoveryPose(network, physics)
  assert.ok(recovered && recovered.position.distanceTo(before) < 4, 'nearby recovery on the hill')

  for (const direction of [1, -1]) {
    cruise.stop()
    const u = direction > 0 ? .015 : .975
    const pose = main.spawn(u)
    if (direction < 0) {
      pose.position.copy(rightLanePosition(main.sample(u), direction)).y += .08
      pose.rotation.premultiply(new Quaternion().setFromAxisAngle(axis, Math.PI))
    }
    physics.reset(state, pose)
    state.ignition = 'RUNNING'
    tick(80)
    cruise.preference = 'hill-loop'
    cruise.toggle()
    assert.equal(cruise.circuitId, 'hill-loop')
    const revision = physics.poseRevision
    const signals = new Map()
    let hillsideFrames = 0, error = 0, maxHeight = 0, offAsphalt = 0, peak, firstOff
    for (let i = 0; i < 14000 && cruise.completedCircuits < 1; i++) {
      tick(1)
      const p = position()
      assert.equal(cruise.mode, 'on', JSON.stringify({ direction, i, p, route: cruise.routeId }))
      const path = cruise.path, point = path.points[cruise.index]
      const progress = point.distance + cruise.offset
      const turn = path.turns.find(item => item.start <= progress && progress <= item.end)
      if (turn?.junction.startsWith('hill-')) {
        signals.set(turn.junction, turn.side)
        assert.equal(state.leftIndicator ? 'left' : state.rightIndicator ? 'right' : '', turn.side)
      }
      if (cruise.routeId === hillside.id) {
        maxHeight = Math.max(maxHeight, p.y)
        hillsideFrames++
        const road = hillside.nearest(p)
        if (road.progress > .16 && road.progress < .83) {
          const right = rightLanePosition(road, direction).sub(road.position).normalize()
          assert.ok(p.clone().sub(road.position).dot(right) > .45, 'holds the right lane outside the junctions')
        }
      }
      const deviation = Math.min(p.distanceTo(point.position), p.distanceTo(path.points[(cruise.index + 1) % path.points.length].position))
      if (deviation > error) { error = deviation; peak = { p, turn: turn?.junction, route: cruise.routeId } }
      if (physics.wheelState.some((wheel, k) => !wheel.contact || physics.controller.wheelGroundObject(k)?.collisionGroups() >>> 16 !== 1)) {
        offAsphalt++
        firstOff ??= { p, turn: turn?.junction, route: cruise.routeId }
      }
      for (let k = 0; k < physics.body.numColliders(); k++) {
        physics.world.contactPairsWith(physics.body.collider(k), collider => {
          assert.notEqual(collider.collisionGroups() >>> 16, 2, JSON.stringify({ p, direction, i, route: cruise.routeId }))
        })
      }
    }
    assert.equal(cruise.completedCircuits, 1)
    assert.equal(physics.poseRevision, revision)
    assert.equal(cruise.circuitId, 'hill-loop', 'selected circuit repeats')
    assert.ok(hillsideFrames > 700 && maxHeight > 2.5 && error < 2.3, JSON.stringify({ direction, error, hillsideFrames, maxHeight, offAsphalt, peak, firstOff, signals: Object.fromEntries(signals) }))
    assert.equal(offAsphalt, 0, JSON.stringify({ direction, error, hillsideFrames, maxHeight, peak, firstOff }))
    const side = direction > 0 ? 'right' : 'left'
    assert.deepEqual(Object.fromEntries(signals), { 'hill-west': side, 'hill-east': side })
    console.log('Hillside circuit', { direction, maxHeight, error, hillsideFrames, offAsphalt, peak, signals: Object.fromEntries(signals) })
  }

  cruise.stop()
  physics.reset(state, network.spawn(network.routes[2], .42))
  tick(80)
  cruise.preference = 'hill-loop'
  cruise.toggle()
  assert.equal(cruise.circuitId, 'market-loop')
  assert.equal(cruise.pendingRoute, 'hill-loop')
  const revision = physics.poseRevision
  for (let i = 0; i < 13000 && cruise.pendingRoute; i++) {
    tick(1)
    assert.equal(cruise.mode, 'on')
  }
  assert.equal(cruise.circuitId, 'hill-loop')
  assert.equal(cruise.pendingRoute, undefined)
  assert.equal(physics.poseRevision, revision)
  console.log('PASS hillside support, lookout, recovery, both directions and queued route selection')
} finally {
  physics.dispose()
  terrain.dispose()
}
