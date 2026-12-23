import { Quaternion, Vector3 } from 'three'
import type { CarState, IndicatorSide } from '../car/CarState.ts'
import { sCurveControlPoints, smoothHillY, type BayHelperReading } from '../world/ExamCourseData.ts'
import type { TrafficSignalPhase } from '../world/ExamGrounds.ts'
import type { EmergencyPhase } from './ExamScoring.ts'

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
  /** Textbook Vietnamese 4-stage vertical parking: 45° right pull-up -> R full left -> parallel straight back! */
  verticalManeuver?: boolean
  /** Textbook Vietnamese 4-stage parallel parking: mirror at curb -> D full left 45° -> R straight to line -> R full left in -> straighten! */
  parallelManeuver?: boolean
  /** Clean full-left exit out of a parallel bay so the front-right corner never clips the curb! */
  parallelExit?: boolean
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

    // 3. Bài 3 — Dốc Đề-pa cao 2.15m (~13.4%, align Cột B over YELLOW line z = +1.0 -> handbrake 0.9s -> strong climb!)
    { x: 59.8, z: 10.5, speedKmh: 16.0, radius: 1.8 },
    { x: 59.8, z: 0.95, speedKmh: 7.5, holdSec: 0.9, handbrakeHold: true, radius: 0.38 },
    { x: 59.8, z: -12.0, speedKmh: 18.0, radius: 2.0 },
    { x: 59.8, z: -38.5, speedKmh: 22.0, radius: 2.2 },

    // North-East corner -> Bài 4B (Creep West on z = -44.2 to white shoulder line x = 27.35 -> FULL LEFT 90° directly into x = 24.79 center of 7.5m Đôi đũa!)
    { x: 56.5, z: -43.5, speedKmh: 10.0, radius: 1.8 },
    { x: 34.0, z: -44.2, speedKmh: 15.0, radius: 1.8 },
    { x: 27.35, z: -44.2, speedKmh: 6.0, radius: 0.55 },
    { x: 24.79, z: -37.2, speedKmh: 6.5, radius: 0.9 },
    // Southbound along x = 24.79 -> right tire rides dead-center at x = 24.05 inside 7.5m đôi đũa (z ∈ [-32.0, -24.5])!
    { x: 24.79, z: -32.0, speedKmh: 7.2, radius: 0.85 },
    { x: 24.79, z: -24.0, speedKmh: 7.2, radius: 0.85 },
    // Wide 5.2m easy 90° Z-turns: East -> South -> DEAD-STRAIGHT WEST on z = +0.2 right through Crossroads 5!
    { x: 26.8, z: -18.2, speedKmh: 7.0, radius: 1.4 },
    { x: 38.0, z: -18.0, speedKmh: 9.0, radius: 1.5 },
    { x: 41.0, z: -15.0, speedKmh: 7.0, radius: 1.4 },
    { x: 41.0, z: -2.4, speedKmh: 8.5, radius: 1.4 },
    { x: 38.0, z: 0.2, speedKmh: 7.5, radius: 1.4 },
    { x: 14.5, z: 0.2, speedKmh: 15.0, radius: 1.8 },

    // 5. Bài 5 — Straight West through Crossroads 5 (stop line x = +5.8, zero S-jog!)
    { x: 9.2, z: 0.2, speedKmh: 9.5, waitRedLight: true, radius: 1.3 },
    { x: 0.0, z: 0.2, speedKmh: 14.0, radius: 2.0 },
    { x: -24.0, z: -2.0, speedKmh: 16.0, radius: 2.0 },

    // 6. Bài 6B — Open-asphalt approach over GIANT "B" marker (-46.8, -16.2) -> Hậu Giang S-curve -> turn RIGHT straight into Crossroads 5!
    { x: -44.0, z: -3.2, speedKmh: 11.0, radius: 1.8 },
    { x: -48.0, z: -9.5, speedKmh: 8.5, radius: 1.6 },
    { x: -46.8, z: -16.0, speedKmh: 7.8, radius: 1.5 },
    ...sCurvePoints,
    // Turn RIGHT out of S-curve (-9.5, -16.0) onto Southbound x = -2.2 straight through Crossroads 5 (stop line z = -3.8!)
    { x: -4.2, z: -14.0, speedKmh: 8.2, radius: 1.5 },
    { x: -2.2, z: -6.8, speedKmh: 8.5, waitRedLight: true, radius: 1.3 },
    { x: -2.2, z: 14.5, speedKmh: 14.0, radius: 1.8 },

    // 7. Bài 7B — Authentic 2-Court Vertical Bay Parking (YouTube Short layout) into Court 1 vertical-1 (-32.225, 33.0, yaw = -PI/2):
    // Turn RIGHT onto Westbound approach (z = 14.6) -> turn LEFT Southbound into Court 1 (x = -36.68 hugging East bay curb)
    // -> stop at bay-center white line (z = 32.65) -> 45° full RIGHT toward SW corner -> R full LEFT straight over twin yellow sensor lines!
    { x: -6.5, z: 14.6, speedKmh: 9.0, radius: 1.6 },
    { x: -34.0, z: 14.6, speedKmh: 12.0, radius: 1.8 },
    { x: -36.68, z: 22.5, speedKmh: 8.0, radius: 1.4 },
    { x: -36.68, z: 27.5, speedKmh: 6.8, mirrorDip: true, radius: 1.0 },
    { x: -36.68, z: 32.85, speedKmh: 4.8, mirrorDip: true, holdSec: 0.20, radius: 0.40 },
    { x: -32.225, z: 33.0, speedKmh: 4.0, gear: 'R', mirrorDip: true, parkBay: 'vertical', verticalManeuver: true, alignYaw: -Math.PI / 2, holdSec: 0.85, radius: 0.45 },

    // Exit vertical-1 (facing West -X) -> pull straight out -> TURN RIGHT Northbound up Court 1 (x = -38.4)
    // -> TURN RIGHT again Eastbound along z = 18.4 -> arrive at Crossroads 5 intersection -> LEFT SIGNAL (Q) + TURN LEFT Northbound (x = +2.2)
    // -> straight North past Crossroads 5 -> TURN LEFT again onto z = -45.5 -> Bài 8 Railway!
    { x: -37.2, z: 33.0, speedKmh: 6.5, gear: 'D', mirrorDip: false, radius: 1.1 },
    { x: -38.8, z: 28.5, speedKmh: 8.0, radius: 1.4 },
    { x: -38.8, z: 20.6, speedKmh: 8.5, radius: 1.4 },
    { x: -34.5, z: 18.4, speedKmh: 9.5, radius: 1.6 },
    { x: -4.0, z: 18.4, speedKmh: 14.5, radius: 1.8 },
    { x: 2.2, z: 16.0, speedKmh: 9.0, signal: 'left', radius: 1.6 },
    { x: 2.2, z: 11.0, speedKmh: 11.0, signal: 'left', waitRedLight: true, radius: 1.3 },
    { x: 2.2, z: -40.5, speedKmh: 22.0, signal: 'left', radius: 2.2 },

    // 8. Bài 8 — Tạm dừng đường sắt (Turn LEFT onto North straight heading -X: align Cột B over YELLOW line x = -16.0 -> >6m clear of rails!)
    { x: -3.0, z: -45.5, speedKmh: 10.0, signal: 'none', radius: 1.6 },
    { x: -15.95, z: -45.5, speedKmh: 7.5, holdSec: 0.65, radius: 0.35 },
    { x: -53.5, z: -45.5, speedKmh: 22.0, radius: 2.2 },

    // 9. Bài 9 — Tăng tốc đường bằng (West straight heading +Z with 3 overhead gantries directly ahead!)
    { x: -59.5, z: -40.5, speedKmh: 10.5, radius: 1.8 },
    { x: -59.5, z: -22.0, speedKmh: 22.0, radius: 2.2 },
    { x: -59.5, z: 8.0, speedKmh: 28.0, radius: 2.5 },
    { x: -59.5, z: 22.0, speedKmh: 14.0, radius: 2.0 },
    { x: -59.5, z: 40.5, speedKmh: 18.0, radius: 2.0 },

    // South straight -> turn North into Bài 10B (rightward-optimized lane x = 13.70 hugging right parallel bays at cx = 16.0!)
    { x: -54.0, z: 45.5, speedKmh: 11.0, radius: 1.8 },
    { x: 8.0, z: 45.5, speedKmh: 23.0, radius: 2.2 },
    { x: 13.70, z: 41.5, speedKmh: 9.0, radius: 1.6 },

    // 10. Bài 10B — Textbook Vietnamese Parallel Parking into flush parallel-1 (cx = 16.0, cz = 32.0, yaw = PI):
    // Pull closely alongside (x = 13.70) until mirror aligns with front curb (z = 29.0) -> D full left 45° -> R straight back to red/yellow line -> R full left in -> straighten!
    { x: 13.70, z: 35.5, speedKmh: 8.0, mirrorDip: true, radius: 1.2 },
    { x: 13.70, z: 29.0, speedKmh: 5.5, mirrorDip: true, holdSec: 0.25, radius: 0.55 },
    { x: 16.0, z: 32.0, speedKmh: 3.8, gear: 'R', mirrorDip: true, parkBay: 'parallel', parallelManeuver: true, alignYaw: Math.PI, holdSec: 0.85, radius: 0.4 },

    // Clean full-left roll-out from parallel-1 -> Bài 10B Exit Traffic Light (z = 9.8) with RIGHT SIGNAL (R) -> Finish straight (x = 28.5)!
    { x: 12.6, z: 25.0, speedKmh: 6.5, gear: 'D', mirrorDip: false, parallelExit: true, radius: 1.5 },
    { x: 12.4, z: 13.0, speedKmh: 11.0, signal: 'right', waitRedLight: true, radius: 1.3 },
    { x: 14.5, z: 7.2, speedKmh: 9.0, signal: 'right', radius: 1.6 },
    { x: 25.0, z: 7.2, speedKmh: 10.5, signal: 'right', radius: 1.6 },
    { x: 28.5, z: 11.5, speedKmh: 10.0, signal: 'right', radius: 1.6 },

    // 11. Bài 11 — Kết thúc (Right signal ON blinking + clicking straight South along x = 28.5 across z = +26.0 -> 100/100 THI ĐẠT!)
    { x: 28.5, z: 39.5, speedKmh: 17.0, signal: 'right', radius: 1.8 },

    // Wide LEFT turn in front of NHÀ ĐIỀU HÀNH (PA speakers!) back to Start right curb (59.8, 41.0)!
    { x: 33.0, z: 45.2, speedKmh: 11.0, signal: 'left', radius: 1.8 },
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
  private verticalStage: 0 | 1 | 2 = 0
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

  get hasProgress(): boolean {
    return this.index > 0 && this.index < this.route.length
  }

  start(state: CarState) {
    this.active = true
    this.index = 0
    this.holdElapsed = 0
    this.bayInsideHold = 0
    this.verticalStage = 0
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

  /**
   * Resume Auto-Demo cleanly right from the car's current position (without teleporting back to Bài 1!).
   * Picks the nearest sensible route waypoint near `pos` so pausing or taking over manually never loses progress.
   */
  resumeInPlace(pos: Vector3, state: CarState) {
    let bestIdx = this.index
    let bestDist = Number.POSITIVE_INFINITY
    const searchStart = this.hasProgress ? Math.max(0, this.index - 3) : 0
    const searchEnd = this.hasProgress ? Math.min(this.route.length - 1, this.index + 8) : this.route.length - 1
    for (let i = searchStart; i <= searchEnd; i++) {
      const wp = this.route[i]!
      const d = Math.hypot(wp.x - pos.x, wp.z - pos.z)
      if (d < bestDist) {
        bestDist = d
        bestIdx = i
      }
    }
    // If very close to a plain waypoint, step straight to the next waypoint ahead so it drives forward smoothly
    const picked = this.route[bestIdx]
    if (picked && bestDist < 2.2 && !picked.holdSec && !picked.parkBay && bestIdx + 1 < this.route.length) {
      bestIdx++
    }
    this.index = bestIdx
    this.active = true
    this.holdElapsed = 0
    this.bayInsideHold = 0
    this.adjustTimer = 0
    this.adjustCountForWp = 0
    this.stallTimer = 0
    this.lastProgressX = pos.x
    this.lastProgressZ = pos.z
    this.overrideStatusVi = ''
    this.overrideStatusEn = ''
    state.transmission = 'B1'
    state.clutch = 0
    state.steeringHoldMode = true
    state.handbrake = false
    const wp = this.route[this.index]
    if (wp?.gear === 'R' && !wp.verticalManeuver) state.setGear('R')
    else state.setGear('D')
  }

  /**
   * Computes a clean on-road respawn pose right where the car currently is ("Gỡ kẹt tại chỗ"),
   * aligned along the nearest exam route segment without resetting the exam score or teleporting to Bài 1!
   */
  getInPlaceRecoveryPose(pos: Vector3): { position: Vector3; rotation: Quaternion } {
    let bestIdx = 0
    let bestDist = Number.POSITIVE_INFINITY
    const searchStart = this.hasProgress ? Math.max(0, this.index - 4) : 0
    const searchEnd = this.hasProgress ? Math.min(this.route.length - 1, this.index + 6) : this.route.length - 1
    for (let i = searchStart; i <= searchEnd; i++) {
      const wp = this.route[i]!
      if (wp.parkBay) continue // Respawn on the drivable approach lane rather than buried inside a curb pocket
      const d = Math.hypot(wp.x - pos.x, wp.z - pos.z)
      if (d < bestDist) {
        bestDist = d
        bestIdx = i
      }
    }
    const wp = this.route[bestIdx] ?? this.route[0]!
    const next = this.route[Math.min(bestIdx + 1, this.route.length - 1)] ?? wp
    const prev = this.route[Math.max(0, bestIdx - 1)] ?? wp
    const dx = next !== wp ? next.x - wp.x : wp.x - prev.x
    const dz = next !== wp ? next.z - wp.z : wp.z - prev.z
    const yaw = Math.hypot(dx, dz) > 0.1 ? Math.atan2(dx, dz) : Math.PI
    const y = wp.x > 53 && wp.x < 63 ? smoothHillY(wp.z) + 0.08 : 0.08
    return {
      position: new Vector3(wp.x, y, wp.z),
      rotation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw),
    }
  }

  /** Jump the demo directly to a specific bay parking maneuver (useful for testing human self-correction!). */
  startAtBay(kind: 'vertical' | 'parallel', state: CarState, skipPullUp = false) {
    this.start(state)
    const idx = this.route.findIndex(w => w.parkBay === kind)
    if (idx >= 0) this.index = idx
    if (kind === 'vertical' && skipPullUp) this.verticalStage = 2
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
    emergencyPhase: EmergencyPhase = 'idle',
    waitingForTrafficAhead = false,
  ) {
    if (!this.active) return

    // 0. IMMEDIATE EMERGENCY STOP RESPONSE ("Tình huống khẩn cấp — bật Hazard H & chờ tiếng Tút!")
    if (emergencyPhase === 'alarm' || emergencyPhase === 'holding') {
      this.stallTimer = 0
      state.driveDemand = 0
      state.brake = 0.95
      state.steeringInput = 0
      if (!state.hazardLights) state.toggleHazards()
      this.overrideStatusVi = 'Mô Phỏng · ⚠️ Dừng khẩn cấp — đang bật Hazard (H) chờ tiếng Tút!'
      this.overrideStatusEn = 'Auto Demo · ⚠️ Emergency Stop — Hazards ON until clear beep!'
      return
    }
    if (emergencyPhase === 'cleared' && state.hazardLights) {
      state.toggleHazards()
      this.overrideStatusVi = ''
      this.overrideStatusEn = ''
    }

    // 0b. POLITE QUEUE WAITING BEHIND ANOTHER EXAM CAR FINISHING A STATION AHEAD
    if (waitingForTrafficAhead) {
      this.stallTimer = 0
      state.driveDemand = 0
      state.brake = 0.85
      state.steeringInput = 0
      this.overrideStatusVi = 'Mô Phỏng · Đang chờ xe phía trước hoàn thành bài thi...'
      this.overrideStatusEn = 'Auto Demo · Queued politely behind car ahead...'
      return
    } else if (this.overrideStatusVi.includes('chờ xe')) {
      this.overrideStatusVi = ''
      this.overrideStatusEn = ''
    }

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

    const desiredGear = (wp.verticalManeuver && this.verticalStage === 0) || (wp.parallelManeuver && this.parallelStage === 0)
      ? 'D'
      : (wp.gear ?? 'D')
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
      const finishedEntryArc = (!wp.parallelManeuver || this.parallelStage >= 3) && (!wp.verticalManeuver || this.verticalStage >= 2)
      const tightSide = (bayReading.leftCm < 6 || bayReading.rightCm < 6) && bayReading.distanceM < 2.6 && finishedEntryArc
      const crookedDeep = bayReading.angleErrorDeg > 10 && bayReading.distanceM < 2.0 && finishedEntryArc
      const backedTooFar = bayReading.backCm < 10 && !bayReading.fullyInside && finishedEntryArc

      if (tightSide || crookedDeep || backedTooFar) {
        this.adjustCountForWp++
        this.adjustGear = 'D'
        this.adjustTimer = 2.1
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
    const canArrive = (!wp.parallelManeuver || this.parallelStage >= 3) && (!wp.verticalManeuver || this.verticalStage >= 2)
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

    // 5. OBEY RED (AND LATE YELLOW!) TRAFFIC LIGHT — never rush a yellow turning red!
    if (wp.waitRedLight && (signalPhase === 'R' || (signalPhase === 'Y' && dist > 1.5)) && dist < 6.0) {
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
    if (wp.verticalManeuver) {
      // Exact 1-Shot Kinematic Vietnamese Vertical Parking into Court 1 vertical-1 (-32.225, 33.0, yaw = -PI/2):
      // From (-36.68, 32.65) heading South (yaw = 0):
      // Stage 0 (D): Full RIGHT lock (-1) until 45° SW (|yawErrFromBay| <= 0.785) -> opens cleanly toward SW court corner!
      // Stage 1 (R): Full LEFT lock (+1) -> single clean uninterrupted arc straight into bay mouth center (-35.0, 33.0, yaw = -PI/2)!
      // Stage 2 (R): Straighten & glide smoothly East (+X) over the two parallel yellow rear sensor lines until "Bính boong!"
      const bayYaw = wp.alignYaw ?? -Math.PI / 2
      const yawErrFromBay = wrapAngle(bayYaw - yaw)
      if (this.verticalStage === 0) {
        steerCmd = -1
        if (Math.abs(yawErrFromBay) <= 0.785 || pos.x <= -40.2) {
          this.verticalStage = 1
        }
      } else if (this.verticalStage === 1) {
        const tightLeftCorner = pos.z > 33.42 && pos.x > -35.8 && pos.x < -34.2 && Math.abs(yawErrFromBay) > 0.20
        if (tightLeftCorner) {
          steerCmd = 0
          this.overrideStatusVi = 'Mô Phỏng · Hẹp trái — trả thẳng lùi qua góc vàng rồi hết lái trái'
          this.overrideStatusEn = 'Auto Demo · Tight left — straightening past corner'
        } else {
          steerCmd = 1
          this.overrideStatusVi = ''
          this.overrideStatusEn = ''
        }
        if (Math.abs(yawErrFromBay) <= 0.09) {
          this.verticalStage = 2
          this.overrideStatusVi = ''
          this.overrideStatusEn = ''
        }
      } else {
        const latErr = pos.z - wp.z
        steerCmd = Math.max(-0.55, Math.min(0.55, -latErr * 0.75 - yawErrFromBay * 1.95))
      }
    } else if (wp.parallelManeuver) {
      // Exact Textbook Vietnamese Parallel Parking into flush parallel-1 (cx = +16.0, cz = +32.0, yaw = PI):
      // Stage 0 (D): Starting with mirror at front curb (13.70, 29.0) -> FULL LEFT lock (+1) forward until ~37° NW (rear aligned with bay inner corner!)
      // Stage 1 (R): STRAIGHTEN wheel (0) -> reverse straight back until rear-left tire hits yellow/red bay line (pos.x >= 14.92)!
      // Stage 2 (R): FULL LEFT lock (+1) -> reverse-swing smoothly until dead parallel inside bay (yawFromNorth <= 0.05)!
      // Stage 3 (R): STRAIGHTEN & fine-trim gently until "Bính boong!" (if tight, human self-correction nudges forward slightly!)
      const yawFromNorth = wrapAngle(yaw - Math.PI)
      if (this.parallelStage === 0) {
        steerCmd = 1
        if (yawFromNorth >= 0.64) this.parallelStage = 1
      } else if (this.parallelStage === 1) {
        steerCmd = 0
        if (pos.x >= 14.92) this.parallelStage = 2
      } else if (this.parallelStage === 2) {
        steerCmd = 1
        if (yawFromNorth <= 0.05) this.parallelStage = 3
      } else {
        const latErr = pos.x - wp.x
        steerCmd = Math.max(-0.6, Math.min(0.6, latErr * 0.55 + yawFromNorth * 1.7))
      }
    } else if (wp.parallelExit && pos.x > 14.0) {
      // Right after "Bính boong!" inside parallel bay -> hold FULL LEFT (+1) while rolling forward out of bay so front-right never clips curb!
      steerCmd = 1
    } else if (desiredGear === 'D') {
      const lookahead = Math.max(2.2, Math.min(4.8, dist))
      const angle = Math.atan2(localLeft, Math.max(0.4, localFwd))
      steerCmd = Math.max(-1, Math.min(1, angle * 1.45 * (lookahead > 2.5 ? 1 : 1.15)))
      if (localFwd < 0) steerCmd = localLeft >= 0 ? 1 : -1
    } else {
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
      // Extra confident throttle when climbing the steeper 2.15m (~13.4%) Đề-pa hill from a dead stop!
      const climbingHill = desiredGear === 'D' && pos.x > 53.5 && pos.x < 63.0 && pos.z < 10.2 && pos.z > -6.5
      state.driveDemand = climbingHill
        ? Math.min(1, Math.max(0.75, errKmh / 6))
        : Math.min(1, Math.max(0.12, errKmh / 10))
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
    this.verticalStage = 0
    this.parallelStage = 0
    this.adjustTimer = 0
    this.adjustCountForWp = 0
    this.stallTimer = 0
    this.overrideStatusVi = ''
    this.overrideStatusEn = ''
  }
}
