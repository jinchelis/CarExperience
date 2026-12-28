import assert from 'node:assert/strict'
import RAPIER from '@dimforge/rapier3d-compat'
import { Euler, Quaternion, Vector3 } from 'three'
import { CarState } from '../src/car/CarState.ts'
import { viosSpec } from '../src/car/DrivingConfig.ts'
import { IndicatorAutoCancel } from '../src/car/DrivingInput.ts'
import { TrainingSteering, formatSteeringTurns } from '../src/car/TrainingSteering.ts'
import { VehiclePhysics } from '../src/car/VehiclePhysics.ts'
import { ExamDemoDriver } from '../src/exam/ExamDemoDriver.ts'
import { ExamScoring } from '../src/exam/ExamScoring.ts'
import { shouldYieldToVehicle } from '../src/exam/ExamTrafficCars.ts'
import { GRAPHICS_PROFILES, classifyGpuPreset } from '../src/core/GraphicsSettings.ts'
import {
  B_PILLAR_STOP_LEAD,
  buildSCurveEdges,
  evaluateNearestBay,
  examEmergencySpots,
  examParkingBays,
  examStations,
  examStopLines,
  getStationPose,
  isInSpeedChangeZone,
  S_CURVE_HALF_WIDTH,
  sCurveControlPoints,
  smoothHillY,
} from '../src/world/ExamCourseData.ts'

// 1. Hold-Angle Precision Steering
const steer = new TrainingSteering()
for (let i = 0; i < 60; i++) steer.update(1 / 60, 1, 0, true)
assert.ok(steer.target > 0.95, `expected near full left lock, got ${steer.target}`)
const held = steer.target
for (let i = 0; i < 120; i++) steer.update(1 / 60, 0, 0.5, true)
assert.equal(steer.target, held, 'steering angle must stay held while dead-slow bay creeping (<2.7 km/h)')
for (let i = 0; i < 120; i++) steer.update(1 / 60, 0, 1.5, true)
assert.ok(steer.target < held * 0.72 && steer.target > held * 0.15, 'gentle training-car caster should visibly unwind steering while rolling out of turns (~5.4 km/h)')
steer.fullLock('right')
for (let i = 0; i < 70; i++) steer.update(1 / 60, 0, 0, true)
assert.equal(steer.target, -1)
assert.equal(steer.fullLockSide, 'right')
// While Full Lock is latched, rolling at road speed MUST NOT auto-center (holds exact lock for sightlines!)
for (let i = 0; i < 120; i++) steer.update(1 / 60, 0, 5.0, true)
assert.equal(steer.target, -1, 'Latched Full Lock must NOT auto-return while driving')
// Pressing the same Full Lock button again turns off the latch -> caster resumes unwinding!
steer.fullLock('right')
assert.equal(steer.fullLockSide, undefined, 'Toggling same Full Lock button must release the latch')
for (let i = 0; i < 120; i++) steer.update(1 / 60, 0, 5.0, true)
assert.ok(steer.target > -0.7, 'After releasing Full Lock latch, caster should unwind while rolling')
// Counter-steering opposite key also releases latch!
steer.fullLock('left')
for (let i = 0; i < 70; i++) steer.update(1 / 60, 0, 0, true)
assert.equal(steer.fullLockSide, 'left')
steer.update(1 / 60, -1, 2.0, true)
assert.equal(steer.fullLockSide, undefined, 'Steering opposite direction must release Full Lock latch')
steer.fullLock('right')
for (let i = 0; i < 120; i++) steer.update(1 / 60, 0, 0, true)
assert.equal(steer.target, -1)
assert.equal(formatSteeringTurns(-1, 540, 'vi'), 'Phải 1.5 vòng · 540°')
assert.equal(formatSteeringTurns(1 / 3, 540, 'vi'), 'Trái 0.5 vòng · 180°')
assert.equal(formatSteeringTurns(2 / 3, 540, 'vi'), 'Trái 1 vòng · 360°')
steer.straighten()
assert.equal(steer.fullLockSide, undefined, 'Straighten (F) must release Full Lock latch')
for (let i = 0; i < 36; i++) steer.update(1 / 60, 0, 0, true)
assert.equal(steer.target, 0, '1-tap F straighten should unwind naturally like real human hands (~0.54s)')
assert.equal(formatSteeringTurns(0, 540, 'vi'), 'Thẳng lái · 0°')

// 2. Calm B1 Creep & B2 Half-Clutch + Handbrake Physics on Corolla/Vios Spec
const physics = await VehiclePhysics.create(viosSpec)
const state = new CarState()
state.trainingMode = true
state.steeringHoldMode = true
state.transmission = 'B1'
state.speedLimitKmh = 15
state.toggleEngine()
for (let i = 0; i < 120; i++) state.update(1 / 60)
assert.equal(state.engineRunning, true)

physics.reset(state)
assert.equal(state.handbrake, true)
for (let i = 0; i < 60; i++) physics.update(1 / 60, state)
assert.ok(Math.abs(state.speed) < 0.05, `handbrake should hold car still, got ${state.speed}`)

state.handbrake = false
state.setGear('D')
for (let i = 0; i < 300; i++) physics.update(1 / 60, state)
const creepKmh = state.speed * 3.6
assert.ok(creepKmh >= 3.3 && creepKmh <= 4.3, `expected calm straight B1 creep ~3.5-4.0 km/h, got ${creepKmh.toFixed(2)} km/h`)
// While steering hard in turns, creep stays calm ~3.1-3.8 km/h!
state.steeringInput = 1
for (let i = 0; i < 240; i++) physics.update(1 / 60, state)
const turnCreepKmh = state.speed * 3.6
assert.ok(turnCreepKmh >= 2.8 && turnCreepKmh <= 3.9, `expected calm turning B1 creep ~3.1-3.7 km/h, got ${turnCreepKmh.toFixed(2)} km/h`)
state.steeringInput = 0

state.speedLimitKmh = 32
state.driveDemand = 0.28 // Natural center pedal tap (~28%) -> 12-15 km/h cruising!
for (let i = 0; i < 360; i++) physics.update(1 / 60, state)
const midGasKmh = state.speed * 3.6
assert.ok(midGasKmh >= 12.0 && midGasKmh <= 15.0, `expected 28% middle pedal to cruise 12-15 km/h, got ${midGasKmh.toFixed(2)} km/h`)

state.driveDemand = 0.72 // Speed-change press (~72%) -> 22-24 km/h!
for (let i = 0; i < 360; i++) physics.update(1 / 60, state)
const highGasKmh = state.speed * 3.6
assert.ok(highGasKmh >= 21.8 && highGasKmh <= 24.2, `expected 72% pedal to reach ~22-23.5 km/h, got ${highGasKmh.toFixed(2)} km/h`)

state.driveDemand = 1.0 // Full throttle -> >25 km/h (exceeds 24 km/h limit if held outside Bài 9!)
for (let i = 0; i < 360; i++) physics.update(1 / 60, state)
const fullGasKmh = state.speed * 3.6
assert.ok(fullGasKmh > 25.5 && fullGasKmh < 32.5, `expected full throttle to reach ~28-30 km/h, got ${fullGasKmh.toFixed(2)} km/h`)
state.driveDemand = 0

physics.reset(state)
state.handbrake = false
state.setGear('R')
for (let i = 0; i < 240; i++) physics.update(1 / 60, state)
assert.ok(state.speed < -0.5 && state.speed > -1.2, `expected calm B1 reverse creep, got ${state.speed.toFixed(2)} m/s`)

physics.reset(state)
state.transmission = 'B2'
state.handbrake = false
state.setGear('D')
state.clutch = 0.95
for (let i = 0; i < 120; i++) physics.update(1 / 60, state)
assert.ok(Math.abs(state.speed) < 0.08, `clutch down should disengage drive, got ${state.speed}`)
state.clutch = 0.45
for (let i = 0; i < 240; i++) physics.update(1 / 60, state)
assert.ok(state.speed > 0.45, `half-clutch should creep forward smoothly, got ${state.speed}`)
physics.dispose()

// 3. Exam Course Data (Image 1 & Image 2 layout), Gentle Hill, 180° S-curve & Bay Helper
assert.equal(examStations.length, 11)
assert.equal(examParkingBays.length, 5)
assert.ok(!examParkingBays.some(b => b.id === 'parallel-left'), 'obstructive left-side parallel bay must be removed')
assert.ok(examParkingBays.some(b => b.id === 'practice-parallel' && b.practiceOnly), 'free-practice right-side parallel bay near Finish must exist')
assert.equal(B_PILLAR_STOP_LEAD, 2.45)
assert.ok(sCurveControlPoints.length >= 6, 'clean 2-bend S-curve spline points should be defined')
assert.ok(examStopLines.every(sl => sl.width >= 4.4), 'all exam stop lines must span full road width')
assert.ok(examStopLines.some(sl => sl.id === 'stop-parallel-exit'), 'Bài 10B exit traffic signal stop line must exist')
assert.equal(smoothHillY(10), 0)
assert.equal(smoothHillY(-10), 1.8)
assert.equal(smoothHillY(-30), 0)
// Exact 12.0% grade (10% QCVN + 2% laptop margin ≈ 6.84°) along the 15m ramp climb -> 1.80m crest!
assert.ok(Math.abs((smoothHillY(1.5) - smoothHillY(2.5)) - 0.12) < 1e-6, 'Hill ramp grade must be exactly 12.0% (~6.84°)')
assert.equal(isInSpeedChangeZone(-66.55, 0), true)
assert.equal(isInSpeedChangeZone(-61.2, 0), false)
assert.equal(isInSpeedChangeZone(58, 0), false)

const vBay = examParkingBays[0]
const centered = evaluateNearestBay(new Vector3(vBay.cx, 0, vBay.cz), vBay.yaw)
assert.ok(centered && centered.fullyInside, `centered car should be inside vertical bay: ${JSON.stringify(centered)}`)
const overLine = evaluateNearestBay(new Vector3(vBay.cx + 1.0, 0, vBay.cz), vBay.yaw)
assert.ok(overLine && !overLine.fullyInside, `offset car should detect crossing line: ${JSON.stringify(overLine)}`)

// 4. 100-Point Vietnam B1/B2 Exam Scoring Engine (Image 1 coordinates)
const events = []
const mockVoice = {
  muted: false,
  setLanguage() {},
  unlock() {},
  playPassChime() { events.push('chime') },
  playPenaltyBeep() { events.push('beep') },
  announceStart() { events.push('start') },
  announceStation(st) { events.push(`next:${st}`) },
  announceBayAccepted(kind) { events.push(`bay:${kind}`) },
  announceDeduction(pts) { events.push(`-${pts}`) },
  announceResult(passed, sc) { events.push(`${passed ? 'PASS' : 'FAIL'}:${sc}`) },
  stop() {},
}

const scorer = new ExamScoring(mockVoice)
const car = new CarState()
scorer.startExam()
assert.equal(scorer.score, 100)
assert.equal(scorer.status, 'running')
assert.ok(events.includes('start'))

// Bài 1: Crossing start WITHOUT left indicator -> -5 pts (East straight heading -Z across z = +36)
car.speed = 1.0
scorer.update(0.1, new Vector3(59.8, 0, 37.5), Math.PI, car, 'G')
scorer.update(0.1, new Vector3(59.8, 0, 35.0), Math.PI, car, 'G')
assert.equal(scorer.score, 95, 'missing left signal at Start should deduct 5 pts')
assert.equal(scorer.currentStation, 'pedestrian')

// Bài 2: Aligning 3D B-pillar (-0.24m) directly over YELLOW line (z = +22.0 -> carZ = 21.76) -> clean 0-deduction stop!
car.speed = 0
for (let i = 0; i < 4; i++) {
  scorer.update(0.1, new Vector3(59.8, 0, 21.76), Math.PI, car, 'G')
}
assert.equal(scorer.score, 95, 'B-pillar stop over yellow line +22.0 must pass Bài 2 with 0 deduction')
assert.equal(scorer.currentStation, 'hill-start')

// Bài 3: Clean stop with 3D B-pillar directly over hill YELLOW line (z = +1.5 -> carZ = 1.26) then climb over crest (-8.5)
for (let i = 0; i < 4; i++) {
  scorer.update(0.1, new Vector3(59.8, smoothHillY(1.26), 1.26), Math.PI, car, 'G')
}
car.speed = 1.2
scorer.update(0.1, new Vector3(59.8, 1.5, -8.5), Math.PI, car, 'G')
assert.equal(scorer.score, 95, 'clean hill stop over yellow line +1.5 and climb should keep 95 pts')
assert.equal(scorer.currentStation, 'wheel-track-z')

// Bài 10B exit: Running red light at (10.8, 9.8) heading -Z -> -10 pts
scorer.update(0.1, new Vector3(10.8, 0, 10.8), Math.PI, car, 'R')
scorer.update(0.1, new Vector3(10.8, 0, 9.2), Math.PI, car, 'R')
assert.equal(scorer.score, 85, 'running Bài 10B exit red light should deduct 10 pts')

// Bài 7B: Parking centered inside vertical bay for 0.6s -> accepted!
scorer.completed.add('wheel-track-z')
scorer.completed.add('intersection')
scorer.completed.add('s-curve')
car.speed = 0
for (let i = 0; i < 7; i++) {
  scorer.update(0.1, new Vector3(vBay.cx, 0, vBay.cz), vBay.yaw, car, 'G', centered)
}
assert.ok(events.includes('bay:vertical'), 'centered vertical bay stop should trigger bay acceptance')

// Post-Bài 7B Crossroads 5 West-arm Eastbound WITH left indicator -> 0 deduction!
car.setCruiseIndicator('left')
car.speed = 1.5
scorer.update(0.1, new Vector3(-7.0, 0, 4.2), Math.PI / 2, car, 'G')
scorer.update(0.1, new Vector3(-5.0, 0, 4.2), Math.PI / 2, car, 'G')
car.setCruiseIndicator(undefined)
assert.equal(scorer.score, 85, 'crossing Crossroads 5 West arm with left signal after Bài 7B must keep 85 pts')

// Bài 8: Aligning B-pillar directly over railway YELLOW line (x = -16.0) -> clean 0-deduction stop!
car.speed = 0
for (let i = 0; i < 4; i++) {
  scorer.update(0.1, new Vector3(-16.05, 0, -42.35), -Math.PI / 2, car, 'G')
}
assert.equal(scorer.score, 85, 'clean railway stop over yellow line -16.0 should keep 85 pts')

// Bài 9: Accelerating to 25 km/h then slowing to 14 km/h before z = +26 on crisp 4.5m outer West road (x = -66.55) -> clean!
car.speed = 25 / 3.6
scorer.update(0.1, new Vector3(-66.55, 0, 0), 0, car, 'G')
car.speed = 14 / 3.6
scorer.update(0.1, new Vector3(-66.55, 0, 26.0), 0, car, 'G')
assert.equal(scorer.score, 85, 'proper Bài 9 acceleration & slowdown should keep 85 pts')

// Queue timer pause test: when waiting behind another exam car (speed ≈ 0), exam clock MUST NOT advance!
const beforeWaitSec = scorer.elapsedSec
car.speed = 0
scorer.update(1.0, new Vector3(2.2, 0, 12.0), Math.PI, car, 'G', undefined, true)
assert.equal(scorer.elapsedSec, beforeWaitSec, 'exam clock must pause when queued behind another candidate finishing a station')
assert.equal(scorer.waitingForTraffic, true)

// Bài 11: Crossing extended Finish (z = +35.0 heading +Z along x = 28.5) with right signal active -> PASSED with 85/100!
scorer.completed.add('parallel-parking')
car.toggleIndicator('right')
car.speed = 1.5
scorer.update(0.1, new Vector3(28.5, 0, 33.5), 0, car, 'G')
scorer.update(0.1, new Vector3(28.5, 0, 35.8), 0, car, 'G')
assert.equal(scorer.status, 'passed')
assert.equal(scorer.score, 85)
assert.ok(events.includes('PASS:85'))

// Emergency Stop Hazard Penalty Test across D2 (ignoring siren for > 5.0s -> -10 pts!)
const emScorer = new ExamScoring(mockVoice)
emScorer.startExam(false, 'D2')
emScorer.completed.add('vertical-parking')
const emCar = new CarState()
emCar.speed = 2.0
emScorer.update(0.1, new Vector3(2.2, 0, -18.0), Math.PI, emCar, 'G')
assert.equal(emScorer.emergencyPhase, 'alarm', 'Emergency siren must trigger at D2 on Northbound straight after Bài 7B')
for (let i = 0; i < 55; i++) emScorer.update(0.1, new Vector3(2.2, 0, -18.0), Math.PI, emCar, 'G')
assert.equal(emScorer.score, 90, 'failing to stop & turn on Hazards within 5s must deduct 10 pts')

// Hill rollback > 50cm test -> immediate FAIL!
const rollbackScorer = new ExamScoring(mockVoice)
rollbackScorer.startExam()
rollbackScorer.update(0.1, new Vector3(59.8, smoothHillY(2.0), 2.0), Math.PI, car, 'G')
rollbackScorer.update(0.1, new Vector3(59.8, smoothHillY(2.7), 2.7), Math.PI, car, 'G')
assert.equal(rollbackScorer.status, 'failed', 'rolling back > 50cm on hill must immediately fail exam')

// 5. Full 11-Station Autonomous Exam Demo ("Mô Phỏng") in Real Rapier 3D Physics -> 100/100 PASS!
// Includes the steeper 2.15m hill trimesh, 20s signal cycle (7s G / 3s Y / 10s R), enclosed QCVN T-box curbs & S-curve islands!
const demoPhysics = await VehiclePhysics.create(viosSpec)
const hillSteps = 48
const hillVerts = []
const hillIdx = []
for (let i = 0; i <= hillSteps; i++) {
  const z = 10 - (40 * i) / hillSteps
  const y = smoothHillY(z)
  hillVerts.push(58 - 3.5, y, z, 58 + 3.5, y, z)
  if (i < hillSteps) {
    const k = i * 2
    hillIdx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
  }
}
demoPhysics.world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(hillVerts), new Uint32Array(hillIdx)).setFriction(0.95))

// Add enclosed QCVN T-box curbs & widened Bài 6B S-curve curbs to verify zero curb snags & zero non-bay reverses!
const addCurbCollider = (x1, z1, x2, z2) => {
  const dx = x2 - x1, dz = z2 - z1
  const len = Math.hypot(dx, dz)
  const yaw = Math.atan2(dx, dz)
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw)
  demoPhysics.world.createCollider(
    RAPIER.ColliderDesc.cuboid(0.12, 0.14, len / 2)
      .setTranslation((x1 + x2) / 2, 0.10, (z1 + z2) / 2)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      .setCollisionGroups((2 << 16) | 0xffff)
      .setFriction(0.4),
  )
}
const addIslandBox = (cx, cz, w, d) => {
  addCurbCollider(cx - w / 2, cz - d / 2, cx + w / 2, cz - d / 2)
  addCurbCollider(cx + w / 2, cz - d / 2, cx + w / 2, cz + d / 2)
  addCurbCollider(cx + w / 2, cz + d / 2, cx - w / 2, cz + d / 2)
  addCurbCollider(cx - w / 2, cz + d / 2, cx - w / 2, cz - d / 2)
}
// Flipped Court 1 dead-end walls + widened 2.65m recessed Bay 1 curbs (opens SOUTH z=38.6, Bay 1 on WEST wall at cz=26.0!)
addCurbCollider(-31.2, 19.8, -31.2, 38.6)
addCurbCollider(-38.0, 19.8, -31.2, 19.8)
addCurbCollider(-38.0, 19.8, -38.0, 24.375)
addCurbCollider(-38.0, 27.625, -38.0, 38.6)
addCurbCollider(-38.0, 24.375, -43.85, 24.375)
addCurbCollider(-43.85, 24.375, -43.85, 27.625)
addCurbCollider(-43.85, 27.625, -38.0, 27.625)
// Widened Bài 4B 4.6m Đôi đũa & Chữ Z curbs + widened 5.1m Bài 6B true Letter "S" curved curbs + Bài 7B grass islands!
addCurbCollider(23.2, -39.5, 23.2, -16.5)
addCurbCollider(27.8, -39.5, 27.8, -21.1)
addCurbCollider(27.8, -21.1, 38.4, -21.1)
addCurbCollider(23.2, -16.5, 33.8, -16.5)
addCurbCollider(38.4, -21.1, 38.4, 2.8)
addCurbCollider(33.8, -16.5, 33.8, -2.4)
const sEdges = buildSCurveEdges(S_CURVE_HALF_WIDTH)
for (let i = 0; i < sEdges.left.length - 1; i++) {
  addCurbCollider(sEdges.left[i][0], sEdges.left[i][1], sEdges.left[i + 1][0], sEdges.left[i + 1][1])
  addCurbCollider(sEdges.right[i][0], sEdges.right[i][1], sEdges.right[i + 1][0], sEdges.right[i + 1][1])
}
addIslandBox(-32.25, 13.4, 52.5, 12.2)
addIslandBox(-51.35, 29.2, 14.3, 18.8)
addIslandBox(-27.8, 29.2, 6.2, 18.8)
addIslandBox(-8.6, 29.2, 5.6, 18.8)

// Add parallel-1 flush bay curbs (cx = 16.0, cz = 33.0, depth = 8.40 -> front 28.54, rear 37.46) matching ExamGrounds!
addCurbCollider(17.48, 28.54, 17.48, 37.46)
addCurbCollider(14.76, 28.54, 17.48, 28.54)
addCurbCollider(14.76, 37.46, 17.48, 37.46)

const demoCar = new CarState()
demoCar.trainingMode = true
demoCar.transmission = 'B1'
demoCar.steeringHoldMode = true
demoCar.toggleEngine()
for (let i = 0; i < 120; i++) demoCar.update(1 / 60)
demoPhysics.reset(demoCar, getStationPose('start'))

const demoScorer = new ExamScoring(mockVoice)
const demoDriver = new ExamDemoDriver()
demoScorer.startExam(true, 'D1')
demoDriver.start(demoCar)

const euler = new Euler(0, 0, 0, 'YXZ')
const quat = new Quaternion()
const pos = new Vector3()
let demoSec = 0
let peakHillY = 0
let nonBayReverseSteps = 0
let firstNonBayR = ''
for (let step = 0; step < 60 * 500; step++) {
  demoSec = step / 60
  const sigT = demoSec % 20
  const signalPhase = sigT < 7 ? 'G' : sigT < 10 ? 'Y' : 'R'
  const t = demoPhysics.body.translation()
  const r = demoPhysics.body.rotation()
  pos.set(t.x, t.y, t.z)
  if (pos.x > 53 && pos.y > peakHillY) peakHillY = pos.y
  quat.set(r.x, r.y, r.z, r.w)
  euler.setFromQuaternion(quat, 'YXZ')
  const bay = evaluateNearestBay(pos, euler.y)
  demoCar.speedLimitKmh = isInSpeedChangeZone(pos.x, pos.z) ? 32 : 22.5
  demoPhysics.update(1 / 60, demoCar, dt => demoDriver.step(dt, pos, euler.y, demoCar, signalPhase, bay, demoScorer.emergencyPhase))
  demoScorer.update(1 / 60, pos, euler.y, demoCar, signalPhase, bay)
  const inParkingZone = (pos.x < -10 && pos.z > 18) || (pos.x > 9 && pos.x < 19 && pos.z > 18 && pos.z < 39.2)
  if (demoCar.gear === 'R' && !inParkingZone) {
    nonBayReverseSteps++
    if (!firstNonBayR) firstNonBayR = `(${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}) at ${demoSec.toFixed(1)}s`
  }
  if (!demoDriver.active) break
}
assert.equal(nonBayReverseSteps, 0, `Auto-Demo must NEVER shift Reverse outside parking bays (Bài 4B / 6B must be 100% clean forward!), saw ${nonBayReverseSteps} R steps @ ${firstNonBayR}`)
assert.ok(peakHillY >= 1.68 && peakHillY <= 2.05, `Corolla must climb the 1.80m (12%) hill cleanly from a dead stop, peak y=${peakHillY.toFixed(2)}m`)
assert.equal(demoScorer.emergencyPhase, 'done', `Auto-Demo must trigger & cleanly pass Emergency Stop (Hazard), got ${demoScorer.emergencyPhase}`)
assert.equal(demoScorer.status, 'passed', `Auto-Demo must pass exam, got ${demoScorer.status} (${demoScorer.score}, deductions=${JSON.stringify(demoScorer.deductions)})`)
assert.equal(demoScorer.score, 100, `Auto-Demo must score 100/100, got ${demoScorer.score} (${JSON.stringify(demoScorer.deductions)})`)
assert.equal(demoScorer.completed.size, 11, `Auto-Demo must complete all 11 stations, got ${demoScorer.completed.size}`)
assert.ok(demoSec < 540, `Auto-Demo should finish briskly well under 18 min (1080s), took ${Math.round(demoSec)}s`)
assert.ok(pos.x >= 38 && pos.x <= 48 && pos.z >= 44 && pos.z <= 50, `Auto-Demo must park beside Driving School hall after Finish (not return to Start line), ended at (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)})`)

// 5b. In-Place Demo Resume & Unstick Recovery Pose checks
const resumeTestDriver = new ExamDemoDriver()
resumeTestDriver.resumeInPlace(new Vector3(-36.32, 0, 31.5), demoCar)
assert.equal(resumeTestDriver.active, true, 'resumeInPlace must reactivate Auto-Demo in place')
assert.ok(resumeTestDriver.hasProgress, 'resumeInPlace mid-course must NOT reset back to Bài 1 index 0')
const recovery = resumeTestDriver.getInPlaceRecoveryPose(new Vector3(-36.32, 0, 31.5))
assert.ok(recovery.position.distanceTo(new Vector3(-36.32, 0, 31.5)) < 6.0, 'in-place recovery must respawn near current location, not Bài 1')

// 6. Human-like Adaptive Bay Self-Correction Test (deliberately crooked & tight inside flipped Bay 1 vertical-1!)
demoPhysics.reset(demoCar, {
  position: new Vector3(-39.6, 0.05, 25.58),
  rotation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2 - 0.24),
})
demoDriver.startAtBay('vertical', demoCar, true)
let triggeredAdjust = false
let fixedInside = false
for (let step = 0; step < 60 * 30; step++) {
  const t = demoPhysics.body.translation()
  const r = demoPhysics.body.rotation()
  pos.set(t.x, t.y, t.z)
  quat.set(r.x, r.y, r.z, r.w)
  euler.setFromQuaternion(quat, 'YXZ')
  const bay = evaluateNearestBay(pos, euler.y)
  demoCar.speedLimitKmh = 15
  demoPhysics.update(1 / 60, demoCar, dt => demoDriver.step(dt, pos, euler.y, demoCar, 'G', bay))
  if (demoDriver.isSelfCorrecting) triggeredAdjust = true
  if (bay?.kind === 'vertical' && bay.fullyInside) {
    fixedInside = true
    break
  }
}
assert.equal(triggeredAdjust, true, 'Demo driver must detect tight/crooked bay and trigger human forward adjustment')
assert.equal(fixedInside, true, 'Demo driver must successfully pull forward, straighten, and park cleanly inside bay')
demoPhysics.dispose()

// 7. Official QCVN Station Time Limits (Start 20s -5 / 30s FAIL · Hill 30s FAIL · Vertical & Parallel -5 per 2 min)
{
  const idleCar = new CarState()
  idleCar.trainingMode = true
  idleCar.speed = 0

  // 7a. Start line: >20s = -5pts, >30s = immediate FAIL
  const startTest = new ExamScoring()
  startTest.startExam()
  const startPos = new Vector3(59.8, 0, 41.0)
  for (let i = 0; i < 21; i++) startTest.update(1, startPos, Math.PI, idleCar, 'G')
  assert.equal(startTest.score, 95, 'Start >20s must deduct 5 points')
  assert.equal(startTest.status, 'running', 'Start at 21s must still be running')
  for (let i = 0; i < 10; i++) startTest.update(1, startPos, Math.PI, idleCar, 'G')
  assert.equal(startTest.status, 'failed', 'Start >30s must immediately fail exam (Game Over)')

  // 7b. Hill Start: >30s after stopping on hill without clearing = immediate FAIL
  const hillTest = new ExamScoring()
  hillTest.startExam()
  hillTest.completed.add('start')
  hillTest.completed.add('pedestrian')
  const hillPos = new Vector3(59.8, smoothHillY(1.45), 1.45)
  for (let i = 0; i < 5; i++) hillTest.update(0.1, hillPos, Math.PI, idleCar, 'G') // stop held >= 0.25s
  assert.equal(hillTest.status, 'running', 'Clean hill stop should keep exam running')
  for (let i = 0; i < 31; i++) hillTest.update(1, hillPos, Math.PI, idleCar, 'G')
  assert.equal(hillTest.status, 'failed', 'Hill stop >30s without clearing must immediately fail exam')

  // 7c. Vertical Parking: -5pts at 2:00, another -5pts at 4:00 (and pauses while queued!)
  const vertTest = new ExamScoring()
  vertTest.startExam()
  vertTest.completed.add('start')
  vertTest.completed.add('s-curve')
  const vertPos = new Vector3(-36.68, 0, 26.0)
  for (let i = 0; i < 60; i++) vertTest.update(1, vertPos, 0, idleCar, 'G', undefined, true) // queued -> clock paused!
  assert.equal(vertTest.score, 100, 'Queued waiting must NOT tick vertical parking timer')
  for (let i = 0; i < 121; i++) vertTest.update(1, vertPos, 0, idleCar, 'G')
  assert.equal(vertTest.score, 95, 'Vertical parking >2 min must deduct 5 points')
  for (let i = 0; i < 120; i++) vertTest.update(1, vertPos, 0, idleCar, 'G')
  assert.equal(vertTest.score, 90, 'Vertical parking >4 min must deduct another 5 points (repeating every 2 min)')

  // 7d. Parallel Parking: -5pts at 2:00, another -5pts at 4:00
  const parTest = new ExamScoring()
  parTest.startExam()
  parTest.completed.add('start')
  parTest.completed.add('speed-change')
  const parPos = new Vector3(13.7, 0, 32.0)
  for (let i = 0; i < 121; i++) parTest.update(1, parPos, Math.PI, idleCar, 'G')
  assert.equal(parTest.score, 95, 'Parallel parking >2 min must deduct 5 points')
  for (let i = 0; i < 120; i++) parTest.update(1, parPos, Math.PI, idleCar, 'G')
  assert.equal(parTest.score, 90, 'Parallel parking >4 min must deduct another 5 points')

  // 8a. Direct-Fail: Wrong Exam Sequence (entering Bài 5 Crossroads before completing Bài 4 -> immediate Game Over!)
  const seqTest = new ExamScoring()
  seqTest.startExam()
  seqTest.completed.add('start')
  seqTest.update(0.1, new Vector3(0, 0, 2.0), Math.PI, idleCar, 'G')
  assert.equal(seqTest.status, 'failed', 'Entering Station 5 before Station 4 must immediately fail (Game Over)')
  assert.ok(seqTest.failReasonVi.includes('Đi sai trình tự'), 'failReasonVi must clearly explain wrong sequence')

  // 8b. Direct-Fail: Curb Mount (wheel climbing onto grass island -> immediate Game Over!)
  const curbTest = new ExamScoring()
  curbTest.startExam()
  curbTest.completed.add('start')
  curbTest.update(0.1, new Vector3(13.5, 0.15, -21.3), 0, idleCar, 'G')
  assert.equal(curbTest.status, 'failed', 'Mounting a curbed grass island must immediately fail (Game Over)')
  assert.ok(curbTest.failReasonVi.includes('leo lên vỉa hè'), 'failReasonVi must clearly explain curb mount')

  // 8c. Lightweight 2D XZ Wheel-vs-Line-Segment "ống hơi" check inside flipped Vertical Bay (-5pts when tire touches inner pipe!)
  const pipeTest = new ExamScoring()
  pipeTest.startExam()
  pipeTest.completed.add('start')
  pipeTest.completed.add('s-curve')
  // Widened Bay 1 side wall is at z = 27.325 (cx=-40.775, cz=26.0, width=2.65): car centered at z=26.57 puts right wheels right on z=27.31 (within 0.08m!)
  const pipePos = new Vector3(-40.775, 0.05, 26.57)
  const pipeBay = evaluateNearestBay(pipePos, Math.PI / 2)
  pipeTest.update(0.1, pipePos, Math.PI / 2, idleCar, 'G', pipeBay)
  assert.equal(pipeTest.score, 95, '2D wheel-vs-segment sensor pipe touch inside bay must deduct 5 points')

  // 9. Vietnam Intersection Right-of-Way & Anti-Deadlock (Bài 4 exit + Crossroads 5 rules)
  // 9a. Car exiting Bài 4 heading West on z=+0.2 MUST NOT wait for an adjacent/opposing car on z=+4.5 or x=+12!
  assert.equal(
    shouldYieldToVehicle(
      { x: 18.0, z: 0.2, yaw: -Math.PI / 2, speedMs: 1.5, priorityRank: 0 },
      { x: 11.5, z: 4.2, yaw: Math.PI / 2, speedMs: 2.0, priorityRank: 1 },
    ),
    false,
    'Exiting Bài 4 must NOT wait for an opposing car in an adjacent lane',
  )
  // 9b. Car ALREADY INSIDE intersection has absolute priority over car outside!
  assert.equal(
    shouldYieldToVehicle(
      { x: 1.0, z: 2.0, yaw: -Math.PI / 2, speedMs: 2.0, priorityRank: 1 },
      { x: -2.2, z: -6.5, yaw: 0, speedMs: 2.0, priorityRank: 0 },
    ),
    false,
    'Car already inside intersection box must NEVER yield to a car still outside',
  )
  assert.equal(
    shouldYieldToVehicle(
      { x: -2.2, z: -6.5, yaw: 0, speedMs: 2.0, priorityRank: 0 },
      { x: 1.0, z: 2.0, yaw: -Math.PI / 2, speedMs: 2.0, priorityRank: 1 },
    ),
    true,
    'Car outside intersection MUST yield to a car already inside the intersection box',
  )
  // 9c. Right-hand rule when approaching simultaneously: car coming from RIGHT has priority over car on LEFT!
  // Self at (8.0, 0.2) heading West (-PI/2): right side is North (-Z). Other at (-2.2, -6.2) heading South (0) approaches from our RIGHT!
  assert.equal(
    shouldYieldToVehicle(
      { x: 8.0, z: 0.2, yaw: -Math.PI / 2, speedMs: 1.5, priorityRank: 0 },
      { x: 2.2, z: -6.2, yaw: 0, speedMs: 2.0, priorityRank: 1 },
    ),
    true,
    'Car approaching intersection must yield to vehicle approaching from its RIGHT',
  )
  assert.equal(
    shouldYieldToVehicle(
      { x: 2.2, z: -6.2, yaw: 0, speedMs: 2.0, priorityRank: 1 },
      { x: 8.0, z: 0.2, yaw: -Math.PI / 2, speedMs: 1.5, priorityRank: 0 },
    ),
    false,
    'Car with clear right side must NOT yield to vehicle coming from its LEFT (breaks mutual deadlock!)',
  )
  // 9d. Two opposing straight cars at Crossroads 5 (x=+2.2 heading North vs x=-2.2 heading South, 4.4m apart) pass freely!
  assert.equal(
    shouldYieldToVehicle(
      { x: 2.2, z: 7.5, yaw: Math.PI, speedMs: 2.0, priorityRank: 0 },
      { x: -2.2, z: -3.5, yaw: 0, speedMs: 2.0, priorityRank: 1 },
    ),
    false,
    'Opposing straight cars in separate right-hand lanes must pass each other without deadlocking',
  )

  // 10. Station-selection sync: jumping to Bài 5 & starting/resuming Auto-Demo must NOT fail sequence or reverse!
  const jumpScorer = new ExamScoring()
  jumpScorer.startFromStation('intersection')
  assert.equal(jumpScorer.completed.has('wheel-track-z'), true, 'startFromStation(intersection) must pre-complete prerequisite Bài 4')
  jumpScorer.update(0.1, new Vector3(0, 0, 2.0), -Math.PI / 2, idleCar, 'G')
  assert.equal(jumpScorer.status, 'running', 'Crossing Bài 5 after selecting Bài 5 must NOT trigger wrong-sequence Game Over')

  const jumpDemo = new ExamDemoDriver()
  const stPose5 = getStationPose('intersection')
  jumpDemo.syncToStation('intersection', stPose5.position)
  jumpDemo.resumeInPlace(stPose5.position, idleCar, -Math.PI / 2)
  assert.equal(jumpDemo.active, true, 'resumeInPlace after station selection must activate cleanly')

  // 11. Weak GPU auto-detection & 3-tier Graphics Profiles (mirrors MUST stay active in all 3 tiers!)
  assert.equal(classifyGpuPreset('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))'), 'ultra-low')
  assert.equal(classifyGpuPreset('Intel(R) HD Graphics 4000'), 'ultra-low')
  assert.equal(classifyGpuPreset('Intel(R) UHD Graphics 630'), 'low')
  assert.equal(classifyGpuPreset('ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU Direct3D11)'), 'default')
  for (const key of ['default', 'low', 'ultra-low']) {
    const p = GRAPHICS_PROFILES[key]
    assert.ok(p.mirrorRes[0] >= 128 && p.mirrorRes[1] >= 80, `${key} preset must preserve readable wing mirrors`)
  }
  assert.equal(GRAPHICS_PROFILES.low.shadows, false, 'Low preset must disable real-time shadows')
  assert.equal(GRAPHICS_PROFILES['ultra-low'].antialias, false, 'Ultra-Low preset must disable antialiasing')
  assert.equal(GRAPHICS_PROFILES['ultra-low'].hideDecorativeFoliage, true, 'Ultra-Low preset must hide decorative foliage')

  // 12. Bài 10B 1-Shot South-Straight Turn-In & Parallel Parking (MUST park with ZERO self-correction adjustments!)
  const parPhys = await VehiclePhysics.create(viosSpec)
  const addC = (x1, z1, x2, z2) => {
    const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz)
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw)
    parPhys.world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.12, 0.14, len / 2)
        .setTranslation((x1 + x2) / 2, 0.10, (z1 + z2) / 2)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setCollisionGroups((2 << 16) | 0xffff)
        .setFriction(0.4),
    )
  }
  const addB = (cx, cz, w, d) => {
    addC(cx - w / 2, cz - d / 2, cx + w / 2, cz - d / 2)
    addC(cx + w / 2, cz - d / 2, cx + w / 2, cz + d / 2)
    addC(cx + w / 2, cz + d / 2, cx - w / 2, cz + d / 2)
    addC(cx - w / 2, cz + d / 2, cx - w / 2, cz - d / 2)
  }
  addC(17.48, 28.54, 17.48, 37.46)
  addC(14.84, 28.54, 17.48, 28.54)
  addC(14.84, 37.46, 17.48, 37.46)
  addB(5.7, 24.9, 2.2, 28.2)
  addB(18.9, 26.2, 3.0, 25.4)
  const parCar = new CarState()
  parCar.trainingMode = true; parCar.transmission = 'B1'; parCar.steeringHoldMode = true; parCar.toggleEngine()
  for (let i = 0; i < 120; i++) parCar.update(1 / 60)
  parPhys.reset(parCar, { position: new Vector3(-5.0, 0.05, 46.6), rotation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2) })
  const parDriver = new ExamDemoDriver()
  parDriver.resumeInPlace(new Vector3(-5.0, 0.05, 46.6), parCar, Math.PI / 2)
  let parAdjusts = 0, parParked = false
  for (let step = 0; step < 60 * 45; step++) {
    const t = parPhys.body.translation(), r = parPhys.body.rotation()
    pos.set(t.x, t.y, t.z); quat.set(r.x, r.y, r.z, r.w); euler.setFromQuaternion(quat, 'YXZ')
    const bay = evaluateNearestBay(pos, euler.y)
    parCar.speedLimitKmh = 24
    parPhys.update(1 / 60, parCar, dt => parDriver.step(dt, pos, euler.y, parCar, 'G', bay))
    if (parDriver.isSelfCorrecting) parAdjusts++
    if (bay?.kind === 'parallel' && bay.fullyInside) { parParked = true; break }
  }
  parPhys.dispose()
  assert.equal(parParked, true, 'South-straight entry into Bài 10B must park cleanly inside parallel bay')
  assert.equal(parAdjusts, 0, `South-straight entry into Bài 10B must succeed in 1 shot with 0 adjustments, got ${parAdjusts}`)

  // 13. Authentic Start-Line Straight-Stop Trigger ("đứng thẳng trước vạch xuất phát mới hô Bắt đầu thi!")
  let lineupStartedCount = 0
  const lineupScorer = new ExamScoring({
    ...mockVoice,
    announceWelcome() {},
    announceStart() { lineupStartedCount++ },
  })
  lineupScorer.startExam(true)
  assert.equal(lineupStartedCount, 0, 'startExam(true) must NOT play "Bắt đầu thi!" before lining up straight at Start')
  // Waiting back at staging z=44.2 or crooked (yaw = PI + 0.5) must NOT trigger start or tick 20s timer
  for (let i = 0; i < 10; i++) lineupScorer.update(0.2, new Vector3(59.8, 0, 44.2), Math.PI, idleCar, 'G')
  for (let i = 0; i < 10; i++) lineupScorer.update(0.2, new Vector3(59.8, 0, 39.8), Math.PI + 0.5, idleCar, 'G')
  assert.equal(lineupStartedCount, 0, 'Must NOT trigger start while back at staging or crooked')
  assert.equal(lineupScorer.elapsedSec, 0, 'Exam clock must stay at 0 while waiting to line up straight')
  // Pull up straight & stop at z=39.8 for 0.5s -> triggers "Bắt đầu thi!"
  for (let i = 0; i < 5; i++) lineupScorer.update(0.12, new Vector3(59.8, 0, 39.8), Math.PI, idleCar, 'G')
  assert.equal(lineupStartedCount, 1, 'Stopping straight before Start line must trigger "Bắt đầu thi!"')

  // 14. Post-Bài 10B Final Traffic Light Intersection (announcements + right signal check) & Official 3 Emergency D Spots (D1..D3, max 1 per run!)
  assert.equal(examEmergencySpots.length, 3, 'Must define exactly 3 official emergency-stop D spots (D1, D2, D3)')
  const postParEvents = []
  const postParScorer = new ExamScoring({
    ...mockVoice,
    announceStation(st) { postParEvents.push(st) },
  })
  postParScorer.startExam(false, 'D3')
  postParScorer.completed.add('start')
  postParScorer.completed.add('speed-change')
  postParScorer.completed.add('parallel-parking')
  const postParCar = new CarState()
  postParCar.speed = 1.5
  // Exiting parallel bay onto lane (x=12.4, z=20.0) -> announces 'intersection' ("Bài thi qua ngã tư có tín hiệu")
  postParScorer.update(0.1, new Vector3(12.4, 0, 20.0), Math.PI, postParCar, 'G')
  assert.ok(postParEvents.includes('intersection'), 'Exiting Bài 10B must announce final traffic-light intersection')
  // Crossing z = 9.8 WITHOUT right turn signal -> -5 pts & announces 'finish'
  postParScorer.update(0.1, new Vector3(12.4, 0, 10.6), Math.PI, postParCar, 'G')
  postParScorer.update(0.1, new Vector3(12.4, 0, 9.2), Math.PI, postParCar, 'G')
  assert.equal(postParScorer.score, 95, 'Crossing final traffic light after Bài 10B without right turn signal must deduct 5 pts')
  assert.ok(postParEvents.includes('finish'), 'Clearing final traffic light must announce Finish station')

  // Verify each of the 3 spots (D1, D2, D3) triggers when active, AND once D1 completes, D2 & D3 MUST NEVER fire again!
  for (const spot of examEmergencySpots) {
    const sTest = new ExamScoring(mockVoice)
    sTest.startExam(false, spot.id)
    sTest.completed.add(spot.requires)
    sTest.update(0.1, new Vector3(spot.x, 0, spot.z), spot.yaw, postParCar, 'G')
    assert.equal(sTest.emergencyPhase, 'alarm', `Emergency spot ${spot.id} must trigger when active`)
  }
  const onceTest = new ExamScoring(mockVoice)
  onceTest.startExam(false, 'D1')
  onceTest.completed.add('intersection')
  onceTest.completed.add('vertical-parking')
  onceTest.completed.add('rail-crossing')
  const onceCar = new CarState()
  onceCar.speed = 0
  onceTest.update(0.1, new Vector3(-24.0, 0, -2.0), -Math.PI / 2, onceCar, 'G')
  assert.equal(onceTest.emergencyPhase, 'alarm', 'D1 must trigger first')
  onceCar.toggleHazards()
  onceTest.update(0.1, new Vector3(-24.0, 0, -2.0), -Math.PI / 2, onceCar, 'G')
  // Authentic 10.0s holding wait before clear beep "Tút!"
  for (let i = 0; i < 80; i++) onceTest.update(0.1, new Vector3(-24.0, 0, -2.0), -Math.PI / 2, onceCar, 'G')
  assert.equal(onceTest.emergencyPhase, 'holding', 'Emergency must still be holding at 8.0s (waits full 10.0s before Tút!)')
  for (let i = 0; i < 25; i++) onceTest.update(0.1, new Vector3(-24.0, 0, -2.0), -Math.PI / 2, onceCar, 'G')
  assert.equal(onceTest.emergencyPhase, 'cleared', 'Emergency must reach cleared after 10.0s hold')
  onceCar.toggleHazards()
  onceTest.update(0.1, new Vector3(-24.0, 0, -2.0), -Math.PI / 2, onceCar, 'G')
  assert.equal(onceTest.emergencyPhase, 'done', 'D1 must finish cleanly')
  // Passing through D2 and D3 afterwards MUST stay 'done' and never fire again!
  onceTest.update(0.1, new Vector3(2.2, 0, -19.0), Math.PI, onceCar, 'G')
  onceTest.update(0.1, new Vector3(-44.0, 0, -42.35), -Math.PI / 2, onceCar, 'G')
  assert.equal(onceTest.emergencyPhase, 'done', 'After D1 completes, D2 and D3 must NEVER trigger again in the same exam run')

  // Stopping Auto-Demo via "Dừng MP" MUST engage handbrake!
  const stopTestDriver = new ExamDemoDriver()
  const stopCar = new CarState()
  stopCar.handbrake = false
  stopTestDriver.start(stopCar)
  stopTestDriver.stop(stopCar, true)
  assert.equal(stopTestDriver.active, false)
  assert.equal(stopCar.handbrake, true, 'Stopping Auto-Demo via Dừng MP must pull handbrake')

  // 15. Turn-signal 105°-120° mechanical auto-cancel + Parallel bay rear acceptance line + Single-station scored practice
  const sigCancel = new IndicatorAutoCancel()
  const sigCar = new CarState()
  sigCar.toggleIndicator('left')
  sigCar.steering = 115 / 540 // turned left ~115° -> arms cam
  sigCancel.update(sigCar)
  assert.equal(sigCar.leftIndicator, true, 'Left signal stays ON while holding 115° left turn')
  sigCar.steering = 30 / 540 // returned straight -> auto-cancels!
  sigCancel.update(sigCar)
  assert.equal(sigCar.leftIndicator, false, 'Left signal must auto-cancel after turning >=105° and returning straight')
  // Opposite steering >=110° cancels immediately
  sigCar.toggleIndicator('left')
  sigCar.steering = -115 / 540
  sigCancel.update(sigCar)
  assert.equal(sigCar.leftIndicator, false, 'Left signal must auto-cancel when turning >=110° right (opposite)')

  // Parallel bay lowered rear yellow acceptance line check:
  // Dead center (z = 32.0, backCm = 105cm) MUST NOT pass yet; backing deeper past the yellow line (z = 32.65, backCm = 40cm) MUST pass!
  const pBay = examParkingBays.find(b => b.id === 'parallel-1')
  const pShallow = evaluateNearestBay(new Vector3(pBay.cx, 0, pBay.cz), pBay.yaw)
  assert.ok(pShallow && !pShallow.fullyInside, `Car at shallow center of parallel-1 before lowered rear yellow line must NOT pass yet: ${JSON.stringify(pShallow)}`)
  const pDeep = evaluateNearestBay(new Vector3(pBay.cx, 0, pBay.cz + 1.75), pBay.yaw)
  assert.ok(pDeep && pDeep.fullyInside, `Car backed deep past lowered rear yellow line inside parallel-1 must pass: ${JSON.stringify(pDeep)}`)

  // Single-station scored practice via startFromStation -> immediately 100/100 running!
  const singleScorer = new ExamScoring(mockVoice)
  singleScorer.startFromStation('parallel-parking')
  assert.equal(singleScorer.status, 'running')
  assert.equal(singleScorer.score, 100)
  assert.equal(singleScorer.currentStation, 'parallel-parking')

  // 16. QCVN >24 km/h Overspeed Law (3s = -1pt, 1-2s brief dip = 0pt, >1 min / <80pts = FAIL, Bài 9 exempt!)
  const spdScorer = new ExamScoring(mockVoice)
  spdScorer.startFromStation('pedestrian')
  const spdCar = new CarState()
  // 1-2s brief burst over 24 km/h then slowing down -> 0 deduction!
  spdCar.speed = 26 / 3.6
  for (let i = 0; i < 20; i++) spdScorer.update(0.1, new Vector3(59.8, 0, 28.0), Math.PI, spdCar, 'G')
  spdCar.speed = 20 / 3.6
  spdScorer.update(0.1, new Vector3(59.8, 0, 27.5), Math.PI, spdCar, 'G')
  assert.equal(spdScorer.score, 100, 'Brief 2s burst >24 km/h then slowing <=24 km/h must deduct 0 pts')
  // Inside Bài 9 Speed Change: 28 km/h for 10s -> 0 deduction (exempt!)
  spdScorer.completed.add('rail-crossing')
  spdCar.speed = 28 / 3.6
  for (let i = 0; i < 100; i++) spdScorer.update(0.1, new Vector3(-66.55, 0, 0.0), 0, spdCar, 'G')
  assert.equal(spdScorer.score, 100, 'Exceeding 24 km/h inside Bài 9 Speed Change must deduct 0 pts')
  // Outside Bài 9: 3.1s above 24 km/h -> -1pt; continuing for 63s (>1 min, 21 pts total) -> 79/100 FAIL!
  for (let i = 0; i < 31; i++) spdScorer.update(0.1, new Vector3(59.8, 0, 27.0), Math.PI, spdCar, 'G')
  assert.equal(spdScorer.score, 99, '3s continuously >24 km/h outside Bài 9 must deduct 1 pt')
  for (let i = 0; i < 620; i++) spdScorer.update(0.1, new Vector3(59.8, 0, 27.0), Math.PI, spdCar, 'G')
  assert.equal(spdScorer.status, 'failed', 'Exceeding 24 km/h continuously >1 min (<80 pts) must fail exam')
  assert.ok(spdScorer.score < 80, `Expected <80 pts after >1 min overspeed, got ${spdScorer.score}`)

  // 17. ALL-FAULTS STRICT SCORING AUDIT (deliberately fail EVERY station to verify strict deductions & FAIL triggers!)
  const auditCar = new CarState()
  // 17a. Bài 1: Left signal NOT cancelled after passing Start -> -5 pts!
  const f1 = new ExamScoring(mockVoice)
  f1.startExam()
  auditCar.setCruiseIndicator('left')
  auditCar.speed = 1.5
  f1.update(0.1, new Vector3(59.8, 0, 37.0), Math.PI, auditCar, 'G')
  f1.update(0.1, new Vector3(59.8, 0, 35.0), Math.PI, auditCar, 'G')
  f1.update(0.1, new Vector3(59.8, 0, 25.5), Math.PI, auditCar, 'G')
  assert.equal(f1.score, 95, 'Failing to cancel left signal after Start line must deduct 5 pts')
  auditCar.setCruiseIndicator(undefined)

  // 17b. Bài 2: Strict ±50 cm tolerance (stopping 55 cm early must deduct 5 pts!)
  const f2 = new ExamScoring(mockVoice)
  f2.startFromStation('pedestrian')
  auditCar.speed = 0
  for (let i = 0; i < 4; i++) f2.update(0.1, new Vector3(59.8, 0, 22.35), Math.PI, auditCar, 'G')
  assert.equal(f2.score, 95, 'Stopping 59 cm before Bài 2 yellow line must deduct 5 pts under strict ±50cm rule')

  // 17c. Bài 3 Dốc Đề-pa — 2 distinct sensor zones per official QCVN law:
  // - Zone 1 (stopped early before yellow line >50cm): -5 pts only, STILL RUNNING!
  const f3Early = new ExamScoring(mockVoice)
  f3Early.startFromStation('hill-start')
  for (let i = 0; i < 4; i++) f3Early.update(0.1, new Vector3(59.8, smoothHillY(1.85), 1.85), Math.PI, auditCar, 'G')
  assert.equal(f3Early.score, 95, 'Stopping 59 cm BEFORE Bài 3 hill yellow line must deduct 5 pts only')
  assert.equal(f3Early.status, 'running', 'Stopping early on hill must allow continuing exam')
  // - Zone 2a (stopped PAST yellow line >50cm): IMMEDIATE DISQUALIFICATION (0 pts)!
  const f3Past = new ExamScoring(mockVoice)
  f3Past.startFromStation('hill-start')
  for (let i = 0; i < 4; i++) f3Past.update(0.1, new Vector3(59.8, smoothHillY(0.70), 0.70), Math.PI, auditCar, 'G')
  assert.equal(f3Past.status, 'failed', 'Stopping >50 cm PAST Bài 3 hill line must immediately disqualify')
  assert.equal(f3Past.score, 0, 'Immediate disqualification on hill must drop score to 0/100')
  // - Zone 2b (drove straight over hill WITHOUT stopping): IMMEDIATE DISQUALIFICATION (0 pts)!
  const f3Skip = new ExamScoring(mockVoice)
  f3Skip.startFromStation('hill-start')
  auditCar.speed = 2.0
  f3Skip.update(0.1, new Vector3(59.8, smoothHillY(-8.5), -8.5), Math.PI, auditCar, 'G')
  assert.equal(f3Skip.status, 'failed', 'Skipping Bài 3 hill stop completely must immediately disqualify')
  assert.equal(f3Skip.score, 0, 'Skipping hill stop must drop score to 0/100')

  // 17d. Bài 4B: Clipping Đôi đũa rail -> -5 pts; completely missing wheel-track corridor -> 0 pts DISQUALIFIED!
  const f4Clip = new ExamScoring(mockVoice)
  f4Clip.startFromStation('wheel-track-z')
  auditCar.speed = 1.2
  f4Clip.update(0.1, new Vector3(25.20, 0, -28.0), 0, auditCar, 'G') // rightWheelX = 24.46 (clips rail)
  assert.equal(f4Clip.score, 95, 'Clipping Bài 4B Đôi đũa rail must deduct 5 pts')
  const f4Miss = new ExamScoring(mockVoice)
  f4Miss.startFromStation('wheel-track-z')
  f4Miss.update(0.1, new Vector3(25.60, 0, -28.0), 0, auditCar, 'G') // rightWheelX = 24.86 (completely missed!)
  assert.equal(f4Miss.status, 'failed', 'Completely missing Bài 4B Đôi đũa must immediately disqualify')
  assert.equal(f4Miss.score, 0, 'Missing Đôi đũa must drop score to 0/100')

  // 17d2. Solid yellow divider line touch -> -5 pts, and repeating after 5.1s -> another -5 pts!
  const fYellow = new ExamScoring(mockVoice)
  fYellow.startFromStation('speed-change')
  auditCar.speed = 1.5
  fYellow.update(0.1, new Vector3(-65.0, 0, 0.0), 0, auditCar, 'G') // left wheel at -64.26 touches double yellow -64.3!
  assert.equal(fYellow.score, 95, 'Touching solid yellow divider line must deduct 5 pts')
  for (let i = 0; i < 52; i++) fYellow.update(0.1, new Vector3(-65.0, 0, 0.0), 0, auditCar, 'G')
  assert.equal(fYellow.score, 90, 'Staying on solid yellow line for >5s must deduct another 5 pts')
  // New central x = 0 solid yellow centerline South of Crossroads 5 -> -5 pts on touch!
  const fCenterYellow = new ExamScoring(mockVoice)
  fCenterYellow.startFromStation('vertical-parking')
  fCenterYellow.update(0.1, new Vector3(-0.70, 0, 20.0), 0, auditCar, 'G') // left wheel at +0.04 touches x = 0 solid yellow!
  assert.equal(fCenterYellow.score, 95, 'Touching new x = 0 solid yellow centerline must deduct 5 pts')
  // Hatched no-entry island between Bài 10B & Bài 11 -> -5 pts on touch (still running), driving past into Bài 11 before Bài 10B -> 0 pts FAIL!
  const fHatch = new ExamScoring(mockVoice)
  fHatch.startFromStation('parallel-parking')
  fHatch.update(0.1, new Vector3(20.5, 0, 44.0), Math.PI / 2, auditCar, 'G')
  assert.equal(fHatch.score, 95, 'Entering hatched no-entry island must deduct 5 pts')
  assert.equal(fHatch.status, 'running', 'Touching hatched zone alone must deduct 5 pts without instant fail')
  fHatch.update(0.1, new Vector3(28.5, 0, 36.5), 0, auditCar, 'G')
  assert.equal(fHatch.status, 'failed', 'Driving past hatched zone into Bài 11 before completing Bài 10B must immediately fail')
  assert.equal(fHatch.score, 0, 'Wrong sequence into Bài 11 must drop score to 0/100')

  // 17e. Bài 5: Running red light (-10 pts) + Bài 7B missing left signal (-5) + Bài 8 stopping 55cm early (-5) + Bài 11 missing right signal (-5) -> 75/100 FAIL!
  const fMulti = new ExamScoring(mockVoice)
  fMulti.startFromStation('intersection')
  auditCar.speed = 2.0
  // Run red light at Crossroads East arm (-10 -> 90)
  fMulti.update(0.1, new Vector3(6.5, 0, 0.2), -Math.PI / 2, auditCar, 'R')
  fMulti.update(0.1, new Vector3(5.0, 0, 0.2), -Math.PI / 2, auditCar, 'R')
  assert.equal(fMulti.score, 90, 'Running red light at Crossroads 5 must deduct 10 pts')
  // Skip left signal after Bài 7B (-5 -> 85)
  fMulti.completed.add('intersection')
  fMulti.completed.add('s-curve')
  fMulti.completed.add('vertical-parking')
  fMulti.update(0.1, new Vector3(-6.5, 0, 4.2), Math.PI / 2, auditCar, 'G')
  fMulti.update(0.1, new Vector3(-5.0, 0, 4.2), Math.PI / 2, auditCar, 'G')
  assert.equal(fMulti.score, 85, 'Missing left signal after Bài 7B must deduct 5 pts')
  // Stop 55cm early at Bài 8 Railway (-5 -> 80)
  auditCar.speed = 0
  for (let i = 0; i < 4; i++) fMulti.update(0.1, new Vector3(-15.65, 0, -42.35), -Math.PI / 2, auditCar, 'G')
  assert.equal(fMulti.score, 80, 'Stopping 55cm early at Bài 8 Railway must deduct 5 pts')
  // Cross Bài 11 Finish without right signal (-5 -> 75 -> FAILED!)
  fMulti.completed.add('speed-change')
  fMulti.completed.add('parallel-parking')
  auditCar.speed = 1.5
  fMulti.update(0.1, new Vector3(28.5, 0, 34.0), 0, auditCar, 'G')
  fMulti.update(0.1, new Vector3(28.5, 0, 35.8), 0, auditCar, 'G')
  assert.equal(fMulti.score, 75, 'Missing right signal at Finish must drop score to 75')
  assert.equal(fMulti.status, 'failed', 'Dropping below 80/100 must trigger THI TRƯỢT (failed)')

  // 17f. Bài 9: Failing BOTH >20 km/h AND <20 km/h checks -> -5 pts!
  const f9 = new ExamScoring(mockVoice)
  f9.startFromStation('speed-change')
  auditCar.speed = 15 / 3.6
  f9.update(0.1, new Vector3(-66.55, 0, 0.0), 0, auditCar, 'G')
  f9.update(0.1, new Vector3(-66.55, 0, 26.0), 0, auditCar, 'G')
  assert.equal(f9.score, 95, 'Failing to exceed 20 km/h in Bài 9 must deduct 5 pts')

  // 18. B2 Manual Transmission: 90% clutch depressed -> ZERO creep, Gear 1 caps <=20 km/h, Gear 2 clears >22 km/h!
  const b2Phys = await VehiclePhysics.create(viosSpec, [], { position: new Vector3(0, 0.05, 0), rotation: new Quaternion() })
  const b2Car = new CarState()
  b2Car.trainingMode = true
  b2Car.setTransmission('B2')
  assert.equal(b2Car.gear, '1', 'Switching to B2 must default to manual Gear 1')
  b2Car.toggleEngine()
  for (let i = 0; i < 120; i++) b2Car.update(1 / 60)
  b2Car.handbrake = false
  b2Car.clutch = 0.90
  b2Car.driveDemand = 0
  for (let i = 0; i < 90; i++) b2Phys.update(1 / 60, b2Car)
  assert.ok(Math.abs(b2Car.speed) < 0.08, `B2 with 90% clutch depressed must NOT creep, got ${(b2Car.speed * 3.6).toFixed(2)} km/h`)
  // Release clutch in Gear 1 with full throttle -> caps <= 20 km/h
  b2Car.clutch = 0
  b2Car.speedLimitKmh = 32
  b2Car.driveDemand = 1.0
  for (let i = 0; i < 180; i++) b2Phys.update(1 / 60, b2Car)
  assert.ok(b2Car.speed * 3.6 <= 20.5, `B2 Gear 1 must cap around 19.5 km/h, got ${(b2Car.speed * 3.6).toFixed(1)} km/h`)
  // Shift to Gear 2 -> accelerates cleanly past 22 km/h!
  b2Car.setGear('2')
  for (let i = 0; i < 150; i++) b2Phys.update(1 / 60, b2Car)
  assert.ok(b2Car.speed * 3.6 >= 22.0, `B2 Gear 2 must exceed 22 km/h for Bài 9, got ${(b2Car.speed * 3.6).toFixed(1)} km/h`)
  b2Phys.dispose()

  // 19. Full B2 Manual Bài 9 Speed-Change Run (1 -> 2 >20km/h -> 2 -> 1 <20km/h) vs Gear-1-Only Fail Check!
  const b2Run1Phys = await VehiclePhysics.create(viosSpec, [], { position: new Vector3(-66.55, 0.05, -32.0), rotation: new Quaternion() })
  const b2Run1Car = new CarState()
  b2Run1Car.trainingMode = true; b2Run1Car.setTransmission('B2'); b2Run1Car.toggleEngine()
  for (let i = 0; i < 120; i++) b2Run1Car.update(1 / 60)
  b2Run1Phys.reset(b2Run1Car, { position: new Vector3(-66.55, 0.05, -32.0), rotation: new Quaternion() })
  const b2Run1Scorer = new ExamScoring(mockVoice)
  b2Run1Scorer.startFromStation('speed-change')
  b2Run1Car.handbrake = false; b2Run1Car.clutch = 0; b2Run1Car.speedLimitKmh = 32; b2Run1Car.driveDemand = 1.0
  // Drive entire Bài 9 stuck in Gear 1 -> cannot exceed 20 km/h -> must deduct -5 pts!
  for (let step = 0; step < 60 * 16; step++) {
    b2Run1Phys.update(1 / 60, b2Run1Car)
    const t = b2Run1Phys.body.translation()
    b2Run1Scorer.update(1 / 60, new Vector3(t.x, t.y, t.z), 0, b2Run1Car, 'G')
    if (b2Run1Scorer.completed.has('speed-change')) break
  }
  assert.equal(b2Run1Scorer.completed.has('speed-change'), true, 'B2 Gear-1-only run must still reach finish of Bài 9')
  assert.equal(b2Run1Scorer.score, 95, `B2 staying in Gear 1 without shifting to Gear 2 must deduct -5 pts, got ${b2Run1Scorer.score}`)
  b2Run1Phys.dispose()

  // Now run authentic B2 Manual shifting 1 -> 2 at z=-18, accelerating >22 km/h, then braking & downshifting 2 -> 1 before z=+26 -> 100/100!
  const b2Run2Phys = await VehiclePhysics.create(viosSpec, [], { position: new Vector3(-66.55, 0.05, -32.0), rotation: new Quaternion() })
  const b2Run2Car = new CarState()
  b2Run2Car.trainingMode = true; b2Run2Car.setTransmission('B2'); b2Run2Car.toggleEngine()
  for (let i = 0; i < 120; i++) b2Run2Car.update(1 / 60)
  b2Run2Phys.reset(b2Run2Car, { position: new Vector3(-66.55, 0.05, -32.0), rotation: new Quaternion() })
  const b2Run2Scorer = new ExamScoring(mockVoice)
  b2Run2Scorer.startFromStation('speed-change')
  b2Run2Car.handbrake = false; b2Run2Car.clutch = 0; b2Run2Car.speedLimitKmh = 32
  let peakKmhB2 = 0
  for (let step = 0; step < 60 * 18; step++) {
    const t = b2Run2Phys.body.translation()
    if (t.z < -18.0) {
      b2Run2Car.setGear('1'); b2Run2Car.clutch = 0; b2Run2Car.driveDemand = 0.35; b2Run2Car.brake = 0
    } else if (t.z < 9.0) {
      b2Run2Car.setGear('2'); b2Run2Car.clutch = 0; b2Run2Car.driveDemand = 0.80; b2Run2Car.brake = 0
    } else {
      b2Run2Car.setGear('1'); b2Run2Car.clutch = 0; b2Run2Car.driveDemand = 0.25
      b2Run2Car.brake = b2Run2Car.speed * 3.6 > 16 ? 0.65 : 0
    }
    b2Run2Phys.update(1 / 60, b2Run2Car)
    const t2 = b2Run2Phys.body.translation()
    peakKmhB2 = Math.max(peakKmhB2, Math.abs(b2Run2Car.speed) * 3.6)
    b2Run2Scorer.update(1 / 60, new Vector3(t2.x, t2.y, t2.z), 0, b2Run2Car, 'G')
    if (b2Run2Scorer.completed.has('speed-change')) break
  }
  assert.ok(peakKmhB2 >= 21.5, `B2 Gear 2 Bài 9 run must exceed 21.5 km/h, got ${peakKmhB2.toFixed(1)} km/h`)
  assert.equal(b2Run2Scorer.completed.has('speed-change'), true, 'B2 Gear 1->2->1 run must complete Bài 9')
  assert.equal(b2Run2Scorer.score, 100, `B2 Gear 1->2->1 Bài 9 run must score 100/100, got ${b2Run2Scorer.score} (${JSON.stringify(b2Run2Scorer.deductions)})`)
  b2Run2Phys.dispose()

  // 20. Authentic Manual (Hạng B) 12% Đề-pa Half-Clutch Hill Start (STOP on ramp -> release clutch to 46% "Nửa côn" -> release handbrake -> climbs over crest with 0 gas & <=10cm rollback!)
  const hillB2Pos = [], hillB2Idx = []
  for (let i = 0; i <= 48; i++) {
    const z = 10 - (40 * i) / 48
    const y = smoothHillY(z)
    hillB2Pos.push(54.5, y, z, 61.5, y, z)
    if (i < 48) { const k = i * 2; hillB2Idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) }
  }
  const hillB2Phys = await VehiclePhysics.create(viosSpec, [], { position: new Vector3(59.8, smoothHillY(1.5) + 0.08, 1.5), rotation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI) })
  hillB2Phys.world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(hillB2Pos), new Uint32Array(hillB2Idx)).setFriction(0.95))
  const hillB2Car = new CarState()
  hillB2Car.trainingMode = true; hillB2Car.setTransmission('B2'); hillB2Car.toggleEngine()
  for (let i = 0; i < 120; i++) hillB2Car.update(1 / 60)
  hillB2Phys.reset(hillB2Car, { position: new Vector3(59.8, smoothHillY(1.5) + 0.08, 1.5), rotation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI) })
  // Hold stopped on 12% slope with handbrake ON & full clutch (95%)
  hillB2Car.handbrake = true; hillB2Car.clutch = 0.95; hillB2Car.driveDemand = 0
  for (let i = 0; i < 30; i++) hillB2Phys.update(1 / 60, hillB2Car)
  const startZ = hillB2Phys.body.translation().z
  // Bring clutch to 50% ("Nửa côn") then release handbrake with ZERO gas pedal!
  hillB2Car.clutch = 0.50
  hillB2Car.handbrake = false
  let maxRollback = 0
  for (let i = 0; i < 60 * 18; i++) {
    hillB2Phys.update(1 / 60, hillB2Car)
    const curZ = hillB2Phys.body.translation().z
    if (curZ - startZ > maxRollback) maxRollback = curZ - startZ
    if (curZ <= -5.5) break
  }
  const endZ = hillB2Phys.body.translation().z
  assert.ok(maxRollback <= 0.20, `Manual half-clutch (46%) 12% hill start must hold without rolling back >20cm, got ${(maxRollback * 100).toFixed(1)} cm`)
  assert.ok(endZ <= -5.0, `Manual half-clutch (46%) 12% hill start must climb smoothly over crest with 0 gas, reached z=${endZ.toFixed(2)}`)
  // Now verify dumping clutch to 0% on the 12% hill from dead stop with 0 gas STALLS the engine & deducts -5 pts!
  hillB2Phys.reset(hillB2Car, { position: new Vector3(59.8, smoothHillY(1.5) + 0.08, 1.5), rotation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI) })
  hillB2Car.handbrake = false; hillB2Car.clutch = 0; hillB2Car.driveDemand = 0
  const stallScorer = new ExamScoring(mockVoice)
  stallScorer.startFromStation('hill-start')
  for (let i = 0; i < 95; i++) {
    hillB2Phys.update(1 / 60, hillB2Car)
    stallScorer.update(1 / 60, new Vector3(59.8, smoothHillY(1.5), 1.5), Math.PI, hillB2Car, 'G')
  }
  hillB2Phys.dispose()
  assert.equal(hillB2Car.engineRunning, false, 'Dumping clutch to 0% on 12% hill from dead stop with 0 gas must STALL the engine!')
  assert.equal(stallScorer.score, 95, `Engine stall on 12% hill must deduct 5 pts, got ${stallScorer.score}`)

  // 21. Full B2 (Manual) Auto-Demo Half-Clutch Verification: Hill Start + Braking + Bài 9 Gear 1->2->1 with ZERO stalls & 100/100!
  const b2DemoPhys = await VehiclePhysics.create(viosSpec, [], getStationPose('hill-start'))
  b2DemoPhys.world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(hillB2Pos), new Uint32Array(hillB2Idx)).setFriction(0.95))
  const b2DemoCar = new CarState()
  b2DemoCar.trainingMode = true; b2DemoCar.setTransmission('B2'); b2DemoCar.steeringHoldMode = true; b2DemoCar.toggleEngine()
  for (let i = 0; i < 120; i++) b2DemoCar.update(1 / 60)
  b2DemoPhys.reset(b2DemoCar, getStationPose('hill-start'))
  const b2DemoScorer = new ExamScoring(mockVoice)
  b2DemoScorer.startFromStation('hill-start')
  const b2DemoDriver = new ExamDemoDriver()
  b2DemoDriver.startFromStation('hill-start', b2DemoCar, getStationPose('hill-start').position)
  assert.equal(b2DemoCar.transmission, 'B2', 'Auto-Demo must preserve B2 manual mode instead of forcing B1')
  for (let step = 0; step < 60 * 35; step++) {
    const t = b2DemoPhys.body.translation(), r = b2DemoPhys.body.rotation()
    pos.set(t.x, t.y, t.z); quat.set(r.x, r.y, r.z, r.w); euler.setFromQuaternion(quat, 'YXZ')
    b2DemoCar.speedLimitKmh = 22.5
    b2DemoPhys.update(1 / 60, b2DemoCar, dt => b2DemoDriver.step(dt, pos, euler.y, b2DemoCar, 'G'))
    b2DemoScorer.update(1 / 60, pos, euler.y, b2DemoCar, 'G')
    if (b2DemoScorer.completed.has('hill-start')) break
  }
  b2DemoPhys.dispose()
  assert.equal(b2DemoCar.stallCount, 0, `B2 Auto-Demo on 12% hill must use 50% half-clutch with ZERO stalls, got ${b2DemoCar.stallCount}`)
  assert.equal(b2DemoScorer.completed.has('hill-start'), true, 'B2 Auto-Demo must clear Bài 3 12% Hill cleanly')
  assert.equal(b2DemoScorer.score, 100, `B2 Auto-Demo on Bài 3 Hill must score 100/100, got ${b2DemoScorer.score} (${JSON.stringify(b2DemoScorer.deductions)})`)
}

console.log(`PASS B1/B2 physics, 11 stations (Image 1 & 2), 100-pt ExamScoring + QCVN time limits, intersection right-of-way, graphics auto-detect, full 11/11 Auto-Demo (${Math.round(demoSec)}s, 100/100) & human bay self-correction`)
