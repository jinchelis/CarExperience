import assert from 'node:assert/strict'
import RAPIER from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'
import { AutoCruise } from '../src/car/AutoCruise.ts'
import { CarState } from '../src/car/CarState.ts'
import { VehiclePhysics } from '../src/car/VehiclePhysics.ts'
import { installEnvironmentCollision, SOLID_GROUP } from '../src/world/EnvironmentCollision.ts'
import { createNeighborhoodLayout } from '../src/world/NeighborhoodLayout.ts'
import { RoadNetwork } from '../src/world/RoadNetwork.ts'
import { rightLanePosition } from '../src/world/RoadLoop.ts'
import { createTownLayout } from '../src/world/TownLayout.ts'
import { createTerrainGeometry, installWorldSurfaces } from '../src/world/WorldSurfaces.ts'

const network = new RoadNetwork()
const [main, east, market] = network.routes
const original = createNeighborhoodLayout(main, network), town = createTownLayout(network)
const terrain = createTerrainGeometry(), physics = await VehiclePhysics.create(), state = new CarState()
installWorldSurfaces(physics, network, terrain)
installEnvironmentCollision(physics, [...original.solids, ...original.secondary, ...town.solids, ...town.secondary])
const cruise = new AutoCruise(network, physics, state)
const position = new Vector3(), axis = new Vector3(0, 1, 0)
const tick = (count = 1, dt = 1 / 60) => {
  for (let step = 0; step < count; step++) physics.update(dt, state, cruise.update)
}
const readPosition = () => position.copy(physics.body.translation())
const indicator = () => state.leftIndicator ? 'left' : state.rightIndicator ? 'right' : undefined
const heading = () => new Vector3(0, 0, 1).applyQuaternion(new Quaternion().copy(physics.body.rotation()))
function setup(route = main, progress = .015, reverse = false) {
  cruise.stop()
  const pose = network.spawn(route, progress)
  if (reverse) {
    const sample = route.sample(progress)
    pose.position.copy(rightLanePosition(sample, -1)).y += .08
    pose.rotation.premultiply(new Quaternion().setFromAxisAngle(axis, Math.PI))
  }
  physics.reset(state, pose)
  tick(75)
}

try {
  setup()
  cruise.toggle()
  assert.equal(cruise.mode, 'off')
  assert.equal(cruise.hint, 'engine')
  state.ignition = 'RUNNING'
  cruise.toggle()
  assert.equal(cruise.mode, 'on')
  assert.equal(cruise.navigationPath.id, 'main-loop')
  assert.equal(cruise.nextManeuver.junction, 'canal-east')
  assert.ok(cruise.nextManeuver.distance > 200, 'scenic guidance includes the next circuit after the seam')
  cruise.preference = 'main-loop'
  assert.equal(cruise.nextManeuver, undefined, 'a locked Main Loop has no planned turn')
  cruise.preference = 'scenic'
  let launchAcceleration = 0, launchSpeed = 0
  for (let step = 0; step < 180; step += 12) {
    const speed = state.speed
    tick(12)
    if (step < 84) launchAcceleration = Math.max(launchAcceleration, (state.speed - speed) * 5)
    if (step === 48) launchSpeed = state.speed * 3.6
  }
  console.log('Cruise launch', { firstSecondKmh: launchSpeed, launchAcceleration })
  assert.ok(launchSpeed >= 2 && launchSpeed < 5 && launchAcceleration <= 1.35, 'ease away from rest')
  assert.ok(state.speed > 2 && state.speed < 6.9)
  state.ignition = 'OFF'
  tick()
  assert.equal(cruise.mode, 'off')
  assert.deepEqual([state.driveDemand, state.brake, state.steeringInput], [0, 0, 0])
  state.ignition = 'RUNNING'

  const badPose = network.spawn(main, .015)
  badPose.position.set(-45, .22, 70)
  physics.reset(state, badPose)
  tick(75)
  const badRevision = physics.poseRevision
  cruise.toggle()
  assert.equal(cruise.mode, 'off')
  assert.equal(cruise.hint, 'recover')
  assert.equal(physics.poseRevision, badRevision)
  setup(east, .42)
  cruise.toggle()
  assert.equal(cruise.routeId, 'east-bypass')
  setup(market, .42, true)
  cruise.toggle()
  assert.equal(cruise.routeId, 'market-lane')

  setup()
  const startupSample = main.sample(.027)
  const box = () => RAPIER.ColliderDesc.cuboid(2.6, .5, .35).setTranslation(
    startupSample.position.x, startupSample.elevation + .5, startupSample.position.z)
  const ignored = physics.world.createCollider(box().setCollisionGroups(0x0004ffff))
  physics.world.step()
  cruise.toggle()
  assert.equal(cruise.mode, 'on', 'secondary scenery does not block cruise')
  cruise.stop()
  physics.world.removeCollider(ignored, true)
  const startupBlock = physics.world.createCollider(box().setCollisionGroups(SOLID_GROUP))
  physics.world.step()
  const startupRevision = physics.poseRevision
  cruise.toggle()
  assert.equal(cruise.mode, 'obstacle')
  assert.equal(cruise.hint, 'recover')
  tick(90)
  assert.ok(Math.abs(state.speed) < .05)
  assert.equal(physics.poseRevision, startupRevision)
  cruise.stop()
  assert.deepEqual([state.driveDemand, state.brake, state.steeringInput], [0, 0, 0])
  physics.world.removeCollider(startupBlock, true)

  for (const reverse of [false, true]) {
    setup(main, reverse ? .975 : .015, reverse)
    const revision = physics.poseRevision
    cruise.toggle()
    const circuits = new Set(), routes = new Set(), junctions = new Set()
    const expected = reverse
      ? { 'south-gate': 'left', 'canal-east': 'left', 'market-north': 'right', 'market-south': 'right' }
      : { 'south-gate': 'right', 'canal-east': 'right', 'market-north': 'left', 'market-south': 'left' }
    const movementSamples = new Map()
    const roadPeaks = {}, intersectionRange = [Infinity, 0], bridgeRange = [Infinity, 0], bendRange = [Infinity, 0]
    const straightPeaks = {}
    const laneOffsets = {}, edgeClearance = {}
    let distance = 0, bridgeSteps = 0, maxError = 0, maxSpeed = 0, offAsphalt = 0, frame = 0
    let previousSteering = 0, previousSpeed = 0, maxSteerChange = 0, maxDecel = 0
    let straightReversals = 0, steerSign = 0, effortSwitches = 0, rapidEffortSwitches = 0, effortSign = 0
    let lastSwitch = -Infinity, maxTurnAcceleration = 0
    const previous = readPosition().clone()
    for (; frame < 48000 && cruise.completedCircuits < 6; frame++) {
      tick()
      const point = readPosition()
      distance += point.distanceTo(previous)
      previous.copy(point)
      circuits.add(cruise.circuitId)
      routes.add(cruise.routeId)
      assert.equal(cruise.mode, 'on', JSON.stringify({ reverse, frame, route: cruise.routeId, circuit: cruise.circuitId,
        point, speed: state.speed, steering: state.steeringInput, distance }))
      assert.ok(physics.wheelState.every(wheel => wheel.contact), `lost wheel contact at ${frame}`)
      if (physics.wheelState.some((_, i) => physics.controller.wheelGroundObject(i)?.collisionGroups() >>> 16 !== 1)) {
        offAsphalt++
      }
      for (let i = 0; i < physics.body.numColliders(); i++) {
        physics.world.contactPairsWith(physics.body.collider(i), other => {
          assert.notEqual(other.collisionGroups() >>> 16, 2, `Roadside solid contact on ${cruise.routeId}`)
        })
      }
      if (point.y > 1.8 && cruise.routeId === 'main') bridgeSteps++
      const path = cruise.path
      const pathPoint = path.points[cruise.index]
      const progress = pathPoint.distance + cruise.offset
      const signal = indicator()
      const turn = path.turns.find(turn => signal === turn.side && progress >= turn.start - 20.1 && progress <= turn.end + 5)
      if (signal) assert.ok(turn, `Unexpected ${signal} on ${path.id} at ${progress}`)
      const kmh = state.speed * 3.6
      const change = Math.abs(state.steeringInput - previousSteering)
      maxSteerChange = Math.max(maxSteerChange, change)
      maxDecel = Math.max(maxDecel, (previousSpeed - state.speed) * 60)
      if (turn && progress >= turn.start && progress <= turn.end + 5)
        maxTurnAcceleration = Math.max(maxTurnAcceleration, (state.speed - previousSpeed) * 60)
      previousSteering = state.steeringInput
      previousSpeed = state.speed
      maxSpeed = Math.max(maxSpeed, kmh)
      const effort = state.brake > .008 ? -1 : state.driveDemand > .015 ? 1 : 0
      assert.ok(!state.brake || !state.driveDemand)
      if (effort && effortSign && effort !== effortSign) {
        effortSwitches++
        if (frame - lastSwitch < 27) rapidEffortSwitches++
        lastSwitch = frame
      }
      if (effort) effortSign = effort
      if (!pathPoint.junction) roadPeaks[pathPoint.route] = Math.max(roadPeaks[pathPoint.route] ?? 0, kmh)
      const range = pathPoint.junction ? intersectionRange : point.y > 1.8 ? bridgeRange
        : pathPoint.speed < 4.5 && frame > 180 ? bendRange : undefined
      if (range) {
        range[0] = Math.min(range[0], kmh)
        range[1] = Math.max(range[1], kmh)
      }
      if (kmh > 27 && Math.abs(state.steeringInput) > .025) {
        const sign = Math.sign(state.steeringInput)
        if (steerSign && sign !== steerSign) straightReversals++
        steerSign = sign
      } else if (kmh <= 27) steerSign = 0

      for (const movement of path.turns) {
        const key = `${cruise.completedCircuits}/${movement.junction}`
        if (turn === movement && !movementSamples.has(key)) {
          assert.ok(progress < movement.start - 4, `Late signal for ${key}`)
          movementSamples.set(key, { side: signal, lead: movement.start - progress, speed: kmh })
        }
        const sample = movementSamples.get(key)
        if (progress >= movement.start && progress <= movement.end + 4.8) {
          assert.equal(signal, expected[movement.junction], key)
          assert.ok(sample, `Missing approach for ${key}`)
          sample.before ??= heading()
          if (progress >= movement.end && sample.yaw === undefined) {
            const before = sample.before, after = heading()
            sample.yaw = Math.atan2(before.z * after.x - before.x * after.z, before.dot(after)) * 180 / Math.PI
            assert.ok(sample.yaw * (signal === 'left' ? 1 : -1) > 24, JSON.stringify(sample))
          }
        }
        if (sample?.yaw !== undefined && !sample.cancelled && progress > movement.end + 5) {
          assert.notEqual(cruise.activeTurn, movement)
          const nextPoint = path.points[(cruise.index + 1) % path.points.length]
          const tangent = nextPoint.position.clone().sub(pathPoint.position).normalize()
          assert.ok(heading().dot(tangent) > .91, `Heading unsettled at cancellation for ${key}`)
          sample.cancelled = true
        }
      }
      if (frame % 15 === 0) {
        const error = Math.min(...path.points.map(({ position }) => Math.hypot(position.x - point.x, position.z - point.z)))
        maxError = Math.max(maxError, error)
        if (!path.turns.some(turn => progress > turn.start - 7 && progress < turn.end + 7)) {
          const road = network.routes.find(route => route.id === pathPoint.route)
          const sample = road.nearest(point)
          const right = new Vector3(-sample.tangent.z, 0, sample.tangent.x).normalize().multiplyScalar(path.direction)
          const lateral = point.clone().sub(sample.position).dot(right)
          const margin = road.width / 2 - Math.abs(lateral) - .85
          laneOffsets[road.id] ??= [Infinity, 0]
          laneOffsets[road.id][0] = Math.min(laneOffsets[road.id][0], lateral)
          laneOffsets[road.id][1] = Math.max(laneOffsets[road.id][1], lateral)
          edgeClearance[road.id] = Math.min(edgeClearance[road.id] ?? Infinity, margin)
          if (!pathPoint.junction && Math.abs(sample.curvature) < .02)
            straightPeaks[road.id] = Math.max(straightPeaks[road.id] ?? 0, kmh)
        }
        for (const junction of network.junctions) {
          if (junction.parent.route.sample(junction.parent.progress).position.distanceTo(point) < 5) {
            junctions.add(junction.id)
          }
        }
      }
    }
    const report = { reverse, distance, bridgeSteps, maxError, maxSpeed, meanKmh: distance / (frame / 60) * 3.6,
      roadPeaks, straightPeaks, intersectionRange, bridgeRange, bendRange, maxDecel, maxTurnAcceleration, maxSteerChange, straightReversals,
      effortSwitches, rapidEffortSwitches, offAsphalt, laneOffsets, edgeClearance }
    console.log('Scenic circulation', report)
    assert.equal(cruise.completedCircuits, 6, JSON.stringify(report))
    assert.deepEqual([...circuits], ['main-loop', 'east-loop', 'market-loop'])
    assert.deepEqual([...routes].sort(), ['east-bypass', 'main', 'market-lane'])
    assert.equal(junctions.size, network.junctions.length)
    assert.ok(bridgeSteps > 200 && maxError < 1.6 && maxSpeed >= 28 && maxSpeed < 35)
    assert.ok(roadPeaks.main > 26 && roadPeaks['east-bypass'] > 28 && roadPeaks['market-lane'] > 18)
    assert.ok(intersectionRange[1] < 18 && maxDecel < 4 && maxSteerChange < .09 && straightReversals <= 12)
    assert.ok(maxTurnAcceleration <= 1.45, 'limit acceleration until the turn and merge are complete')
    assert.equal(offAsphalt, 0)
    assert.ok(Object.values(laneOffsets).every(([min]) => min > 0), JSON.stringify(laneOffsets))
    assert.ok(Object.values(edgeClearance).every(min => min > 0), JSON.stringify(edgeClearance))
    assert.equal(physics.poseRevision, revision)
    assert.equal(movementSamples.size, 12)
    assert.ok([...movementSamples.values()].every(sample => sample.cancelled))
    console.log('First cycle signals', Object.fromEntries([...movementSamples.entries()].slice(0, 6)
      .map(([key, { before, ...sample }]) => [key, sample])))
  }

  setup()
  cruise.toggle()
  for (let frame = 0; frame < 15000 && state.speed < 7.8; frame++) tick()
  assert.ok(state.speed >= 7.8)
  const barrierPosition = new Vector3(), barrierAhead = new Vector3()
  cruise.sampleAhead(30, barrierPosition)
  cruise.sampleAhead(31, barrierAhead)
  const yaw = Math.atan2(barrierAhead.x - barrierPosition.x, barrierAhead.z - barrierPosition.z)
  const rotation = new Quaternion().setFromAxisAngle(axis, yaw)
  barrierPosition.y += .6
  const barrier = physics.world.createCollider(RAPIER.ColliderDesc.cuboid(3.4, .6, .6)
    .setCollisionGroups(SOLID_GROUP).setRotation(rotation).setTranslation(...barrierPosition.toArray()))
  let waited = 0, minimumGap = Infinity, peakDeceleration = 0, previousSpeed = state.speed
  let detectionKmh, stoppingDistance = 0
  const previousPosition = readPosition().clone()
  for (let step = 0; step < 960 && waited < 120; step++) {
    tick()
    const gap = readPosition().distanceTo(barrierPosition)
    if (cruise.mode === 'obstacle' && detectionKmh === undefined) detectionKmh = previousSpeed * 3.6
    if (detectionKmh !== undefined && !waited) stoppingDistance += readPosition().distanceTo(previousPosition)
    previousPosition.copy(readPosition())
    minimumGap = Math.min(minimumGap, gap)
    peakDeceleration = Math.max(peakDeceleration, (previousSpeed - state.speed) * 60)
    previousSpeed = state.speed
    if (cruise.mode === 'obstacle' && state.speed < .08) waited++
    for (let i = 0; i < physics.body.numColliders(); i++) {
      physics.world.contactPair(physics.body.collider(i), barrier, () => assert.fail('Obstacle contact'))
    }
  }
  console.log('Obstacle stop', { waited, detectionKmh, stoppingDistance, minimumGap, peakDeceleration })
  assert.equal(waited, 120)
  assert.ok(detectionKmh > 27 && stoppingDistance < 25 && minimumGap > 3 && peakDeceleration < 4)
  const stopped = readPosition().clone()
  barrier.setTranslation({ x: 0, y: 40, z: 0 })
  tick(24)
  assert.equal(cruise.mode, 'obstacle', 'brief clearance should not resume cruise')
  barrier.setTranslation(barrierPosition)
  tick(30)
  assert.equal(cruise.mode, 'obstacle')
  assert.ok(readPosition().distanceTo(stopped) < .15)
  physics.world.removeCollider(barrier, true)
  tick(150, 1 / 30)
  assert.equal(cruise.mode, 'on')
  assert.ok(readPosition().distanceTo(stopped) > 6)
  cruise.toggle()
  assert.equal(cruise.mode, 'off')
  assert.deepEqual([state.driveDemand, state.brake, state.steeringInput], [0, 0, 0])

  const snapshots = [30, 60, 120].map(rate => {
    setup()
    cruise.toggle()
    tick(rate * 6, 1 / rate)
    assert.equal(cruise.mode, 'on')
    return { position: readPosition().clone(), speed: state.speed }
  })
  for (const snapshot of snapshots.slice(1)) {
    assert.ok(snapshot.position.distanceTo(snapshots[0].position) < .02)
    assert.ok(Math.abs(snapshot.speed - snapshots[0].speed) < .02)
  }
  const displaced = readPosition().clone().add(new Vector3(12, 0, 0))
  physics.body.setTranslation(displaced, true)
  tick()
  assert.equal(cruise.mode, 'lost')
  assert.equal(cruise.hint, 'recover')
  assert.equal(state.driveDemand, 0)
  assert.ok(state.brake > 0)
  cruise.toggle()
  assert.deepEqual([state.driveDemand, state.brake, state.steeringInput], [0, 0, 0])
  console.log('PASS physical acquisition, scenic laps, obstacle stop/wait/resume, frame rates and lost-route release')
} finally {
  physics.dispose()
  terrain.dispose()
}
