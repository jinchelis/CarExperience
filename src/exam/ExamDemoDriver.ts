import type { Vector3 } from 'three'
import type { CarState, IndicatorSide } from '../car/CarState.ts'
import { sCurveControlPoints, type BayHelperReading } from '../world/ExamCourseData.ts'
import type { TrafficSignalPhase } from '../world/ExamGrounds.ts'

interface DemoWaypoint {
  x: number
  z: number
  speedKmh: number
  gear?: 'D' | 'R'
  signal?: IndicatorSide | 'none'
  holdSec?: number
  handbrakeHold?: boolean
  waitRedLight?: boolean
  mirrorDip?: boolean
  radius?: number
  parkBay?: 'vertical' | 'parallel'
  parallelManeuver?: boolean
  alignYaw?: number
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

/**
 * Full 11-station route matching Image 1 & Image 2:
 * 1 (East S->N) -> 2 (Pedestrian) -> 3 (Gentle Hill) -> 4B (Wide 5.2m Đôi đũa & Z) -> 5 (Crossroads)
 * -> 6B (180° Right-loop S-curve -> Right exit straight through Crossroads 5) -> 7B (Image 2 T-shaped bay)
 * -> 5 (Northbound) -> 8 (North straight Railway) -> 9 (West straight Speed Change)
 * -> 10B (South-Center Parallel bay + exit signal) -> 11 (Finish straight) -> Nhà Điều Hành -> 1!
 */
function buildExamDemoRoute(): DemoWaypoint[] {
  const sCurvePoints: DemoWaypoint[] = sCurveControlPoints.map(([x, z]) => ({
    x,
    z,
    speedKmh: 8.0,
    radius: 1.5,
  }))

  return [
    // 1. Bài 1 — Xuất phát (East straight x = 59.8 heading -Z, left signal ON across z = 36!)
    { x: 59.8, z: 32.5, speedKmh: 10.0, signal: 'left', radius: 1.6 },

    // 2. Bài 2 — Nhường người đi bộ (align Cột B over YELLOW line z = +22.0 -> bumper ~23cm before WHITE line +19.55!)
    { x: 59.8, z: 21.95, speedKmh: 7.5, signal: 'none', holdSec: 0.65, radius: 0.35 },

    // 3. Bài 3 — Dốc Đề-pa (align Cột B over YELLOW line z = +1.0 -> handbrake 0.9s -> climb smooth crest!)
    { x: 59.8, z: 10.5, speedKmh: 16.0, radius: 1.8 },
    { x: 59.8, z: 0.95, speedKmh: 7.5, holdSec: 0.9, handbrakeHold: true, radius: 0.38 },
    { x: 59.8, z: -12.0, speedKmh: 16.0, radius: 2.0 },
    { x: 59.8, z: -38.5, speedKmh: 22.0, radius: 2.2 },

    // North-East corner -> Bài 4B (Wide 5.2m Đôi đũa & Z-turn!)
    { x: 56.5, z: -43.5, speedKmh: 10.0, radius: 1.8 },
    { x: 32.0, z: -44.2, speedKmh: 16.0, radius: 2.0 },
    { x: 26.0, z: -42.2, speedKmh: 8.5, radius: 1.5 },
    // Southbound along x = 24.79 -> right tire rides dead-center at x = 24.05 inside đôi đũa (23.82..24.28)!
    { x: 24.79, z: -35.5, speedKmh: 7.5, radius: 0.9 },
    { x: 24.79, z: -22.0, speedKmh: 7.5, radius: 0.9 },
    // Wide 5.2m easy 90° Z-turns: East -> South -> West toward Crossroads 5
    { x: 26.8, z: -17.2, speedKmh: 7.0, radius: 1.4 },
    { x: 38.0, z: -17.0, speedKmh: 9.0, radius: 1.5 },
    { x: 41.0, z: -14.2, speedKmh: 7.0, radius: 1.4 },
    { x: 41.0, z: -7.5, speedKmh: 7.5, radius: 1.4 },
    { x: 38.2, z: -5.0, speedKmh: 7.5, radius: 1.4 },
    { x: 14.5, z: -5.0, speedKmh: 15.0, radius: 1.8 },

    // 5. Bài 5 — Ngã tư đèn tín hiệu (East -> West across Crossroads 5)
    { x: 10.6, z: 0.2, speedKmh: 9.5, waitRedLight: true, radius: 1.3 },
    { x: 0.0, z: 0.2, speedKmh: 14.0, radius: 2.0 },
    { x: -24.0, z: -2.0, speedKmh: 16.0, radius: 2.0 },

    // 6. Bài 6B — Open-asphalt approach over the GIANT "B" marker (-46.8, -16.2) -> turn RIGHT into S-curve mouth -> turn RIGHT straight into Crossroads 5!
    { x: -44.0, z: -3.2, speedKmh: 11.0, radius: 1.8 },
    { x: -48.2, z: -9.5, speedKmh: 8.5, radius: 1.6 },
    { x: -46.8, z: -16.2, speedKmh: 8.0, radius: 1.5 },
    ...sCurvePoints,
    // Turn RIGHT out of S-curve onto Southbound x = -2.2 straight through Crossroads 5 (obeying red light at z = -5.2!)
    { x: -4.5, z: -12.0, speedKmh: 8.5, radius: 1.5 },
    { x: -2.2, z: -8.2, speedKmh: 8.5, waitRedLight: true, radius: 1.3 },
    { x: -2.2, z: 10.5, speedKmh: 14.0, radius: 1.8 },

    // 7. Bài 7B — Ghép xe dọc kiểu Image 2 vào chuồng vertical-1 (-32.0, 37.6, yaw = PI)!
    // Generous 6.2m-radius loop through Image 2 courtyard arriving dead-straight North on x = -32.0 -> reverse into vertical-1!
    { x: -6.0, z: 14.8, speedKmh: 9.0, radius: 1.6 },
    { x: -18.5, z: 15.5, speedKmh: 12.0, radius: 1.8 },
    { x: -19.8, z: 27.2, speedKmh: 9.0, radius: 1.6 },
    { x: -25.8, z: 32.4, speedKmh: 8.0, mirrorDip: true, radius: 1.6 },
    { x: -32.0, z: 27.0, speedKmh: 6.5, mirrorDip: true, radius: 1.4 },
    { x: -32.0, z: 21.2, speedKmh: 5.5, mirrorDip: true, holdSec: 0.2, radius: 0.9 },
    { x: -32.0, z: 37.6, speedKmh: 4.5, gear: 'R', mirrorDip: true, parkBay: 'vertical', alignYaw: Math.PI, holdSec: 0.85, radius: 0.45 },

    // Exit vertical-1 -> drive East out of 7B courtyard -> Northbound through Crossroads 5 to Bài 8!
    { x: -32.0, z: 30.2, speedKmh: 7.5, gear: 'D', mirrorDip: false, radius: 1.4 },
    { x: -25.0, z: 30.0, speedKmh: 9.5, radius: 1.6 },
    { x: -4.0, z: 29.8, speedKmh: 15.0, radius: 1.8 },
    { x: 2.2, z: 27.5, speedKmh: 9.0, radius: 1.6 },
    { x: 2.2, z: 12.6, speedKmh: 12.0, waitRedLight: true, radius: 1.3 },
    { x: 2.2, z: -40.5, speedKmh: 22.0, radius: 2.2 },

    // 8. Bài 8 — Tạm dừng đường sắt (North straight heading -X: align Cột B over YELLOW line x = -16.0 -> >6m clear of rails!)
    { x: -3.0, z: -45.5, speedKmh: 10.0, radius: 1.6 },
    { x: -15.95, z: -45.5, speedKmh: 7.5, holdSec: 0.65, radius: 0.35 },
    { x: -53.5, z: -45.5, speedKmh: 22.0, radius: 2.2 },

    // 9. Bài 9 — Tăng tốc đường bằng (West straight heading +Z with 3 overhead gantries directly ahead!)
    { x: -59.5, z: -40.5, speedKmh: 10.5, radius: 1.8 },
    { x: -59.5, z: -22.0, speedKmh: 22.0, radius: 2.2 },
    { x: -59.5, z: 8.0, speedKmh: 28.0, radius: 2.5 },
    { x: -59.5, z: 22.0, speedKmh: 14.0, radius: 2.0 },
    { x: -59.5, z: 40.5, speedKmh: 18.0, radius: 2.0 },

    // South straight -> turn North into Bài 10B (Ghép xe ngang, x = +10.8, bays on right x = +14.6!)
    { x: -54.0, z: 45.5, speedKmh: 11.0, radius: 1.8 },
    { x: 6.5, z: 45.5, speedKmh: 23.0, radius: 2.2 },
    { x: 11.6, z: 42.0, speedKmh: 9.0, radius: 1.6 },

    // 10. Bài 10B — Ghép xe ngang vào chuồng parallel-1 (cx = 14.6, cz = 31.0, yaw = PI)
    // Pull closely alongside at (12.05, 25.0) facing North (yaw = PI) -> calibrated 3-step reverse S-maneuver + human bay self-correction!
    { x: 12.05, z: 34.0, speedKmh: 8.5, mirrorDip: true, radius: 1.3 },
    { x: 12.05, z: 25.0, speedKmh: 6.0, mirrorDip: true, holdSec: 0.25, radius: 0.6 },
    { x: 14.6, z: 31.0, speedKmh: 3.6, gear: 'R', mirrorDip: true, parkBay: 'parallel', parallelManeuver: true, alignYaw: Math.PI, holdSec: 0.85, radius: 0.4 },

    // Pull out North from parallel-1 -> Bài 10B Exit Traffic Light (z = 11.2) -> Right signal -> Finish straight (x = +26)!
    { x: 11.4, z: 24.5, speedKmh: 7.5, gear: 'D', mirrorDip: false, radius: 1.4 },
    { x: 11.0, z: 14.6, speedKmh: 11.0, signal: 'right', waitRedLight: true, radius: 1.3 },
    { x: 12.5, z: 7.5, speedKmh: 9.0, signal: 'right', radius: 1.6 },
    { x: 22.0, z: 7.5, speedKmh: 10.0, signal: 'right', radius: 1.6 },
    { x: 25.2, z: 11.5, speedKmh: 10.0, signal: 'right', radius: 1.6 },

    // 11. Bài 11 — Kết thúc (Right signal ON straight South across z = +26.0 -> 100/100 THI ĐẠT!)
    { x: 25.2, z: 39.5, speedKmh: 17.0, signal: 'right', radius: 1.8 },

    // Wide LEFT turn in front of NHÀ ĐIỀU HÀNH (PA speakers!) back to Start right curb (59.8, 41.0)!
    { x: 29.5, z: 45.2, speedKmh: 11.0, signal: 'left', radius: 1.8 },
    { x: 55.5, z: 45.2, speedKmh: 14.0, signal: 'left', radius: 1.8 },
    { x: 59.8, z: 41.2, speedKmh: 6.5, signal: 'none', holdSec: 0.5, handbrakeHold: true, radius: 0.9 },
  ]
}

/**
 * Human-like Adaptive Autonomous Exam Demo Driver ("Mô Phỏng"):
 * - Drives all 11 stations on Image 1 & Image 2 with real Rapier 3D physics.
 * - Includes CLOSED-LOOP HUMAN BAY SELF-CORRECTION ("sửa hẹp chuồng / lệch góc"):
 *   if a bay side clearance gets tight (< 8cm) or crooked (> 11°), shifts D -> pulls forward
 *   steering toward the tight side to open space & square up -> shifts R and backs cleanly in!
 * - Includes LIVE STALL / CURB UNSTICK RECOVERY ("tiến/lùi sửa lái khi bị kẹt"):
 *   detects low movement against a curb/tight turn and performs a realistic opposite-gear counter-steer!
 */
export class ExamDemoDriver {
  active = false
  mirrorDipRequested = false
  /** Live human-readable status when self-correcting (shown on HUD!). */
  overrideStatusVi = ''
  overrideStatusEn = ''

  private readonly route = buildExamDemoRoute()
  private index = 0
  private holdElapsed = 0
  private bayInsideHold = 0
  private parallelStage: 0 | 1 | 2 | 3 = 0

  // Human self-correction state machines
  private adjustTimer = 0
  private adjustSteer = 0
  private adjustGear: 'D' | 'R' = 'D'
  private adjustCountForWp = 0
  private stallTimer = 0
  private lastSteerCmd = 0
  private lastProgressX = Number.NaN
  private lastProgressZ = Number.NaN

  get progressText(): string {
    return `${Math.min(this.index + 1, this.route.length)}/${this.route.length}`
  }

  get isSelfCorrecting(): boolean {
    return this.adjustTimer > 0
  }

  start(state: CarState) {
    this.active = true
    this.index = 0
    this.holdElapsed = 0
    this.bayInsideHold = 0
    this.parallelStage = 0
    this.adjustTimer = 0
    this.adjustCountForWp = 0
    this.stallTimer = 0
    this.lastSteerCmd = 0
    this.lastProgressX = Number.NaN
    this.lastProgressZ = Number.NaN
    this.mirrorDipRequested = false
    this.overrideStatusVi = ''
    this.overrideStatusEn = ''
    state.transmission = 'B1'
    state.clutch = 0
    state.steeringHoldMode = true
    state.handbrake = false
    state.setGear('D')
    state.setCruiseIndicator('left')
  }

  /** Jump the demo directly to a specific bay parking maneuver (useful for testing human self-correction!). */
  startAtBay(kind: 'vertical' | 'parallel', state: CarState) {
    this.start(state)
    const idx = this.route.findIndex(w => w.parkBay === kind)
    if (idx >= 0) this.index = idx
    state.setCruiseIndicator(undefined)
  }

  stop(state: CarState) {
    if (!this.active) return
    this.active = false
    this.mirrorDipRequested = false
    this.overrideStatusVi = ''
    this.overrideStatusEn = ''
    this.adjustTimer = 0
    state.driveDemand = 0
    state.brake = 0
    state.steeringInput = 0
    state.setCruiseIndicator(undefined)
  }

  step(
    dt: number,
    pos: Vector3,
    yaw: number,
    state: CarState,
    signalPhase: TrafficSignalPhase,
    bayReading?: BayHelperReading,
  ) {
    if (!this.active) return

    const wp = this.route[this.index]
    if (!wp) {
      state.driveDemand = 0
      state.brake = 0.8
      state.steeringInput = 0
      state.setGear('P')
      state.handbrake = true
      state.setCruiseIndicator(undefined)
      this.overrideStatusVi = ''
      this.overrideStatusEn = ''
      this.active = false
      return
    }

    if (wp.signal === 'none') state.setCruiseIndicator(undefined)
    else if (wp.signal) state.setCruiseIndicator(wp.signal)
    if (wp.mirrorDip !== undefined) this.mirrorDipRequested = wp.mirrorDip

    // 1. ACTIVE HUMAN SELF-CORRECTION MANEUVER (2-beat pull-forward away from tight side then straighten!)
    if (this.adjustTimer > 0) {
      this.adjustTimer -= dt
      state.handbrake = false
      if (state.gear !== this.adjustGear) {
        if (Math.abs(state.speed) > 0.22) {
          state.driveDemand = 0
          state.brake = 0.9
          state.steeringInput = 0
          return
        }
        state.setGear(this.adjustGear)
      }
      // First half steers away from the tight wall to open lateral gap; second half counter-steers to square up!
      state.steeringInput = this.adjustTimer > 0.9 ? this.adjustSteer : -this.adjustSteer * 0.75
      const dirSign = this.adjustGear === 'R' ? -1 : 1
      const spdKmh = state.speed * dirSign * 3.6
      state.brake = spdKmh > 6.5 ? 0.5 : 0
      state.driveDemand = spdKmh < 5.5 ? 0.45 : 0
      if (this.adjustTimer <= 0) {
        this.overrideStatusVi = ''
        this.overrideStatusEn = ''
        this.stallTimer = 0
        this.lastProgressX = pos.x
        this.lastProgressZ = pos.z
      }
      return
    }

    const desiredGear = wp.gear ?? 'D'
    const dx = wp.x - pos.x
    const dz = wp.z - pos.z
    const dist = Math.hypot(dx, dz)
    const radius = wp.radius ?? 1.35

    // 2. EARLY BAY RECOGNITION ("Bính boong!" hold when cleanly inside bay!)
    if (wp.parkBay && bayReading?.kind === wp.parkBay && bayReading.fullyInside) {
      this.stallTimer = 0
      state.driveDemand = 0
      state.brake = 0.9
      state.steeringInput = 0
      if (Math.abs(state.speed) < 0.20) {
        this.bayInsideHold += dt
        if (this.bayInsideHold >= (wp.holdSec ?? 0.8)) {
          this.advance()
        }
      }
      return
    } else {
      this.bayInsideHold = 0
    }

    // 3. HUMAN CLOSED-LOOP BAY SELF-CORRECTION ("Sửa hẹp trái / hẹp phải / lệch góc chuồng!")
    if (wp.parkBay && bayReading?.kind === wp.parkBay && this.adjustCountForWp < 4) {
      const finishedParallelArc = !wp.parallelManeuver || this.parallelStage >= 3
      const tightSide = (bayReading.leftCm < 6 || bayReading.rightCm < 6) && bayReading.distanceM < 2.6 && finishedParallelArc
      const crookedDeep = bayReading.angleErrorDeg > 10 && bayReading.distanceM < 2.0 && finishedParallelArc
      const backedTooFar = bayReading.backCm < 10 && !bayReading.fullyInside && finishedParallelArc

      if (tightSide || crookedDeep || backedTooFar) {
        this.adjustCountForWp++
        this.adjustGear = 'D'
        this.adjustTimer = 2.1
        // Pulling forward in D: if tight LEFT (leftCm < rightCm), steer RIGHT (-0.85) first to move away from the left line, then counter-steer left to square up!
        if (bayReading.leftCm < bayReading.rightCm) {
          this.adjustSteer = -0.85
          this.overrideStatusVi = 'Mô Phỏng · Hẹp trái chuồng — đang tiến sửa lái'
          this.overrideStatusEn = 'Auto Demo · Tight left — pulling forward to realign'
        } else {
          this.adjustSteer = 0.85
          this.overrideStatusVi = 'Mô Phỏng · Hẹp phải chuồng — đang tiến sửa lái'
          this.overrideStatusEn = 'Auto Demo · Tight right — pulling forward to realign'
        }
        return
      }
    }

    // 4. CHECK ARRIVAL / HOLD CONDITION
    const canArrive = !wp.parallelManeuver || this.parallelStage >= 3
    if (canArrive && dist <= radius) {
      this.stallTimer = 0
      if (wp.holdSec && wp.holdSec > 0) {
        state.driveDemand = 0
        state.brake = 0.9
        state.steeringInput = 0
        if (wp.handbrakeHold && Math.abs(state.speed) < 0.25) state.handbrake = true
        if (Math.abs(state.speed) < 0.22) {
          this.holdElapsed += dt
          if (this.holdElapsed >= wp.holdSec) {
            state.handbrake = false
            this.advance()
          }
        }
        return
      }
      this.advance()
      return
    }

    // 5. OBEY RED TRAFFIC LIGHT
    if (wp.waitRedLight && signalPhase === 'R' && dist < 5.5) {
      this.stallTimer = 0
      state.driveDemand = 0
      state.brake = 0.85
      state.steeringInput = 0
      return
    }

    // 6. GEAR SHIFTING SAFETY (come to brief stop before switching D <-> R)
    state.handbrake = false
    if (state.gear !== desiredGear) {
      if (Math.abs(state.speed) > 0.25) {
        state.driveDemand = 0
        state.brake = 0.9
        state.steeringInput = 0
        return
      }
      state.setGear(desiredGear)
    }

    // 7. HUMAN STALL / CURB-CONTACT UNSTICK DETECTION ("Bị kẹt vỉa — tự lùi/tiến sửa lái!")
    if (!Number.isFinite(this.lastProgressX)) {
      this.lastProgressX = pos.x
      this.lastProgressZ = pos.z
    }
    const movedSinceCheck = Math.hypot(pos.x - this.lastProgressX, pos.z - this.lastProgressZ)
    if (movedSinceCheck > 0.30) {
      this.lastProgressX = pos.x
      this.lastProgressZ = pos.z
      this.stallTimer = 0
    } else if (Math.abs(state.speed) < 0.20) {
      this.stallTimer += dt
      if (this.stallTimer > 1.45) {
        this.stallTimer = 0
        if (this.adjustCountForWp < 3) {
          this.adjustCountForWp++
          this.adjustGear = desiredGear === 'D' ? 'R' : 'D'
          this.adjustSteer = Math.abs(this.lastSteerCmd) > 0.2 ? -Math.sign(this.lastSteerCmd) * 0.85 : 0.7
          this.adjustTimer = 1.65
          this.overrideStatusVi = 'Mô Phỏng · Hẹp góc / chạm vỉa — đang sửa lái'
          this.overrideStatusEn = 'Auto Demo · Tight corner — backing out to adjust'
          return
        } else {
          this.advance()
          return
        }
      }
    }

    // 8. STEERING CONTROLLER (Forward Pure-Pursuit / Calibrated Parallel 3-Step / Reverse Stanley Centering)
    const sinY = Math.sin(yaw)
    const cosY = Math.cos(yaw)
    const localFwd = dx * sinY + dz * cosY
    const localLeft = dx * cosY - dz * sinY

    let steerCmd = 0
    if (desiredGear === 'D') {
      const lookahead = Math.max(2.2, Math.min(4.8, dist))
      const angle = Math.atan2(localLeft, Math.max(0.4, localFwd))
      steerCmd = Math.max(-1, Math.min(1, angle * 1.45 * (lookahead > 2.5 ? 1 : 1.15)))
      if (localFwd < 0) steerCmd = localLeft >= 0 ? 1 : -1
    } else if (wp.parallelManeuver) {
      // Calibrated 3-step Vietnam parallel parking into parallel-1 (cx = +14.6, cz = +31.0, yaw = PI, heading -Z North!)
      // Facing North (yaw = PI), bay is East (+X = driver's RIGHT).
      // Stage 0: Full RIGHT lock (steer = -1) in R -> rear swings East (+X), yaw increases from PI (+0.62 rad)!
      // Stage 1: Straight back (steer = 0) until pos.x >= 13.07
      // Stage 2: Full LEFT lock (steer = +1) in R -> squares up parallel right at x = 14.6, yaw = PI!
      const yawFromNorth = wrapAngle(yaw - Math.PI)
      if (this.parallelStage === 0) {
        steerCmd = -1
        if (yawFromNorth >= 0.62) this.parallelStage = 1
      } else if (this.parallelStage === 1) {
        steerCmd = 0
        if (pos.x >= 13.07) this.parallelStage = 2
      } else if (this.parallelStage === 2) {
        steerCmd = 1
        if (yawFromNorth <= 0.04) this.parallelStage = 3
      } else {
        // Fine-tune straight along x = 14.6, yaw = PI: if too far East (pos.x > wp.x), need rear West (driver's LEFT = +steer)
        const latErr = pos.x - wp.x
        steerCmd = Math.max(-1, Math.min(1, latErr * 0.5 + yawFromNorth * 1.6))
      }
    } else {
      // Reverse Stanley centerline tracking into vertical-1 (-32.0, 37.6, yaw = PI, reversing +Z South!)
      // Facing North (yaw = PI): driver's LEFT is West (-X). If pos.x > wp.x (too far East), need rear West (+steer)!
      const yawErr = wp.alignYaw !== undefined ? wrapAngle(wp.alignYaw - yaw) : 0
      const latErr = pos.x - wp.x
      steerCmd = Math.max(-1, Math.min(1, latErr * 0.7 - yawErr * 1.85))
    }
    state.steeringInput = steerCmd
    this.lastSteerCmd = steerCmd

    // 9. SPEED CONTROLLER (Brisk on long straights, smooth slowdown into stops & tight turns)
    let targetKmh = wp.speedKmh
    if (wp.holdSec && dist < 7.5) {
      targetKmh = Math.min(targetKmh, Math.max(3.2, dist * 1.9))
    }
    if (Math.abs(steerCmd) > 0.65 && desiredGear === 'D') {
      targetKmh = Math.min(targetKmh, 8.8)
    }

    const dirSign = desiredGear === 'R' ? -1 : 1
    const signedKmh = state.speed * dirSign * 3.6
    const errKmh = targetKmh - signedKmh

    if (errKmh > 0.4) {
      state.brake = 0
      state.driveDemand = Math.min(1, Math.max(0.12, errKmh / 10))
    } else if (errKmh < -1.2) {
      state.driveDemand = 0
      state.brake = Math.min(0.85, (-errKmh - 0.8) / 8)
    } else {
      state.driveDemand = 0
      state.brake = 0
    }
  }

  private advance() {
    this.index++
    this.holdElapsed = 0
    this.bayInsideHold = 0
    this.parallelStage = 0
    this.adjustTimer = 0
    this.adjustCountForWp = 0
    this.stallTimer = 0
    this.overrideStatusVi = ''
    this.overrideStatusEn = ''
  }
}
