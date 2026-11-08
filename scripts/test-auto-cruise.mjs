import assert from 'node:assert/strict'
import RAPIER from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'
import { AutoCruise } from '../src/car/AutoCruise.ts'
import { CarState } from '../src/car/CarState.ts'
import { VehiclePhysics } from '../src/car/VehiclePhysics.ts'
import { installEnvironmentCollision, SOLID_GROUP } from '../src/world/EnvironmentCollision.ts'
import { createNeighborhoodLayout } from '../src/world/NeighborhoodLayout.ts'
import { RoadNetwork } from '../src/world/RoadNetwork.ts'
import { buildCruiseRoutes } from '../src/world/CruiseRoutes.ts'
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
function setup(route = main, progress = .015, reverse = false) {
  cruise.stop()
  const pose = network.spawn(route, progress)
  if (reverse) {
    const sample = route.sample(progress)
    pose.position.set(sample.position.x - sample.tangent.z * 1.15, sample.position.y + .08,
      sample.position.z + sample.tangent.x * 1.15)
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
  tick(180)
  assert.ok(state.speed > 2 && state.speed < 6)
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

  const itineraries = buildCruiseRoutes(network)
  for (const reverse of [false, true]) {
    setup(main, reverse ? .975 : .015, reverse)
    const revision = physics.poseRevision
    cruise.toggle()
    const circuits = new Set(), routes = new Set(), junctions = new Set()
    let distance = 0, bridgeSteps = 0, maxError = 0, maxSpeed = 0, slowestTurn = Infinity, offAsphalt = 0
    const previous = readPosition().clone()
    for (let frame = 0; frame < 24500 && cruise.completedCircuits < 3; frame++) {
      tick()
      const point = readPosition()
      distance += point.distanceTo(previous)
      previous.copy(point)
      circuits.add(cruise.circuitId)
      routes.add(cruise.routeId)
      assert.equal(cruise.mode, 'on', JSON.stringify({ reverse, frame, route: cruise.routeId, circuit: cruise.circuitId,
        point, speed: state.speed, steering: state.steeringInput, distance }))
      assert.ok(physics.wheelState.every(wheel => wheel.contact), `lost wheel contact at ${frame}`)
      if (physics.wheelState.some((_, i) => physics.controller.wheelGroundObject(i)?.collisionGroups() >>> 16 === 8)) offAsphalt++
      if (point.y > 1.8 && cruise.routeId === 'main') bridgeSteps++
      if (frame % 15 === 0) {
        const path = itineraries[Number(reverse)].find(path => path.id === cruise.circuitId)
        const error = Math.sqrt(path.points.reduce((best, { position }) => Math.min(best, position.distanceToSquared(point)), Infinity))
        maxError = Math.max(maxError, error)
        maxSpeed = Math.max(maxSpeed, state.speed)
        for (const junction of network.junctions) {
          if (junction.parent.route.sample(junction.parent.progress).position.distanceTo(point) < 5) {
            junctions.add(junction.id)
            slowestTurn = Math.min(slowestTurn, state.speed)
          }
        }
      }
    }
    const report = { reverse, distance, bridgeSteps, maxError, maxSpeed, slowestTurn, offAsphalt, circuits: [...circuits], routes: [...routes] }
    console.log('Scenic circulation', report)
    assert.equal(cruise.completedCircuits, 3, JSON.stringify(report))
    assert.deepEqual([...circuits], ['main-loop', 'east-loop', 'market-loop'])
    assert.deepEqual([...routes].sort(), ['east-bypass', 'main', 'market-lane'])
    assert.equal(junctions.size, 4)
    assert.ok(bridgeSteps > 200 && maxError < 1.6 && maxSpeed < 7 && slowestTurn < maxSpeed - 1.5)
    assert.equal(offAsphalt, 0)
    assert.equal(physics.poseRevision, revision)
  }

  setup()
  cruise.toggle()
  tick(120)
  const barrierPosition = main.sample(.09).position.add(new Vector3(0, .6, 0))
  const barrier = physics.world.createCollider(RAPIER.ColliderDesc.cuboid(2.7, .6, .6)
    .setCollisionGroups(SOLID_GROUP).setTranslation(...barrierPosition.toArray()))
  let waited = 0, minimumGap = Infinity, peakDeceleration = 0, previousSpeed = state.speed
  for (let step = 0; step < 960 && waited < 120; step++) {
    tick()
    const gap = readPosition().distanceTo(barrierPosition)
    minimumGap = Math.min(minimumGap, gap)
    peakDeceleration = Math.max(peakDeceleration, (previousSpeed - state.speed) * 60)
    previousSpeed = state.speed
    if (cruise.mode === 'obstacle' && state.speed < .08) waited++
    for (let i = 0; i < physics.body.numColliders(); i++) {
      physics.world.contactPair(physics.body.collider(i), barrier, () => assert.fail('Obstacle contact'))
    }
  }
  console.log('Obstacle stop', { waited, minimumGap, peakDeceleration })
  assert.equal(waited, 120)
  assert.ok(minimumGap > 3 && peakDeceleration < 6)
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
