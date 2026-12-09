import assert from 'node:assert/strict'
import { CubicBezierCurve3, Quaternion, Vector3 } from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import { CarState } from '../src/car/CarState.ts'
import { VehiclePhysics } from '../src/car/VehiclePhysics.ts'
import { findRecoveryPose } from '../src/car/VehicleRecovery.ts'
import { installEnvironmentCollision } from '../src/world/EnvironmentCollision.ts'
import { createNeighborhoodLayout, localPoint } from '../src/world/NeighborhoodLayout.ts'
import { RoadNetwork } from '../src/world/RoadNetwork.ts'
import { createTownLayout, inFootprint } from '../src/world/TownLayout.ts'
import { createTerrainGeometry, installWorldSurfaces } from '../src/world/WorldSurfaces.ts'

const network = new RoadNetwork()
const [main, east, market, hillside] = network.routes
const town = createTownLayout(network), original = createNeighborhoodLayout(main, network)
const terrain = createTerrainGeometry(network), physics = await VehiclePhysics.create(), state = new CarState()
installWorldSurfaces(physics, network, terrain)
const trees = town.trees.map(([x, z]) => ({ name: 'Town tree', kind: 'trunk', x, z, y: 1, height: 2, width: .23, depth: .23, yaw: 0 }))
const solids = [...original.solids, ...town.solids, ...trees]
const installed = installEnvironmentCollision(physics, [...solids, ...original.secondary, ...town.secondary])
const tick = (count = 1) => { for (let i = 0; i < count; i++) physics.update(1 / 60, state) }
const rotation = tangent => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(tangent.x, tangent.z))
const pose = (position, tangent) => ({ position: position.clone().add(new Vector3(0, .08, 0)), rotation: rotation(tangent) })
const center = new Vector3()
const measurements = []
try {
  assert.equal(network.junctions.length, 6)
  assert.equal(network.routes.length, 4)
  assert.equal(original.plots.length, 26)
  const support = new RAPIER.Ray(new Vector3(), { x: 0, y: -1, z: 0 })
  physics.world.step()
  for (const route of [east, market]) {
    for (let i = 0; i <= 150; i++) {
      const s = route.sample(i / 150)
      const speedLimit = route.id === 'east-bypass' ? 9.3 : 6.65
      assert.ok(Number.isFinite(s.curvature) && s.recommendedSpeed > 2 && s.recommendedSpeed <= speedLimit)
      const side = new Vector3(s.tangent.z, 0, -s.tangent.x)
      for (const lane of [-2.4, 0, 2.4]) {
        center.copy(s.position).addScaledVector(side, lane)
        support.origin.set(center.x, 2, center.z)
        const hit = physics.world.castRay(support, 3, true, RAPIER.QueryFilterFlags.ONLY_FIXED, 0xffff000d)
        assert.equal(hit?.collider.collisionGroups() >>> 16, 1, `missing asphalt ${route.id}/${i}/${lane}`)
        assert.ok(Math.abs(2 - hit.timeOfImpact - s.elevation) < .01)
        const blocking = solids.find(solid => inFootprint(solid, center.x, center.z, .13))
        assert.ok(!blocking, `road clutter: ${route.id}/${i} ${blocking?.name}`)
      }
    }
  }
  for (const { id, parent, branch } of network.junctions) {
    assert.ok(parent.route.sample(parent.progress).position.distanceTo(branch.route.sample(branch.progress).position) < .001, id)
  }

  // Test-only waypoint steering uses the actual vehicle and suspension at every step.
  function traverse(name, points, speed = 3.3, lookahead = 3.9) {
    physics.reset(state, pose(points[0], points[1].clone().sub(points[0])))
    tick(85)
    state.ignition = 'RUNNING'
    let index = 0, maxError = 0, missed = 0, grass = 0
    for (let step = 0; step < points.length * 125 && index < points.length - 4; step++) {
      center.copy(physics.body.translation())
      let nearest = index, best = Infinity
      for (let i = index; i < Math.min(points.length, index + 15); i++) {
        const distance = points[i].distanceToSquared(center)
        if (distance < best) { nearest = i; best = distance }
      }
      index = nearest
      let target = index + 1
      while (target < points.length - 1 && points[target].distanceTo(center) < lookahead) target++
      const aim = points[target].clone().sub(center), q = new Quaternion().copy(physics.body.rotation())
      const forward = new Vector3(0, 0, 1).applyQuaternion(q)
      const angle = Math.atan2(forward.z * aim.x - forward.x * aim.z, forward.x * aim.x + forward.z * aim.z)
      const steer = Math.atan2(2 * 2.81 * Math.sin(angle), Math.max(3, aim.length()))
      state.steeringInput = Math.max(-1, Math.min(1, steer / (28 * Math.PI / 180) * (1 + Math.abs(state.speed) / 12)))
      state.driveDemand = Math.max(0, Math.min(.55, (speed - state.speed) * .5))
      state.brake = Math.max(0, (state.speed - speed - .2) * .18)
      tick()
      maxError = Math.max(maxError, Math.sqrt(best))
      if (!physics.wheelState.every(wheel => wheel.contact)) missed++
      if (physics.wheelState.some((_, i) => physics.controller.wheelGroundObject(i)?.collisionGroups() >>> 16 === 8)) grass++
      assert.ok(maxError < 1.8, `${name} left route at waypoint ${index}/${points.length}: ${maxError} m`)
    }
    assert.ok(index >= points.length - 4, `${name} stalled at ${index}/${points.length}`)
    assert.equal(missed, 0, `${name} suspension support`)
    assert.equal(grass, 0, `${name} wheels remain on asphalt or paved shoulders`)
    measurements.push({ name, maxError: +maxError.toFixed(2), missed, grass })
  }
  for (const route of [east, market, hillside]) {
    const points = Array.from({ length: Math.ceil(route.length) + 1 }, (_, i) => route.sample(i / Math.ceil(route.length)).position)
    traverse(route.id + ' forward', points)
    traverse(route.id + ' opposite', [...points].reverse())
  }
  for (const { id, parent, branch } of network.junctions) {
    const entryDirection = branch.progress === 0 ? 1 : -1
    for (const approach of [-1, 1]) {
      const p = d => parent.route.sample(parent.progress + d / parent.route.length).position
      const b = d => branch.route.sample(branch.progress + d * entryDirection / branch.route.length).position
      const start = p(approach * 9), end = b(9)
      const handle = Math.min(5.5, start.distanceTo(end) * .47)
      const incoming = p(approach * 8.7).sub(start).normalize(), outgoing = b(9.3).sub(end).normalize()
      const turn = id.startsWith('hill-')
        ? new CubicBezierCurve3(start, start.clone().addScaledVector(incoming, handle), end.clone().addScaledVector(outgoing, -handle), end)
        : new CubicBezierCurve3(start, start.clone().lerp(p(0), .62), end.clone().lerp(b(0), .62), end)
      // The hillside mouth is only 14 m from the other end of East Bypass.
      // Clamp the fixture length before sampling so its first waypoints are distinct.
      const room = parent.route.closed ? 23 : (approach < 0 ? parent.progress : 1 - parent.progress) * parent.route.length
      const lead = Math.min(23, Math.floor(room - .6))
      const points = [...Array.from({ length: lead - 9 }, (_, i) => p(approach * (lead - i))), ...turn.getSpacedPoints(15),
        ...Array.from({ length: 14 }, (_, i) => b(i + 10))]
      const hillsideMouth = id.startsWith('hill-')
      traverse(`${id} ${approach > 0 ? 'westbound approach' : 'eastbound approach'}`, points,
        hillsideMouth ? 2.55 : 3.3, hillsideMouth ? 2.8 : 3.9)
      traverse(`${id} return ${approach}`, [...points].reverse(), hillsideMouth ? 2.55 : 3.3, hillsideMouth ? 2.8 : 3.9)
    }
  }
  const turnout = main.sample(.202)
  support.origin.set(turnout.position.x - turnout.tangent.z * 6, 2, turnout.position.z + turnout.tangent.x * 6)
  assert.equal(physics.world.castRay(support, 3, true, RAPIER.QueryFilterFlags.ONLY_FIXED, 0xffff000d).collider.collisionGroups() >>> 16, 1)
  const turnoutPath = Array.from({ length: 42 }, (_, i) => {
    const s = main.sample(.137 + i * .00295)
    const blend = Math.max(0, Math.min(1, (s.progress - network.turnout.start) / (network.turnout.end - network.turnout.start)))
    return s.position.addScaledVector(new Vector3(s.tangent.z, 0, -s.tangent.x).normalize(),
      -1.6 - 3.85 * Math.sin(Math.PI * blend) ** 2)
  })
  traverse('JINDEV turnout entry and exit', turnoutPath)

  const bay = network.hillsideLookout
  const bayPath = Array.from({ length: 46 }, (_, i) => {
    const progress = bay.end + .09 - i * (bay.end - bay.start + .18) / 45
    const sample = hillside.sample(progress)
    const blend = Math.max(0, Math.min(1, (progress - bay.start) / (bay.end - bay.start)))
    const side = new Vector3(sample.tangent.z, 0, -sample.tangent.x).normalize()
    return sample.position.addScaledVector(side, 1.62 + (bay.offset - 1.62) * Math.sin(Math.PI * blend) ** 2)
  })
  traverse('Canal lookout pull-in and exit', bayPath, 2.55, 2.8)

  const recoveries = [
    ['original loop', main.sample(.05).position, main, 2],
    ['east bypass', east.sample(.34).position, east, 2],
    ['Market Lane', market.sample(.65).position, market, 2],
    ['shopping street', new Vector3(-13, .2, 38), main, 20],
    ['riverside park', new Vector3(71, .2, 71), main, 22],
    ['JINDEV lookout', new Vector3(33, .2, 56), main, 17],
    ['east perimeter', new Vector3(165, .2, 12), east, 14],
  ]
  for (const [name, position, route, distance] of recoveries) {
    physics.reset(state, pose(position, new Vector3(0, 0, 1)))
    const recovery = findRecoveryPose(network, physics)
    assert.ok(recovery && recovery.position.distanceTo(position) < distance, name)
    assert.equal(network.nearest(recovery.position).route, route, name)
    physics.reset(state, recovery)
    tick(120)
    assert.ok(physics.wheelState.every(wheel => wheel.contact), name)
  }

  for (const name of ['Hana Coffee', 'Mugi Cycle Repair', 'Aoba Court']) {
    const { solid, collider } = installed.find(entry => entry.solid.name === name)
    const outside = localPoint(solid, solid.width * .17, solid.depth / 2 + 5.4)
    const direction = new Vector3(solid.x - outside.x, 0, solid.z - outside.z).normalize()
    physics.reset(state, pose(new Vector3(outside.x, .08, outside.z), direction))
    tick(90)
    state.ignition = 'RUNNING'
    let contact = false
    for (let i = 0; i < 260; i++) {
      state.driveDemand = .65
      tick()
      for (let j = 0; j < physics.body.numColliders(); j++)
        physics.world.contactPair(physics.body.collider(j), collider, () => { contact = true })
    }
    assert.ok(contact, `${name} did not block the car`)
    assert.ok(!inFootprint(solid, physics.body.translation().x, physics.body.translation().z), `${name} passed through`)
  }
  console.log('PASS town roads, junctions, collision footprints, powered shop/apartment impacts and seven recovery locations', measurements)
} finally {
  physics.dispose()
  terrain.dispose()
}
