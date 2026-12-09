import assert from 'node:assert/strict'
import RAPIER from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'
import { AutoCruise } from '../src/car/AutoCruise.ts'
import { CarState } from '../src/car/CarState.ts'
import { noseLength } from '../src/car/CruiseObstacle.ts'
import { chassisBoxes } from '../src/car/DrivingConfig.ts'
import { findRecoveryPose } from '../src/car/VehicleRecovery.ts'
import { VehiclePhysics } from '../src/car/VehiclePhysics.ts'
import { canalLevel } from '../src/world/CanalWater.ts'
import { DioramaDetails } from '../src/world/DioramaDetails.ts'
import { installEnvironmentCollision } from '../src/world/EnvironmentCollision.ts'
import { createNeighborhoodLayout } from '../src/world/NeighborhoodLayout.ts'
import { rightLanePosition } from '../src/world/RoadLoop.ts'
import { RoadNetwork } from '../src/world/RoadNetwork.ts'
import { createTownLayout, floorHeight, inFootprint } from '../src/world/TownLayout.ts'
import { WildlifeCrossings } from '../src/world/WildlifeCrossings.ts'
import { createTerrainGeometry, installWorldSurfaces } from '../src/world/WorldSurfaces.ts'

const network = new RoadNetwork()
const [main, east] = network.routes
const physics = await VehiclePhysics.create(), state = new CarState(), terrain = createTerrainGeometry()
const neighborhood = createNeighborhoodLayout(main, network), town = createTownLayout(network)
const details = new DioramaDetails(main, [...neighborhood.plots,
  ...town.buildings.map(plot => ({ ...plot, height: plot.floors * floorHeight, index: -1, store: !!plot.sign }))], network)
const solids = [...neighborhood.solids, ...town.solids, ...details.solids]
installWorldSurfaces(physics, network, terrain)
installEnvironmentCollision(physics, [...solids, ...neighborhood.secondary, ...town.secondary])
state.ignition = 'RUNNING'
const axis = new Vector3(0, 1, 0)
const position = () => new Vector3().copy(physics.body.translation())
const dt = 1 / 60

function setup(route, progress, reverse = false, automatic = false) {
  const wildlife = new WildlifeCrossings(network, automatic)
  const cruise = new AutoCruise(network, physics, state, wildlife)
  const pose = network.spawn(route, progress)
  if (reverse) {
    pose.position.copy(rightLanePosition(route.sample(progress), -1)).y += .08
    pose.rotation.premultiply(new Quaternion().setFromAxisAngle(axis, Math.PI))
  }
  physics.reset(state, pose)
  const tick = (count = 1) => { for (let step = 0; step < count; step++) physics.update(dt, state, cruise.update) }
  tick(75)
  return { wildlife, cruise, tick }
}

try {
  const manual = setup(main, .500)
  const [manualZone] = manual.wildlife.zones
  const swimmers = manual.wildlife.root.children.slice(-2)
  const waterBefore = swimmers.map(bird => [bird.position.clone(), bird.rotation.y])
  assert.equal(manualZone.phase, 'idle')
  manual.tick(120)
  assert.equal(manualZone.phase, 'idle')
  assert.ok(swimmers.every((bird, i) => bird.position.y === canalLevel && bird.position.distanceTo(waterBefore[i][0]) > .15))
  assert.ok(swimmers.some((bird, i) => Math.abs(bird.rotation.y - waterBefore[i][1]) > .02))
  assert.ok(manual.wildlife.request(manualZone.id))
  manual.tick(150)
  assert.equal(manualZone.phase, 'waiting')
  state.driveDemand = .6
  let passed = false
  for (let step = 0; step < 380 && !passed; step++) {
    manual.tick()
    assert.equal(state.brake, 0)
    assert.equal(state.driveDemand, .6)
    assert.equal(manual.cruise.mode, 'off')
    assert.equal(manualZone.phase, 'waiting')
    assert.equal(manualZone.occupying, 0)
    passed = position().sub(manualZone.center).dot(manualZone.tangent) > 4
  }
  assert.ok(passed, 'manual driving passes a waiting flock')

  const tooClose = setup(main, .508)
  assert.ok(tooClose.wildlife.request('sakura-canal'))
  tooClose.tick(150)
  tooClose.cruise.toggle()
  for (let step = 0; step < 210; step++) {
    tooClose.tick()
    assert.equal(tooClose.cruise.mode, 'on')
    assert.equal(tooClose.wildlife.zones[0].phase, 'waiting')
  }
  assert.ok(position().sub(tooClose.wildlife.zones[0].center).dot(tooClose.wildlife.zones[0].tangent) > 0)

  const interrupted = setup(east, .205)
  const secondSite = interrupted.wildlife.zones[1]
  interrupted.wildlife.request(secondSite.id)
  interrupted.cruise.toggle()
  for (let i = 0; i < 900 && secondSite.phase !== 'reserved'; i++) interrupted.tick()
  assert.equal(secondSite.phase, 'reserved')
  interrupted.cruise.stop()
  interrupted.tick()
  assert.equal(secondSite.phase, 'waiting')
  assert.equal(secondSite.occupying, 0)
  assert.equal(state.brake, 0)

  const active = setup(main, .32)
  const [crossing] = active.wildlife.zones
  assert.ok(active.wildlife.request(crossing.id))
  active.cruise.toggle()
  for (let step = 0; step < 2000 && !crossing.occupying; step++) active.tick()
  assert.ok(crossing.occupying > 0 && active.cruise.yieldingToWildlife)

  // Measure the whole chassis against the crossing's longitudinal boundaries.
  function clearanceFromCrossing({ position, rotation }) {
    const localTangent = crossing.tangent.clone().applyQuaternion(rotation.clone().invert())
    const offset = position.clone().sub(crossing.center).dot(crossing.tangent)
    const intervals = chassisBoxes.map(({ center, half }) => {
      const midpoint = offset + new Vector3(...center).dot(localTangent)
      const extent = half.reduce((sum, value, i) => sum + value * Math.abs(localTangent.getComponent(i)), 0)
      return [midpoint - extent, midpoint + extent]
    })
    return Math.max(Math.min(...intervals.map(([min]) => min)), -Math.max(...intervals.map(([, max]) => max))) -
      crossing.halfLength
  }

  const nearCrossing = main.spawn(.515)
  for (const direction of [1, -1]) {
    const approach = main.spawn(.515)
    approach.position.addScaledVector(crossing.tangent, -direction * 1.4)
    if (direction < 0) approach.rotation.premultiply(new Quaternion().setFromAxisAngle(axis, Math.PI))
    physics.reset(state, approach)
    const unchecked = findRecoveryPose(network, physics)
    assert.ok(unchecked && clearanceFromCrossing(unchecked) < 0, 'fixture reproduces a chassis overlap')
    const recovery = findRecoveryPose(network, physics, active.wildlife)
    assert.ok(recovery && clearanceFromCrossing(recovery) > 0, 'occupied crossing stays clear of the full chassis')
    assert.ok(recovery.position.distanceTo(approach.position) < 5, 'recovery stays nearby')
    assert.ok(new Vector3(0, 0, 1).applyQuaternion(recovery.rotation).dot(crossing.tangent) * direction > .95)
    const sample = main.nearest(recovery.position)
    const laneOffset = rightLanePosition(sample, direction).sub(sample.position)
    assert.ok(recovery.position.clone().sub(sample.position).dot(laneOffset) > 0, 'recovery stays in the right lane')
  }
  active.cruise.stop()
  for (let step = 0; step < 1000 && crossing.occupying; step++) active.tick()
  assert.equal(crossing.occupying, 0)
  physics.reset(state, nearCrossing)
  assert.deepEqual(findRecoveryPose(network, physics, active.wildlife), findRecoveryPose(network, physics),
    'an empty crossing has no effect on recovery')

  for (const { road, start, reverse, id } of [
    { road: main, start: .32, reverse: false, id: 'sakura-canal' },
    { road: east, start: .205, reverse: false, id: 'east-garden' },
    { road: east, start: .625, reverse: true, id: 'east-garden' },
  ]) {
    const { wildlife, cruise, tick } = setup(road, start, reverse)
    const zone = wildlife.zones.find(zone => zone.id === id)
    assert.ok(wildlife.request(id))
    cruise.toggle()
    assert.equal(cruise.mode, 'on')
    const phases = new Set()
    let detected, stopped, clearAt, resumed, peakBrake = 0, beforeSpeed = 0, maxOccupancy = 0, followerHold = false
    let ticks = 0, minNoseGap = Infinity, maxSpeed = 0, maxGroundError = 0
    const down = new RAPIER.Ray(new Vector3(), new Vector3(0, -1, 0))
    for (; ticks < 2900 && !resumed; ticks++) {
      tick()
      const p = position()
      const gap = -p.clone().sub(zone.center).dot(zone.tangent) * (reverse ? -1 : 1) - zone.halfLength - noseLength
      phases.add(zone.phase)
      maxSpeed = Math.max(maxSpeed, state.speed)
      if (cruise.yieldingToWildlife && !detected) detected = { time: ticks * dt, kmh: beforeSpeed * 3.6, gap }
      if (detected && !clearAt) {
        minNoseGap = Math.min(minNoseGap, gap)
        assert.ok(gap > .25, JSON.stringify({ id, reverse, ticks, gap, phase: zone.phase, speed: state.speed }))
        assert.equal(state.driveDemand, 0, JSON.stringify({ id, reverse, ticks, gap, phase: zone.phase,
          mode: cruise.mode, speed: state.speed, detected, stopped }))
        peakBrake = Math.max(peakBrake, (beforeSpeed - state.speed) / dt)
      }
      if (cruise.yieldingToWildlife && Math.abs(state.speed) < .1 && !stopped)
        stopped = { time: ticks * dt, position: p, gap }
      const occupancy = zone.occupying
      if (occupancy || zone.phase === 'crossing') {
        assert.ok(stopped && state.speed < .13, `Birds crossed before car stopped at ${id}`)
        assert.equal(cruise.mode, 'obstacle')
        assert.equal(cruise.yieldingToWildlife, true)
        maxOccupancy = Math.max(maxOccupancy, occupancy)
        if (maxOccupancy > occupancy && occupancy > 0) followerHold = true
      }
      if (zone.phase === 'returning' && clearAt === undefined) clearAt = ticks * dt
      if (clearAt !== undefined && cruise.mode === 'on') resumed = ticks * dt
      beforeSpeed = state.speed
      for (const { root } of zone.birds) {
        assert.ok(!solids.some(solid => inFootprint(solid, root.position.x, root.position.z, .22)),
          `Bird intersects a solid at ${id}: ${root.position.toArray()}`)
        if (ticks % 6 === 0) {
          down.origin = root.position.clone().addScaledVector(axis, 1)
          const ground = physics.world.castRay(down, 2, true, RAPIER.QueryFilterFlags.ONLY_FIXED, 0xffff000d)
          assert.ok(ground)
          maxGroundError = Math.max(maxGroundError, Math.abs(ground.timeOfImpact - 1))
        }
      }
    }
    const report = { id, reverse, phases: [...phases], detected, stopped, minNoseGap, maxOccupancy,
      peakBrake, maxKmh: maxSpeed * 3.6, maxGroundError, clearAt, resumed, ticks }
    console.log('Wildlife yield', report)
    assert.ok(detected && stopped && resumed && resumed - clearAt >= .74, JSON.stringify(report))
    assert.ok(detected.gap > stopped.gap + 1 && peakBrake < 4)
    assert.ok(maxGroundError < .09)
    const eye = stopped.position.clone().addScaledVector(axis, 1.2)
    const target = zone.center.clone().addScaledVector(axis, .35).sub(eye)
    const occlusion = physics.world.castRay(new RAPIER.Ray(eye, target.clone().normalize()), target.length(),
      true, RAPIER.QueryFilterFlags.ONLY_FIXED, 0xffff0002)
    assert.equal(occlusion, null, 'the crossing is visible from the yielding position')
    // The new hillside junction limits speed on the approach before East Garden.
    if (road === east && !reverse) assert.ok(detected.kmh > 26, 'exercises yielding at East Bypass approach speed')
    assert.equal(maxOccupancy, zone.birds.length)
    if (zone.birds.length > 1) assert.ok(followerHold)
    tick(180)
    assert.equal(cruise.mode, 'on')
    assert.ok(state.speed > 2 && position().distanceTo(stopped.position) > 4)
    const sample = road.nearest(position())
    const right = new Vector3(-sample.tangent.z, 0, sample.tangent.x).normalize().multiplyScalar(reverse ? -1 : 1)
    assert.ok(position().sub(sample.position).dot(right) > .5, 'resumed in right-hand lane')
    const recovery = findRecoveryPose(network, physics)
    assert.ok(recovery)
    physics.reset(state, recovery)
    tick(75)
    assert.equal(cruise.mode, 'off')
    assert.equal(cruise.yieldingToWildlife, false)
    cruise.toggle()
    assert.equal(cruise.mode, 'on')
  }
  const scenic = setup(main, .015, false, true)
  scenic.cruise.toggle()
  let yields = 0, wasYielding = false
  for (let step = 0; step < 40000 && scenic.cruise.completedCircuits < 6; step++) {
    scenic.tick()
    assert.ok(scenic.cruise.mode === 'on' || scenic.cruise.yieldingToWildlife)
    if (scenic.cruise.yieldingToWildlife && !wasYielding) yields++
    wasYielding = scenic.cruise.yieldingToWildlife
  }
  assert.equal(scenic.cruise.completedCircuits, 6)
  assert.ok(yields >= 2, `Expected periodic automatic crossings, got ${yields}`)
  console.log('PASS stationary and swimming birds, safe manual approach, single and paired wildlife yields, lane resume, recovery and scenic circulation', { yields })
} finally {
  physics.dispose()
  terrain.dispose()
}
