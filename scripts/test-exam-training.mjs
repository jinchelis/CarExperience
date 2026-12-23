import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { CarState } from '../src/car/CarState.ts'
import { viosSpec } from '../src/car/DrivingConfig.ts'
import { TrainingSteering, formatSteeringTurns } from '../src/car/TrainingSteering.ts'
import { VehiclePhysics } from '../src/car/VehiclePhysics.ts'
import { evaluateNearestBay, examParkingBays, examStations, smoothHillY } from '../src/world/ExamCourseData.ts'

// 1. Hold-Angle Precision Steering
const steer = new TrainingSteering()
for (let i = 0; i < 60; i++) steer.update(1 / 60, 1, 0, true) // 1s holding Left
assert.ok(steer.target > 0.95, `expected near full left lock, got ${steer.target}`)
const held = steer.target
// Releasing key while stopped or creeping (< 8 km/h = 2.22 m/s) MUST hold exact angle!
for (let i = 0; i < 120; i++) steer.update(1 / 60, 0, 1.2, true)
assert.equal(steer.target, held, 'steering angle must stay held while creeping')
// At road speed (> 8 km/h), gentle caster self-centers gradually
for (let i = 0; i < 120; i++) steer.update(1 / 60, 0, 6.0, true)
assert.ok(steer.target < held * 0.6, 'caster should gently center steering at road speed')
// 1-tap Straighten returns cleanly to 0
steer.fullLock('right')
for (let i = 0; i < 60; i++) steer.update(1 / 60, 0, 0, true)
assert.equal(steer.target, -1)
assert.equal(formatSteeringTurns(-1, 540, 'vi'), 'Phải 1.5 vòng')
steer.straighten()
for (let i = 0; i < 60; i++) steer.update(1 / 60, 0, 0, true)
assert.equal(steer.target, 0)
assert.equal(formatSteeringTurns(0, 540, 'vi'), 'Thẳng lái')

// 2. B1 Creep & B2 Half-Clutch + Handbrake Physics on Vios Spec
const physics = await VehiclePhysics.create(viosSpec)
const state = new CarState()
state.trainingMode = true
state.steeringHoldMode = true
state.transmission = 'B1'
state.toggleEngine()
for (let i = 0; i < 120; i++) state.update(1 / 60)
assert.equal(state.engineRunning, true)

// Reset engages handbrake -> car stays stationary
physics.reset(state)
assert.equal(state.handbrake, true)
for (let i = 0; i < 60; i++) physics.update(1 / 60, state)
assert.ok(Math.abs(state.speed) < 0.05, `handbrake should hold car still, got ${state.speed}`)

// Release handbrake in D (B1) -> smooth automatic creep around 3.5-5.5 km/h
state.handbrake = false
state.setGear('D')
for (let i = 0; i < 240; i++) physics.update(1 / 60, state)
const creepKmh = state.speed * 3.6
assert.ok(creepKmh > 3.0 && creepKmh < 6.0, `expected B1 creep ~4.5 km/h, got ${creepKmh.toFixed(2)} km/h`)

// Shift to R -> smooth reverse creep
physics.reset(state)
state.handbrake = false
state.setGear('R')
for (let i = 0; i < 240; i++) physics.update(1 / 60, state)
assert.ok(state.speed < -0.6 && state.speed > -1.5, `expected B1 reverse creep, got ${state.speed.toFixed(2)} m/s`)

// B2 Manual: clutch pressed (0.95) prevents creep; half-clutch (0.50) creeps smoothly
physics.reset(state)
state.transmission = 'B2'
state.handbrake = false
state.setGear('D')
state.clutch = 0.95
for (let i = 0; i < 120; i++) physics.update(1 / 60, state)
assert.ok(Math.abs(state.speed) < 0.08, `clutch down should disengage drive, got ${state.speed}`)
state.clutch = 0.45
for (let i = 0; i < 240; i++) physics.update(1 / 60, state)
assert.ok(state.speed > 0.5, `half-clutch should creep forward smoothly, got ${state.speed}`)
physics.dispose()

// 3. Exam Course Data & Bay Alignment Helper
assert.equal(examStations.length, 11)
assert.equal(examParkingBays.length, 4)
assert.equal(smoothHillY(-12), 0)
assert.equal(smoothHillY(8), 1.6)
assert.equal(smoothHillY(28), 0)

const vBay = examParkingBays[0]
const centered = evaluateNearestBay(new Vector3(vBay.cx, 0, vBay.cz), vBay.yaw)
assert.ok(centered && centered.fullyInside, `centered car should be inside vertical bay: ${JSON.stringify(centered)}`)
const overLine = evaluateNearestBay(new Vector3(vBay.cx, 0, vBay.cz + 1.0), vBay.yaw)
assert.ok(overLine && !overLine.fullyInside, `offset car should detect crossing line: ${JSON.stringify(overLine)}`)

console.log('PASS B1/B2 training physics, hold-angle steering, 11 exam stations and bay helper')
