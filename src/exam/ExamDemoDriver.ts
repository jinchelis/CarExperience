import type { Vector3 } from 'three'
import type { CarState, IndicatorSide } from '../car/CarState.ts'
import { sCurveControlPoints, type BayHelperReading } from '../world/ExamCourseData.ts'
import type { TrafficSignalPhase } from '../world/ExamGrounds.ts'

interface DemoWaypoint {
  x: number
  z: number
  /** Target speed in km/h while approaching this waypoint. */
  speedKmh: number
  /** Gear for this segment ('D' default or 'R' for bay parking). */
  gear?: 'D' | 'R'
  /** Optional turn indicator to display while approaching this point. */
  signal?: IndicatorSide | 'none'
  /** Stop cleanly at this point and hold before advancing. */
  holdSec?: number
  /** Pull handbrake during holdSec (used on Bài 3 10% Đề-pa hill!). */
  handbrakeHold?: boolean
  /** If true, wait cleanly before reaching this point whenever signalPhase === 'R'. */
  waitRedLight?: boolean
  /** Dip side mirrors while approaching (used in Bài 7 & Bài 10 parking). */
  mirrorDip?: boolean
  /** Completion radius in meters (default 1.35m; tighter for precision stops & bays). */
  radius?: number
  /** Optional target bay kind to finish early as soon as bayReading.fullyInside holds! */
  parkBay?: 'vertical' | 'parallel'
  /** Dedicated 3-step Vietnamese driving-school S-maneuver into parallel-1 (-42.0, 17.65). */
  parallelManeuver?: boolean
  /** Desired yaw for final parking alignment. */
  alignYaw?: number
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

function buildExamDemoRoute(): DemoWaypoint[] {
  const sCurvePoints: DemoWaypoint[] = sCurveControlPoints.map(([x, z]) => ({
    x,
    z,
    speedKmh: 7.5,
    radius: 1.5,
  }))

  return [
    // 1. Bài 1 — Xuất phát (left signal ON across x = -46.0!)
    { x: -42.5, z: 45.8, speedKmh: 9.5, signal: 'left', radius: 1.6 },

    // 2. Bài 2 — Nhường người đi bộ (align Cột B directly over YELLOW line x = -30.5 -> bumper ~23cm before WHITE line -28.05!)
    { x: -30.45, z: 45.8, speedKmh: 7.0, signal: 'none', holdSec: 0.65, radius: 0.35 },

    // 3. Bài 3 — Dốc Đề-pa 10% (align Cột B directly over YELLOW line x = 0.0 -> handbrake 0.9s -> climb crest!)
    { x: -12.0, z: 45.8, speedKmh: 19.0, radius: 1.8 },
    { x: 0.05, z: 45.8, speedKmh: 8.0, holdSec: 0.9, handbrakeHold: true, radius: 0.38 },
    { x: 12.0, z: 45.8, speedKmh: 16.0, radius: 2.0 },
    { x: 52.0, z: 45.8, speedKmh: 23.0, radius: 2.2 },

    // Corner SE -> Bài 4 (Đôi đũa & Chữ Z)
    { x: 57.6, z: 43.2, speedKmh: 10.0, radius: 1.8 },
    { x: 58.2, z: 32.0, speedKmh: 15.0, radius: 1.8 },
    { x: 56.5, z: 26.2, speedKmh: 8.5, radius: 1.6 },
    { x: 51.0, z: 24.19, speedKmh: 8.0, radius: 1.2 },
    // Straight along z = 24.19 -> right tire rides dead-center at z = 23.45 inside đôi đũa (23.22..23.68), driver eye aims straight at white curb target z = 24.535!
    { x: 43.0, z: 24.19, speedKmh: 7.5, radius: 0.9 },
    { x: 29.0, z: 24.19, speedKmh: 7.5, radius: 0.9 },
    // Two 90° Z-turns inside concrete alley
    { x: 21.8, z: 25.0, speedKmh: 6.5, radius: 1.1 },
    { x: 19.9, z: 27.6, speedKmh: 6.5, radius: 1.1 },
    { x: 19.9, z: 32.2, speedKmh: 6.5, radius: 1.1 },
    { x: 17.5, z: 34.0, speedKmh: 7.5, radius: 1.2 },
    { x: 2.5, z: 34.0, speedKmh: 14.0, radius: 1.6 },

    // 5. Bài 5 — Ngã tư đèn tín hiệu (South -> North on x = -4.0)
    { x: -2.8, z: 31.8, speedKmh: 9.0, radius: 1.6 },
    { x: -4.0, z: 22.0, speedKmh: 17.0, radius: 1.8 },
    { x: -4.0, z: 12.6, speedKmh: 10.0, waitRedLight: true, radius: 1.2 },
    { x: -4.0, z: 2.0, speedKmh: 16.0, radius: 2.0 },
    { x: -4.0, z: -19.5, speedKmh: 18.0, radius: 1.8 },

    // 6. Bài 6 — Đường vòng quanh co (Chữ S rộng)
    { x: -1.2, z: -23.6, speedKmh: 8.5, radius: 1.5 },
    ...sCurvePoints,

    // Approach Bài 7 — Ghép xe dọc (East -> West across crossroads, obeying red light at x = 1.2)
    { x: 32.0, z: 0.2, speedKmh: 16.0, radius: 1.8 },
    { x: 4.8, z: 0.2, speedKmh: 10.0, waitRedLight: true, radius: 1.2 },
    { x: -43.0, z: 0.2, speedKmh: 23.0, radius: 2.0 },
    { x: -47.2, z: -4.0, speedKmh: 9.0, radius: 1.6 },

    // 7. Bài 7 — Ghép xe dọc vào chuồng vertical-1 (-39.6, -14.0, yaw = -PI/2)
    // Smooth 5.5m-radius curve onto bay centerline z = -14.0 facing West (-X), straighten to -55.8, then reverse dead-center in!
    { x: -48.0, z: -9.8, speedKmh: 7.5, mirrorDip: true, radius: 1.4 },
    { x: -51.2, z: -13.6, speedKmh: 6.5, mirrorDip: true, radius: 1.2 },
    { x: -55.8, z: -14.0, speedKmh: 5.5, mirrorDip: true, holdSec: 0.25, radius: 0.8 },
    { x: -39.6, z: -14.0, speedKmh: 4.5, gear: 'R', mirrorDip: true, parkBay: 'vertical', alignYaw: -Math.PI / 2, holdSec: 0.85, radius: 0.45 },

    // Exit vertical-1 -> drive East across crossroads to East straight (obeying red light at x = -13.2)
    { x: -47.0, z: -14.0, speedKmh: 9.0, gear: 'D', mirrorDip: false, radius: 1.4 },
    { x: -49.5, z: -9.5, speedKmh: 9.5, radius: 1.6 },
    { x: -47.4, z: -1.0, speedKmh: 14.0, radius: 1.6 },
    { x: -43.5, z: 3.8, speedKmh: 11.0, radius: 1.6 },
    { x: -16.8, z: 3.8, speedKmh: 20.0, waitRedLight: true, radius: 1.2 },
    { x: 55.0, z: 3.8, speedKmh: 23.5, radius: 2.2 },

    // 8. Bài 8 — Tạm dừng đường sắt (align Cột B directly over YELLOW line z = -10.5 -> bumper ~23cm before WHITE line -12.95, >5m clear of rails!)
    { x: 59.8, z: -1.5, speedKmh: 10.5, radius: 1.6 },
    { x: 59.8, z: -10.55, speedKmh: 8.0, holdSec: 0.65, radius: 0.35 },
    { x: 59.8, z: -41.5, speedKmh: 23.0, radius: 2.0 },

    // 9. Bài 9 — Tăng tốc đường bằng (accelerate briskly past 20 km/h up to ~27 km/h, then brake < 20 km/h before x = -34!)
    { x: 55.2, z: -45.8, speedKmh: 11.0, radius: 1.8 },
    { x: 38.0, z: -45.8, speedKmh: 23.0, radius: 2.0 },
    { x: -6.0, z: -45.8, speedKmh: 28.0, radius: 2.5 },
    { x: -28.0, z: -45.8, speedKmh: 14.0, radius: 2.0 },
    { x: -55.0, z: -45.8, speedKmh: 22.0, radius: 2.0 },

    // West straight down to Bài 10 (Ghép ngang)
    { x: -59.8, z: -41.0, speedKmh: 11.5, radius: 1.8 },
    { x: -59.8, z: 9.5, speedKmh: 23.5, radius: 2.2 },
    { x: -55.5, z: 14.6, speedKmh: 10.0, radius: 1.6 },

    // 10. Bài 10 — Ghép xe ngang vào chuồng parallel-1 (-42.0, 17.65, yaw = +PI/2)
    // Pull straight alongside at (-36.0, 15.1) facing East -> calibrated 3-step reverse S-maneuver into bay center!
    { x: -46.0, z: 15.1, speedKmh: 10.0, mirrorDip: true, radius: 1.4 },
    { x: -36.0, z: 15.1, speedKmh: 6.0, mirrorDip: true, holdSec: 0.25, radius: 0.6 },
    { x: -42.0, z: 17.65, speedKmh: 3.6, gear: 'R', mirrorDip: true, parkBay: 'parallel', parallelManeuver: true, alignYaw: Math.PI / 2, holdSec: 0.85, radius: 0.4 },

    // Pull out East from parallel-1 -> Bài 10 Exit Traffic Light (-14.2, 14.0) -> Right signal -> Finish straight!
    { x: -35.6, z: 14.2, speedKmh: 7.5, gear: 'D', mirrorDip: false, radius: 1.4 },
    { x: -17.6, z: 14.0, speedKmh: 14.0, signal: 'right', waitRedLight: true, radius: 1.2 },
    { x: -9.5, z: 14.8, speedKmh: 10.0, signal: 'right', radius: 1.6 },
    { x: -7.8, z: 21.5, speedKmh: 10.0, signal: 'right', radius: 1.6 },
    { x: -13.5, z: 24.4, speedKmh: 12.0, signal: 'right', radius: 1.6 },

    // 11. Bài 11 — Kết thúc (Right signal ON across x = -45.5 -> 100/100 THI ĐẠT!)
    { x: -48.0, z: 24.4, speedKmh: 17.0, signal: 'right', radius: 1.8 },

    // Wide LEFT turnaround behind KẾT THÚC -> stage neatly at right curb in front of School Building with PA speakers!
    { x: -58.5, z: 26.8, speedKmh: 11.0, signal: 'left', radius: 2.0 },
    { x: -60.2, z: 38.0, speedKmh: 12.0, signal: 'left', radius: 2.0 },
    { x: -57.2, z: 45.8, speedKmh: 9.5, signal: 'none', radius: 1.8 },
    { x: -50.8, z: 45.8, speedKmh: 6.5, signal: 'none', holdSec: 0.5, handbrakeHold: true, radius: 0.8 },
  ]
}

/**
 * Autonomous 11-station Vietnam B1/B2 Exam Demo driver ("Mô Phỏng").
 * Drives the Corolla E180 through real Rapier physics (steering, throttle, brake, D/R gears,
 * handbrake, indicators, red lights, vertical & parallel bay parking) so learners can watch a
 * complete 100/100 scored run with PA voice announcements and "Bính boong" chimes!
 */
export class ExamDemoDriver {
  active = false
  mirrorDipRequested = false
  private readonly route = buildExamDemoRoute()
  private index = 0
  private holdElapsed = 0
  private bayInsideHold = 0
  private parallelStage: 0 | 1 | 2 | 3 = 0
  private stuckTimer = 0

  get progressText(): string {
    return `${Math.min(this.index + 1, this.route.length)}/${this.route.length}`
  }

  start(state: CarState) {
    this.active = true
    this.index = 0
    this.holdElapsed = 0
    this.bayInsideHold = 0
    this.parallelStage = 0
    this.stuckTimer = 0
    this.mirrorDipRequested = false
    state.transmission = 'B1'
    state.clutch = 0
    state.steeringHoldMode = true
    state.handbrake = false
    state.setGear('D')
    state.setCruiseIndicator('left')
  }

  stop(state: CarState) {
    if (!this.active) return
    this.active = false
    this.mirrorDipRequested = false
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
      // Completed full 11-station exam & parked cleanly in front of School Building!
      state.driveDemand = 0
      state.brake = 0.8
      state.steeringInput = 0
      state.setGear('P')
      state.handbrake = true
      state.setCruiseIndicator(undefined)
      this.active = false
      return
    }

    // Apply requested turn signals & mirror dip
    if (wp.signal === 'none') state.setCruiseIndicator(undefined)
    else if (wp.signal) state.setCruiseIndicator(wp.signal)
    if (wp.mirrorDip !== undefined) this.mirrorDipRequested = wp.mirrorDip

    const desiredGear = wp.gear ?? 'D'
    const dx = wp.x - pos.x
    const dz = wp.z - pos.z
    const dist = Math.hypot(dx, dz)
    const radius = wp.radius ?? 1.35

    // Early parking-bay recognition: if bayReading reports fullyInside for the target bay, stop & hold for "Bính boong!"
    if (wp.parkBay && bayReading?.kind === wp.parkBay && bayReading.fullyInside) {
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

    // Check arrival / hold condition (for parallelManeuver, wait until S-curve Stage 2 finishes straightening!)
    const canArrive = !wp.parallelManeuver || this.parallelStage >= 3
    if (canArrive && dist <= radius) {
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

    // Obey red traffic light when approaching a signal stop waypoint
    if (wp.waitRedLight && signalPhase === 'R' && dist < 5.5) {
      state.driveDemand = 0
      state.brake = 0.85
      state.steeringInput = 0
      return
    }

    // Ensure gear & handbrake are set for driving (brake briefly before shifting between D <-> R)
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

    // Local coordinates of waypoint relative to car (local +Z = forward, local +X = driver's LEFT)
    const sinY = Math.sin(yaw)
    const cosY = Math.cos(yaw)
    const localFwd = dx * sinY + dz * cosY
    const localLeft = dx * cosY - dz * sinY

    // Steering control
    let steerCmd = 0
    if (desiredGear === 'D') {
      // Smooth pure-pursuit with lookahead
      const lookahead = Math.max(2.2, Math.min(4.8, dist))
      const angle = Math.atan2(localLeft, Math.max(0.4, localFwd))
      steerCmd = Math.max(-1, Math.min(1, angle * 1.45 * (lookahead > 2.5 ? 1 : 1.15)))
      if (localFwd < 0) steerCmd = localLeft >= 0 ? 1 : -1
    } else if (wp.parallelManeuver) {
      // Calibrated 3-step Vietnam parallel parking into parallel-1 (-42.0, 17.65, yaw = +PI/2):
      // Stage 0: Full RIGHT lock (steer = -1) in R -> rear swings South (+Z) until yawFromEast >= 0.62 rad (~35.5°)
      // Stage 1: Straight back (steer = 0) until pos.z >= 16.12
      // Stage 2: Full LEFT lock (steer = +1) in R -> squares up parallel right at z = 17.65, angleError <= 2°!
      const yawFromEast = wrapAngle(yaw - Math.PI / 2)
      if (this.parallelStage === 0) {
        steerCmd = -1
        if (yawFromEast >= 0.62) this.parallelStage = 1
      } else if (this.parallelStage === 1) {
        steerCmd = 0
        if (pos.z >= 16.12) this.parallelStage = 2
      } else if (this.parallelStage === 2) {
        steerCmd = 1
        if (yawFromEast <= 0.04) this.parallelStage = 3
      } else {
        const latErr = pos.z - wp.z
        steerCmd = Math.max(-1, Math.min(1, latErr * 0.5 + yawFromEast * 1.6))
      }
    } else {
      // Reverse Stanley centerline tracking for vertical-1 (z = -14.0, yaw = -PI/2)
      const yawErr = wp.alignYaw !== undefined ? wrapAngle(wp.alignYaw - yaw) : 0
      const latErr = wp.z - pos.z
      steerCmd = Math.max(-1, Math.min(1, latErr * 0.7 - yawErr * 1.85))
    }
    state.steeringInput = steerCmd

    // Speed control (brisk on straights, smooth slowdown into stops/curves)
    let targetKmh = wp.speedKmh
    if (wp.holdSec && dist < 7.5) {
      targetKmh = Math.min(targetKmh, Math.max(3.2, dist * 1.9))
    }
    if (Math.abs(steerCmd) > 0.65 && desiredGear === 'D') {
      targetKmh = Math.min(targetKmh, 8.5)
    }

    const dirSign = desiredGear === 'R' ? -1 : 1
    const signedKmh = state.speed * dirSign * 3.6
    const errKmh = targetKmh - signedKmh

    if (errKmh > 0.4) {
      state.brake = 0
      // Gentle proportional throttle (uses more gas on Bài 9 & climbs)
      state.driveDemand = Math.min(1, Math.max(0.12, errKmh / 10))
    } else if (errKmh < -1.2) {
      state.driveDemand = 0
      state.brake = Math.min(0.85, (-errKmh - 0.8) / 8)
    } else {
      state.driveDemand = 0
      state.brake = 0
    }

    // Gentle watchdog: if stuck near a parking/corner waypoint for >6s, advance gracefully so demo never stalls
    if (Math.abs(state.speed) < 0.08) {
      this.stuckTimer += dt
      if (this.stuckTimer > 6.0) {
        this.advance()
      }
    } else {
      this.stuckTimer = 0
    }
  }

  private advance() {
    this.index++
    this.holdElapsed = 0
    this.bayInsideHold = 0
    this.parallelStage = 0
    this.stuckTimer = 0
  }
}
