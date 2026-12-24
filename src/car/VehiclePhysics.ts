import RAPIER from '@dimforge/rapier3d-compat'
import { Vector3, Quaternion, type Object3D } from 'three'
import { slsSpec, roadSteering, type VehiclePhysicsSpec } from './DrivingConfig.ts'
import type { CarState } from './CarState.ts'

let initialization: Promise<void> | undefined

export class VehiclePhysics {
  static async create(spec: VehiclePhysicsSpec = slsSpec) {
    await (initialization ??= RAPIER.init())
    return new VehiclePhysics(spec)
  }

  readonly spec: VehiclePhysicsSpec
  readonly world = new RAPIER.World({ x: 0, y: -9.81, z: 0 })
  readonly ground: RAPIER.Collider
  private spawnPose = { position: new Vector3(0, .04, 0), rotation: new Quaternion() }
  readonly body: RAPIER.RigidBody
  controller: RAPIER.DynamicRayCastVehicleController
  private accumulator = 0
  private previousPosition = new Vector3()
  private previousRotation = new Quaternion()
  private readonly tmpForward = new Vector3()
  private readonly tmpQuat = new Quaternion()
  private readonly tmpLinvel = new Vector3()
  readonly wheelState: { length: number; steer: number; rotation: number; contact: boolean }[]
  private previousWheels: { length: number; steer: number; rotation: number; contact: boolean }[]
  private driveWasActive = false
  private stallHold = 0
  private prevClutch = 0
  poseRevision = 0
  steering = 0

  constructor(spec: VehiclePhysicsSpec = slsSpec) {
    this.spec = spec
    const c = spec
    this.wheelState = c.wheels.map(() => ({ length: c.rest, steer: 0, rotation: 0, contact: false }))
    this.previousWheels = this.wheelState.map(w => ({ ...w }))
    this.world.timestep = 1 / 60
    this.ground = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(1000, .1, 1000).setTranslation(0, c.groundY - .1, 0).setFriction(.8),
    )
    const inertia = c.id === 'vios-trainer' ? { x: 520, y: 1750, z: 1600 } : { x: 750, y: 2600, z: 2400 }
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, .04, 0)
        .setLinearDamping(.12)
        .setAngularDamping(.8)
        .setCcdEnabled(true)
        .setAdditionalMassProperties(c.mass, c.com, inertia, { x: 0, y: 0, z: 0, w: 1 }),
    )
    for (const b of c.chassisBoxes) {
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(...b.half).setTranslation(...b.center).setDensity(0).setFriction(.4),
        this.body,
      )
    }
    this.controller = this.makeController()
    this.capture()
  }

  private makeController() {
    const c = this.spec
    const v = this.world.createVehicleController(this.body)
    v.indexUpAxis = 1
    v.setIndexForwardAxis = 2
    c.wheels.forEach((w, i) => {
      v.addWheel({ x: w.x, y: w.y + c.rest, z: w.z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, c.rest, w.radius)
      v.setWheelSuspensionStiffness(i, c.stiffness)
      v.setWheelSuspensionCompression(i, c.compression)
      v.setWheelSuspensionRelaxation(i, c.relaxation)
      v.setWheelMaxSuspensionTravel(i, c.travel)
      v.setWheelMaxSuspensionForce(i, 18000)
      v.setWheelFrictionSlip(i, c.friction)
      v.setWheelSideFrictionStiffness(i, 1)
    })
    return v
  }

  private capture() {
    this.previousPosition.copy(this.body.translation())
    this.previousRotation.copy(this.body.rotation())
    this.previousWheels = this.wheelState.map(w => ({ ...w }))
  }

  update(delta: number, state: CarState, beforeStep?: (dt: number) => void) {
    this.accumulator += Math.min(Math.max(delta, 0), .1)
    let steps = 0
    while (this.accumulator >= 1 / 60 && steps++ < 6) {
      beforeStep?.(1 / 60)
      this.capture()
      this.step(state)
      this.accumulator = Math.max(0, this.accumulator - 1 / 60)
    }
  }

  private step(s: CarState) {
    const dt = 1 / 60
    const c = this.spec
    s.driving = true
    const steerRate = s.trainingMode ? 13 : 5
    this.steering += (s.steeringInput - this.steering) * (1 - Math.exp(-steerRate * dt))
    s.steering = this.steering

    const angles = roadSteering(this.steering, s.speed, c)

    if (s.trainingMode) {
      this.stepTraining(s, dt, angles)
    } else {
      this.stepStandard(s, dt, angles)
    }

    // Query road (1), paving (4), terrain (8), excluding architecture/barriers (2).
    this.controller.updateVehicle(dt, undefined, 0xffff000d, collider => collider.parent()?.handle !== this.body.handle)
    this.world.step()
    if (this.body.translation().y < -8) {
      this.reset(s)
      return
    }
    const r = this.body.rotation()
    const v = this.body.linvel()
    this.tmpQuat.set(r.x, r.y, r.z, r.w)
    this.tmpForward.set(0, 0, 1).applyQuaternion(this.tmpQuat)
    s.speed = this.tmpLinvel.set(v.x, v.y, v.z).dot(this.tmpForward)
    c.wheels.forEach((_, i) => {
      const a = this.wheelState[i]!
      a.length = this.controller.wheelSuspensionLength(i) ?? c.rest
      a.steer = i < 2 ? angles[i]! : 0
      a.contact = this.controller.wheelIsInContact(i)
      a.rotation = this.controller.wheelRotation(i) ?? a.rotation
    })
    const driveL = c.driveAxle === 'front' ? 0 : 2
    const driveR = c.driveAxle === 'front' ? 1 : 3
    const wheelRpm = Math.abs(
      ((this.wheelState[driveL]!.rotation - this.previousWheels[driveL]!.rotation) +
        (this.wheelState[driveR]!.rotation - this.previousWheels[driveR]!.rotation)) / (2 * dt),
    ) * 60 / (2 * Math.PI) * 6.5
    s.drivingRpm = Math.min(s.options.maxRpm, Math.max(s.options.idleRpm, wheelRpm + s.throttle * 1100))
    s.update(dt)
  }

  private stepStandard(s: CarState, _dt: number, angles: [number, number]) {
    const c = this.spec
    s.throttle = s.engineRunning ? s.driveDemand : 0
    s.engineLoad = s.throttle
    s.brakeLights = s.brake > 0
    s.reverseLights = s.direction === 'REVERSE'
    if (s.throttle > .05 && !this.driveWasActive) {
      for (const panel of [s.leftDoor, s.rightDoor, s.hood, s.trunk]) panel.targetOpen = false
    }
    if (s.throttle > 0 || s.brake > 0 || Math.abs(s.steeringInput) > 0) this.body.wakeUp()
    this.driveWasActive = s.throttle > .05

    for (let i = 0; i < 4; i++) {
      this.controller.setWheelSteering(i, i < 2 ? angles[i]! : 0)
      const limit = s.direction === 'FORWARD' ? 35 : 8
      const force = s.throttle * c.engineForce * Math.max(0, 1 - Math.abs(s.speed) / limit) * (s.direction === 'FORWARD' ? 1 : -1)
      const isDriven = c.driveAxle === 'front' ? i < 2 : i >= 2
      this.controller.setWheelEngineForce(i, isDriven ? force : 0)
      this.controller.setWheelBrake(i, s.brake * c.brake + (s.driveDemand === 0 && Math.abs(s.speed) < .3 ? 8 : 0))
    }
  }

  /**
   * Authentic Vietnamese B1 (Automatic Creep) & B2 (Manual Half-Clutch / Đỡ côn + Gears 1/2 + Hill Handbrake) physics.
   */
  private stepTraining(s: CarState, dt: number, angles: [number, number]) {
    const c = this.spec
    const isForwardGear = s.gear === 'D' || s.gear === '1' || s.gear === '2'
    const inDrive = isForwardGear || s.gear === 'R'
    const dirSign = s.gear === 'R' ? -1 : 1
    s.direction = s.gear === 'R' ? 'REVERSE' : 'FORWARD'
    s.reverseLights = s.gear === 'R'
    s.brakeLights = s.brake > 0.02

    // Track whether the vehicle has actually rolled since start/reset (so spawning with handbrake ON never false-stalls)
    if (Math.abs(s.speed) > 0.35) this.driveWasActive = true
    if (!s.engineRunning) {
      this.driveWasActive = false
      this.stallHold = 0
    }

    // Authentic Manual (Hạng B) Engine Stall ("Chết máy -5đ") with human-friendly grace delay:
    // - Braking/stopping without clutch: 1.35s grace window (pauses automatically while Ctrl/Shift is ramping clutch up!)
    // - Dumping clutch straight to 0% on the 12% hill without gas: 0.95s grace window so you can still catch it with Ctrl!
    let boggingOnHill = false
    const clutchRising = s.clutch > this.prevClutch + 0.0005
    this.prevClutch = s.clutch
    if (s.transmission === 'B2' && s.engineRunning && inDrive) {
      const pos = this.body.translation()
      const onHillClimb = pos.x > 53.5 && pos.x < 62.5 && pos.z >= -6.0 && pos.z <= 10.5
      const brakedWithoutClutch = s.brake > 0.25 && Math.abs(s.speed) < 0.18 && s.clutch < 0.30
      const handbrakeStopNoClutch = this.driveWasActive && s.handbrake && Math.abs(s.speed) < 0.15 && s.clutch < 0.30
      const dumpedClutchOnHill = onHillClimb && !s.handbrake && s.brake < 0.10 && (s.speed * dirSign) < 0.35 && s.clutch < 0.22 && s.driveDemand < 0.18
      boggingOnHill = dumpedClutchOnHill
      if ((brakedWithoutClutch || handbrakeStopNoClutch || dumpedClutchOnHill) && !clutchRising) {
        this.stallHold += dt
        if (this.stallHold >= (dumpedClutchOnHill ? 1.25 : 1.75)) {
          this.stallHold = 0
          s.stallEngine()
        }
      } else {
        this.stallHold = Math.max(0, this.stallHold - dt * 1.5)
      }
    } else {
      this.stallHold = 0
    }

    // Authentic manual (Hạng B) clutch pedal bite curve:
    // - Depressed >= 78% (e.g. 80-100%): 100% DISENGAGED (0 propulsion — zero creep on flat, authentic rollback on hill!)
    // - Bite zone (25%..78%): around "Nửa côn" (42%-54%), first-gear bite torque smoothly holds & climbs the 12% Đề-pa hill
    //   the moment handbrake/foot brake is released (no gas needed!), while creeping calmly ~2.0–2.4 km/h on flat!
    // - Released <= 25%: 100% engaged.
    const clutchLinear = s.transmission === 'B1'
      ? 1
      : Math.max(0, Math.min(1, (0.78 - s.clutch) / 0.53))
    const clutchTorque = s.transmission === 'B1' ? 1 : Math.sqrt(clutchLinear)
    const clutchEngage = s.transmission === 'B1' ? 1 : clutchLinear

    const canPropel = s.engineRunning && inDrive && !s.handbrake && !boggingOnHill && clutchEngage > 0.005
    const rawThrottle = s.engineRunning ? s.driveDemand : 0
    s.throttle = rawThrottle
    s.engineLoad = Math.max(rawThrottle, canPropel ? 0.12 * clutchEngage : 0)

    // Smooth forward/reverse speed limits:
    // - B2 Gear 1 caps at ~19.5 km/h so candidates shift Gear 1 -> Gear 2 in Bài 9 to exceed 20 km/h (up to 32 km/h)!
    const baseMaxForward = s.speedLimitKmh > 0 ? s.speedLimitKmh / 3.6 : 28
    const maxForward = s.gear === '1' ? Math.min(baseMaxForward, 19.5 / 3.6) : baseMaxForward
    const maxReverse = 3.2 // ~11.5 km/h brisk reverse when feathering gas (calm 3.2 km/h idle creep)
    const speedLimit = s.gear === 'R' ? maxReverse : maxForward
    const signedSpeed = s.speed * dirSign

    // Compute propulsion force: Creep + Progressive Throttle (0%=3.85 km/h, 25-30%=12-15 km/h, 70-75%=22-23.6 km/h, 100%=29 km/h!)
    let engineForce = 0
    if (canPropel) {
      // Target creep speed: B1/B2 Gear 1 creeps calmly at ~3.85 km/h straight; B2 Gear 2 creeps at ~5.3 km/h.
      // In B2, depressing clutch smoothly scales creep speed down to 0 at >= 78% clutch!
      const steerDamp = 1 - 0.14 * Math.min(1, Math.abs(this.steering))
      const baseCreepSpeed = s.gear === 'R' ? 0.88 : (s.gear === '2' ? 1.48 : 1.07) * steerDamp
      const targetCreep = baseCreepSpeed * clutchLinear
      const brakeAtten = Math.max(0, 1 - s.brake * 1.6)

      if (rawThrottle > 0.02) {
        // Natural progressive throttle-to-speed map:
        // - Middle pedal hold (25-30%): 12-15 km/h steady cruising
        // - Speed-change press (70-75%): 22-23.6 km/h (clears >20 km/h easily in D or B2 Gear 2!)
        // - Full floor (100%): ~29 km/h (exceeds 24 km/h limit if held >3s outside Bài 9!)
        const throttleTargetKmh = s.gear === 'R'
          ? 3.2 + rawThrottle * 7.5
          : (rawThrottle <= 0.30
            ? 3.85 + (rawThrottle / 0.30) * 10.15
            : 14.0 + ((rawThrottle - 0.30) / 0.70) * 15.0)
        const desiredSpeed = Math.min(speedLimit, (throttleTargetKmh / 3.6) * clutchLinear)
        const speedErr = desiredSpeed - signedSpeed
        if (speedErr > 0) {
          // Strong low-end torque climbs 12% Đề-pa hill cleanly from dead stop while settling accurately at desiredSpeed on flat!
          const maxTorque = c.engineForce * (rawThrottle > 0.55 ? 0.96 : 0.85)
          engineForce = Math.min(maxTorque, speedErr * c.engineForce * 1.65) * brakeAtten * clutchTorque * dirSign
        } else if (speedErr < -0.18) {
          // Gentle natural engine braking when easing off throttle from high speed to cruise
          engineForce = -Math.min(360, (-speedErr) * 420) * dirSign
        }
      } else {
        // Smooth proportional controller for B1 (auto) / B (manual half-clutch) off-throttle creep & 12% hill start!
        const creepError = Math.max(0, targetCreep - signedSpeed)
        const creepForce = Math.min(c.engineForce * 0.96, creepError * c.engineForce * 2.15) * brakeAtten * clutchTorque
        engineForce = creepForce * dirSign
        if (signedSpeed > targetCreep + 0.06 && (Math.abs(this.steering) > 0.15 || s.transmission === 'B2')) {
          engineForce = -Math.min(320, (signedSpeed - targetCreep) * 520) * dirSign
        }
      }
      // Gentle engine braking if exceeding hard speed limit
      if (signedSpeed > speedLimit + 0.12) engineForce = -480 * dirSign
    }

    // Wake body whenever controls or creep are active
    if (canPropel || rawThrottle > 0 || s.brake > 0 || Math.abs(s.steeringInput) > 0) this.body.wakeUp()

    // Compute braking: foot brake + handbrake + P gear lock
    const parkLock = s.gear === 'P' ? 160 : 0
    const footBrake = s.brake * c.brake
    const handbrakeRear = s.handbrake ? 150 : 0
    // Tiny rolling hold when stopped in P/N with handbrake or foot brake; in B2 N/clutch-down on a slope, car CAN roll back authentically!
    const idleHold = (s.gear === 'P' || (s.transmission === 'B1' && inDrive && s.brake > 0 && Math.abs(s.speed) < 0.25)) ? 18 : 0

    for (let i = 0; i < 4; i++) {
      this.controller.setWheelSteering(i, i < 2 ? angles[i]! : 0)
      const isDriven = c.driveAxle === 'front' ? i < 2 : i >= 2
      this.controller.setWheelEngineForce(i, isDriven ? engineForce : 0)
      const isRear = i >= 2
      const brakeTotal = footBrake + parkLock + idleHold + (isRear ? handbrakeRear : 0)
      this.controller.setWheelBrake(i, brakeTotal)
    }
  }

  render(root: Object3D) {
    const t = this.accumulator / (1 / 60)
    root.position.copy(this.previousPosition).lerp(this.body.translation(), t)
    root.quaternion.copy(this.previousRotation).slerp(new Quaternion().copy(this.body.rotation()), t)
    return this.wheelState.map((w, i) => {
      const p = this.previousWheels[i]!
      return {
        ...w,
        length: p.length + (w.length - p.length) * t,
        steer: p.steer + (w.steer - p.steer) * t,
        rotation: p.rotation + (w.rotation - p.rotation) * t,
      }
    })
  }

  setSpawn(pose: { position: Vector3; rotation: Quaternion }) {
    this.spawnPose = { position: pose.position.clone(), rotation: pose.rotation.clone() }
  }

  reset(state: CarState, pose = this.spawnPose) {
    this.world.removeVehicleController(this.controller)
    this.body.setTranslation(pose.position, true)
    this.body.setRotation(pose.rotation, true)
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true)
    this.body.resetForces(true)
    this.body.resetTorques(true)
    this.world.propagateModifiedBodyPositionsToColliders()
    this.controller = this.makeController()
    this.accumulator = 0
    this.driveWasActive = false
    this.stallHold = 0
    this.steering = 0
    state.speed = state.driveDemand = state.brake = state.steeringInput = state.steering = 0
    state.throttle = state.engineLoad = 0
    state.drivingRpm = state.options.idleRpm
    state.brakeLights = state.reverseLights = false
    state.direction = 'FORWARD'
    if (state.trainingMode) {
      state.setGear(state.transmission === 'B2' ? '1' : 'D')
      state.handbrake = true
      state.clutch = 0
    }
    for (const w of this.wheelState) Object.assign(w, { length: this.spec.rest, steer: 0, rotation: 0, contact: false })
    this.capture()
    this.poseRevision++
  }

  dispose() {
    this.world.removeVehicleController(this.controller)
    this.world.free()
  }
}
