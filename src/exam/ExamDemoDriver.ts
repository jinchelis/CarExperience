import { Quaternion, Vector3 } from 'three'
import type { CarState, GearPosition, IndicatorSide } from '../car/CarState.ts'
import { sCurveControlPoints, smoothHillY, type BayHelperReading, type ExamStationId } from '../world/ExamCourseData.ts'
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
  /** Marks the exact forward-entry waypoint corresponding to a station's spawn point. */
  stationEntry?: ExamStationId
  /** Textbook Vietnamese driving-school technique: come to a FULL STOP before cranking wheel to this target steer angle! */
  stopAndSteer?: number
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
  const sCurvePoints: DemoWaypoint[] = sCurveControlPoints
    .filter((_, idx, arr) => idx === 0 || idx === arr.length - 1 || idx % 2 === 0)
    .map(([x, z]) => ({
      x,
      z,
      speedKmh: 5.4,
      radius: 1.25,
    }))

  return [
    // 1. Bài 1 — Line up straight before START line (z = 39.8) & stop briefly to trigger "Bắt đầu thi!" -> Left signal ON across z = 36!
    { x: 59.8, z: 39.8, speedKmh: 7.5, signal: 'none', holdSec: 0.55, radius: 0.45, stationEntry: 'start' },
    { x: 59.8, z: 32.5, speedKmh: 16.5, signal: 'left', radius: 1.6 },

    // 2. Bài 2 — Nhường người đi bộ (align 3D Cột B DEAD-ON YELLOW line z = +22.0 -> carZ = 21.76, bumper 4cm before white line!)
    { x: 59.8, z: 21.76, speedKmh: 7.0, signal: 'none', holdSec: 0.55, radius: 0.14, stationEntry: 'pedestrian' },

    // 3. Bài 3 — Dốc Đề-pa (align 3D Cột B DEAD-ON YELLOW line z = +1.5 -> carZ = 1.26, bumper 4cm before white line -> handbrake 0.8s -> climb!)
    { x: 59.8, z: 10.5, speedKmh: 19.0, radius: 1.8, stationEntry: 'hill-start' },
    { x: 59.8, z: 1.26, speedKmh: 6.8, holdSec: 0.8, handbrakeHold: true, radius: 0.14 },
    { x: 59.8, z: -12.0, speedKmh: 19.5, radius: 2.0 },
    { x: 59.8, z: -38.5, speedKmh: 22.0, radius: 2.2 },

    // North-East corner -> Bài 4B (Creep West on crisp 4.5m single-lane z = -42.5 -> FULL STOP with B-pillar/shoulder DEAD-ON white line & pole at x = 28.25 -> crank FULL LEFT +1.0!)
    { x: 56.5, z: -42.4, speedKmh: 11.5, radius: 1.8 },
    { x: 35.0, z: -42.5, speedKmh: 17.5, radius: 1.8 },
    { x: 28.25, z: -42.5, speedKmh: 5.0, stopAndSteer: 1.0, radius: 0.16, stationEntry: 'wheel-track-z' },
    { x: 24.79, z: -37.2, speedKmh: 6.2, radius: 0.9 },
    // Southbound along x = 24.79 -> right tire rides dead-center at x = 24.05 inside 3.8m đôi đũa (z ∈ [-28.8, -25.0])!
    { x: 24.79, z: -29.0, speedKmh: 7.2, radius: 0.85 },
    { x: 24.79, z: -24.8, speedKmh: 6.5, radius: 0.85 },
    // Authentic crisp 4.2m Chữ Z (90° LEFT -> short leg -> 90° RIGHT): hug outer wall & pre-steer cleanly BEFORE reaching wall (ZERO bumper bumps, ZERO reversing!)
    { x: 24.79, z: -21.55, speedKmh: 4.8, stopAndSteer: 1.0, radius: 0.45 },
    { x: 28.8, z: -19.55, speedKmh: 5.8, radius: 0.95 },
    { x: 33.45, z: -19.55, speedKmh: 4.8, stopAndSteer: -1.0, radius: 0.45 },
    { x: 36.1, z: -15.5, speedKmh: 6.5, radius: 0.95 },
    { x: 36.1, z: -3.2, speedKmh: 9.0, radius: 1.1 },
    { x: 33.0, z: 0.2, speedKmh: 9.0, radius: 1.3 },
    { x: 14.5, z: 0.2, speedKmh: 19.0, radius: 1.8 },

    // 5. Bài 5 — Straight West through Crossroads 5 (stop line x = +5.8, zero S-jog!)
    { x: 9.2, z: 0.2, speedKmh: 12.0, waitRedLight: true, radius: 1.3, stationEntry: 'intersection' },
    { x: 0.0, z: 0.2, speedKmh: 17.5, radius: 2.0 },
    { x: -24.0, z: -2.0, speedKmh: 19.5, radius: 2.0 },

    // 6. Bài 6B — Smooth wide sweep around "B" marker (-46.8, -11.4) with ZERO reversing -> Widened True Letter "S" -> turn RIGHT Southbound into Crossroads 5!
    { x: -42.0, z: -1.2, speedKmh: 12.0, radius: 1.8, stationEntry: 's-curve' },
    { x: -50.8, z: -1.5, speedKmh: 7.5, radius: 1.6 },
    { x: -54.2, z: -6.2, speedKmh: 6.2, radius: 1.5 },
    { x: -51.5, z: -10.8, speedKmh: 5.6, radius: 1.3 },
    { x: -46.2, z: -11.4, speedKmh: 5.6, radius: 1.1 },
    ...sCurvePoints,
    // Turn RIGHT out of top-right S-curve mouth (-8.5, -34.6) onto Southbound x = -2.2 straight through Crossroads 5 down to South road (z = 41.2)!
    { x: -4.2, z: -33.2, speedKmh: 9.0, radius: 1.5 },
    { x: -2.2, z: -28.0, speedKmh: 15.0, radius: 1.6 },
    { x: -2.2, z: -6.8, speedKmh: 11.0, waitRedLight: true, radius: 1.3 },
    { x: -2.2, z: 37.0, speedKmh: 20.5, radius: 2.0 },

    // 7. Bài 7B — Flipped 2-Court Vertical Bay Parking (opening SOUTH onto wide South road z = 41.2, above double yellow line z = 43.8!):
    // Turn RIGHT Westbound along z = 41.2 -> turn RIGHT Northbound into Court 1 (x = -36.32 hugging West bay curb)
    // -> FULL STOP at bay-center white line (z = 26.15) + crank FULL RIGHT (-1) -> 45° NE -> FULL STOP + R FULL LEFT (+1) -> straight West over twin yellow lines!
    { x: -6.5, z: 41.2, speedKmh: 11.0, radius: 1.6 },
    { x: -33.2, z: 41.2, speedKmh: 18.0, radius: 1.8 },
    { x: -36.32, z: 37.5, speedKmh: 8.5, radius: 1.3 },
    { x: -36.32, z: 31.5, speedKmh: 6.8, mirrorDip: true, radius: 1.0, stationEntry: 'vertical-parking' },
    { x: -36.32, z: 26.05, speedKmh: 4.5, mirrorDip: true, holdSec: 0.15, stopAndSteer: -1.0, radius: 0.40 },
    { x: -41.05, z: 26.0, speedKmh: 4.0, gear: 'R', mirrorDip: true, parkBay: 'vertical', verticalManeuver: true, alignYaw: Math.PI / 2, holdSec: 0.75, radius: 0.18 },

    // Exit vertical-1 (facing East +X): pull straight out East until shoulder aligns with bay mouth curb (x = -36.5) -> FULL STOP + crank FULL RIGHT (-1) -> creep slowly South!
    { x: -36.5, z: 26.0, speedKmh: 4.8, gear: 'D', mirrorDip: false, stopAndSteer: -1.0, radius: 0.45 },
    { x: -34.2, z: 30.8, speedKmh: 7.0, radius: 1.4 },
    { x: -34.2, z: 38.4, speedKmh: 11.0, radius: 1.4 },
    { x: -38.5, z: 41.2, speedKmh: 12.0, radius: 1.6 },
    { x: -57.5, z: 41.2, speedKmh: 18.0, radius: 1.8 },
    { x: -61.2, z: 37.0, speedKmh: 11.0, radius: 1.5 },
    { x: -61.2, z: 8.0, speedKmh: 20.0, radius: 1.8 },
    { x: -56.5, z: 4.2, speedKmh: 12.0, radius: 1.6 },
    { x: -16.0, z: 4.2, speedKmh: 20.0, radius: 1.8 },
    { x: -9.2, z: 4.2, speedKmh: 11.5, signal: 'left', waitRedLight: true, radius: 1.3 },
    { x: -1.5, z: 4.2, speedKmh: 11.0, signal: 'left', radius: 1.5 },
    { x: 2.2, z: -1.5, speedKmh: 14.0, signal: 'left', radius: 1.8 },
    { x: 2.2, z: -40.5, speedKmh: 21.5, signal: 'left', radius: 2.2 },

    // 8. Bài 8 — Tạm dừng đường sắt (Turn LEFT onto crisp 4.5m North single-lane straight heading -X: align 3D Cột B DEAD-ON YELLOW line x = -16.0 -> carX = -16.24!)
    { x: -3.0, z: -42.35, speedKmh: 12.0, signal: 'none', radius: 1.6 },
    { x: -16.24, z: -42.35, speedKmh: 7.0, holdSec: 0.55, radius: 0.14, stationEntry: 'rail-crossing' },
    { x: -62.5, z: -42.35, speedKmh: 21.5, radius: 2.2 },

    // 9. Bài 9 — Tăng tốc đường bằng on crisp 4.5m OUTER WEST single lane (x = -66.55, left of yellow divider x = -64.3, heading +Z South!)
    { x: -66.55, z: -38.5, speedKmh: 12.0, radius: 1.8 },
    { x: -66.55, z: -22.0, speedKmh: 21.0, radius: 2.2, stationEntry: 'speed-change' },
    { x: -66.55, z: 8.0, speedKmh: 29.0, radius: 2.5 },
    { x: -66.55, z: 22.0, speedKmh: 15.0, radius: 2.0 },
    { x: -66.55, z: 42.0, speedKmh: 18.0, radius: 2.0 },

    // South straight (below double yellow divider z = 43.8 -> Eastbound lane z = 46.4!)
    // Stop right at the white centerline sightline of Bài 10B (x = 8.2, z = 46.4), crank FULL LEFT (+1.0) -> wide clean ~75cm gap at x = 13.15!
    { x: -62.0, z: 46.4, speedKmh: 13.0, radius: 1.8 },
    { x: 3.0, z: 46.4, speedKmh: 21.0, radius: 2.0 },
    { x: 8.2, z: 46.4, speedKmh: 7.0, stopAndSteer: 1.0, radius: 0.45 },
    { x: 12.4, z: 41.2, speedKmh: 8.0, radius: 1.2 },
    { x: 13.05, z: 38.2, speedKmh: 8.5, radius: 1.0 },

    // 10. Bài 10B — Textbook 1-Shot Vietnamese Parallel Parking into lengthened 8.40m parallel-1 (cx = 16.0, cz = 33.0, yaw = PI):
    // Roll straight along wide x = 13.15 (~76cm clean gap from bay curb so mirror sightline is effortless!) until z = 28.8 -> FULL STOP + FULL LEFT (+1) -> 37° NW
    // -> FULL STOP + R straight -> FULL STOP + R full left -> straighten & BACK STRAIGHT ~1.2m (z = 34.65, backCm ≈ 38cm) across rear yellow lines!
    { x: 13.15, z: 34.8, speedKmh: 8.5, mirrorDip: true, radius: 1.0, stationEntry: 'parallel-parking' },
    { x: 13.15, z: 28.80, speedKmh: 5.8, mirrorDip: true, holdSec: 0.15, stopAndSteer: 1.0, radius: 0.50 },
    { x: 16.0, z: 34.65, speedKmh: 3.4, gear: 'R', mirrorDip: true, parkBay: 'parallel', parallelManeuver: true, alignYaw: Math.PI, holdSec: 0.75, radius: 0.18 },

    // Clean full-left roll-out from parallel-1 -> Bài 10B Exit Traffic Light (z = 9.8) with RIGHT SIGNAL (R) -> Finish straight (x = 28.5)!
    { x: 12.6, z: 25.0, speedKmh: 7.5, gear: 'D', mirrorDip: false, parallelExit: true, radius: 1.5 },
    { x: 12.4, z: 13.0, speedKmh: 14.0, signal: 'right', waitRedLight: true, radius: 1.3 },
    { x: 14.5, z: 7.2, speedKmh: 11.0, signal: 'right', radius: 1.6 },
    { x: 25.0, z: 7.2, speedKmh: 13.0, signal: 'right', radius: 1.6 },
    { x: 28.5, z: 11.5, speedKmh: 12.0, signal: 'right', radius: 1.6 },

    // 11. Bài 11 — Kết thúc (Right signal ON straight South along x = 28.5 across z = +35.0 -> 100/100 THI ĐẠT!)
    { x: 28.5, z: 39.5, speedKmh: 20.5, signal: 'right', radius: 1.8, stationEntry: 'finish' },

    // Authentic post-exam finish: turn left gently and park cleanly at "ĐỖ TRẢ XE" right in front of NHÀ ĐIỀU HÀNH (school hall) — do NOT enter Start line!
    { x: 33.2, z: 46.8, speedKmh: 11.0, signal: 'left', radius: 1.6 },
    { x: 43.0, z: 47.6, speedKmh: 7.5, signal: 'none', holdSec: 0.5, handbrakeHold: true, radius: 0.8 },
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
  private syncedStation?: ExamStationId
  private syncedPos?: { x: number; z: number }
  /** Realistic human reaction delay during Emergency Hazard alarm (~1.35s) & clear beep (~1.15s)! */
  private emergencyReactTimer = 0
  private lastEmergencyPhase: EmergencyPhase = 'idle'

  // Stationary stop-then-steer state ("Dừng hẳn -> Đánh lái xong -> Mới lăn bánh chuẩn điểm canh!")
  private stationarySteerTarget: number | null = null
  private stationaryDesiredGear: 'D' | 'R' | null = null
  private stationaryAdvanceAfter = false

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

  private resetTransientState() {
    this.holdElapsed = 0
    this.bayInsideHold = 0
    this.verticalStage = 0
    this.parallelStage = 0
    this.stationarySteerTarget = null
    this.stationaryDesiredGear = null
    this.stationaryAdvanceAfter = false
    this.adjustTimer = 0
    this.adjustCountForWp = 0
    this.stallTimer = 0
    this.lastSteerCmd = 0
    this.lastProgressX = Number.NaN
    this.lastProgressZ = Number.NaN
    this.emergencyReactTimer = 0
    this.lastEmergencyPhase = 'idle'
    this.overrideStatusVi = ''
    this.overrideStatusEn = ''
  }

  private requestStationarySteer(targetSteer: number, gear: 'D' | 'R' | null = null, advanceAfter = false) {
    this.stationarySteerTarget = targetSteer
    this.stationaryDesiredGear = gear
    this.stationaryAdvanceAfter = advanceAfter
  }

  /** Maps logical Auto-Demo gear ('D'|'R'|'P') to the active B1 (auto) or B2 (manual R/N/1/2) gearbox! */
  private resolveGear(state: CarState, logical: 'D' | 'R' | 'P', wantGear2 = false): GearPosition {
    if (state.transmission !== 'B2') return logical
    if (logical === 'P') return 'N'
    if (logical === 'R') return 'R'
    return wantGear2 ? '2' : '1'
  }

  /**
   * Authentic B2 Manual Half-Clutch (50% "Nửa côn") manager for Auto-Demo:
   * - Uses 50% half-clutch whenever braking, stopping, waiting, shifting gears, or launching on the 12% hill
   *   so manual-mode Auto-Demo NEVER stalls the engine!
   * - Smoothly releases clutch to 0% once rolling cleanly in Gear 1 or Gear 2.
   */
  private syncManualClutch(dt: number, state: CarState, pos: Vector3, shifting: boolean) {
    if (state.transmission !== 'B2') {
      state.clutch = 0
      return
    }
    // Auto-restart if engine was off/stalled before entering Auto-Demo
    if (!state.engineRunning && state.ignition === 'OFF') {
      state.clutch = 0.50
      state.toggleEngine()
    }
    const absSpeed = Math.abs(state.speed)
    const onHillLaunch = pos.x > 53.5 && pos.x < 63.0 && pos.z < 10.2 && pos.z > -6.5 && state.speed < 1.35
    const inSpeedAccel = pos.x < -64.2 && pos.z > -18.0 && pos.z < 9.5 && state.gear === '2' && !shifting && state.brake <= 0.12
    const needHalfClutch =
      !inSpeedAccel && (
        shifting ||
        state.brake > 0.12 ||
        state.handbrake ||
        state.gear === 'N' ||
        absSpeed < 0.85 ||
        onHillLaunch
      )
    const target = needHalfClutch ? 0.50 : 0
    if (needHalfClutch && state.clutch < 0.35) {
      state.clutch = 0.35
    }
    // Release clutch briskly (3.2/s in Bài 9 Gear 2, 1.8/s elsewhere) so Gear 2 bites immediately with ZERO "ù ù" clutch slip!
    const rate = needHalfClutch ? 2.2 : (inSpeedAccel ? 3.5 : 1.8)
    const diff = target - state.clutch
    state.clutch = Math.abs(diff) <= rate * dt ? target : state.clutch + Math.sign(diff) * rate * dt
  }

  start(state: CarState) {
    this.active = true
    this.index = 0
    this.syncedStation = undefined
    this.syncedPos = undefined
    this.resetTransientState()
    this.mirrorDipRequested = false
    state.clutch = state.transmission === 'B2' ? 0.50 : 0
    state.steeringHoldMode = true
    state.handbrake = false
    state.setGear(this.resolveGear(state, 'D'))
    state.setCruiseIndicator(undefined)
  }

  /**
   * Aligns the Auto-Demo route pointer directly to the forward entry of a selected station (when user picks from dropdown).
   * Prevents the model from U-turning or driving backward to an earlier waypoint!
   */
  syncToStation(stationId: ExamStationId, spawnPos?: Vector3) {
    const idx = this.route.findIndex(w => w.stationEntry === stationId)
    if (idx >= 0) {
      this.index = idx
      this.syncedStation = stationId
      this.syncedPos = spawnPos ? { x: spawnPos.x, z: spawnPos.z } : undefined
      this.resetTransientState()
      this.mirrorDipRequested = false
    }
  }

  /** Starts Auto-Demo directly from the selected station moving forward cleanly through the rest of the course. */
  startFromStation(stationId: ExamStationId, state: CarState, spawnPos?: Vector3) {
    if (stationId === 'start') {
      this.start(state)
      return
    }
    this.active = true
    this.syncToStation(stationId, spawnPos)
    state.clutch = state.transmission === 'B2' ? 0.50 : 0
    state.steeringHoldMode = true
    state.handbrake = false
    const wp = this.route[this.index]
    const logical = wp?.gear === 'R' && !wp.verticalManeuver && !wp.parallelManeuver ? 'R' : 'D'
    state.setGear(this.resolveGear(state, logical))
    state.setCruiseIndicator(wp?.signal && wp.signal !== 'none' ? wp.signal : undefined)
  }

  /**
   * Resume Auto-Demo cleanly right from the car's current position & heading (without U-turning backwards!).
   * - If the user just selected a station and clicked "Tiếp MP", locks straight onto that station's forward entry.
   * - Otherwise scores ALL route waypoints by BOTH distance AND heading alignment, rejecting behind/opposite-direction waypoints!
   */
  resumeInPlace(pos: Vector3, state: CarState, yaw?: number) {
    // 1. If we were explicitly synced to a chosen station and the car is still right near that spawn, go straight forward!
    if (this.syncedStation) {
      const stillAtSpawn = !this.syncedPos || Math.hypot(pos.x - this.syncedPos.x, pos.z - this.syncedPos.z) < 4.5
      if (stillAtSpawn && this.index < this.route.length) {
        this.active = true
        this.resetTransientState()
        this.lastProgressX = pos.x
        this.lastProgressZ = pos.z
        state.clutch = state.transmission === 'B2' ? 0.50 : 0
        state.steeringHoldMode = true
        state.handbrake = false
        const wp = this.route[this.index]
        const logical = wp?.gear === 'R' && !wp.verticalManeuver && !wp.parallelManeuver ? 'R' : 'D'
        state.setGear(this.resolveGear(state, logical))
        return
      }
      this.syncedStation = undefined
      this.syncedPos = undefined
    }

    const hasYaw = typeof yaw === 'number' && Number.isFinite(yaw)
    const sinY = hasYaw ? Math.sin(yaw) : 0
    const cosY = hasYaw ? Math.cos(yaw) : 1

    // Always search the full route when the car may have teleported or driven far from previous index
    const currentWp = this.route[this.index]
    const farFromCurrent = !this.hasProgress || !currentWp || Math.hypot(currentWp.x - pos.x, currentWp.z - pos.z) > 12.0
    const searchStart = farFromCurrent ? 0 : Math.max(0, this.index - 2)
    const searchEnd = farFromCurrent ? this.route.length - 1 : Math.min(this.route.length - 1, this.index + 10)

    let bestIdx = this.index
    let bestScore = Number.POSITIVE_INFINITY

    for (let i = searchStart; i <= searchEnd; i++) {
      const wp = this.route[i]!
      if (wp.parkBay && Math.hypot(wp.x - pos.x, wp.z - pos.z) > 4.5) continue
      const dx = wp.x - pos.x
      const dz = wp.z - pos.z
      const d = Math.hypot(dx, dz)

      let score = d
      if (hasYaw) {
        const localFwd = dx * sinY + dz * cosY
        const prev = this.route[Math.max(0, i - 1)] ?? wp
        const next = this.route[Math.min(this.route.length - 1, i + 1)] ?? wp
        const segDx = next !== wp ? next.x - wp.x : wp.x - prev.x
        const segDz = next !== wp ? next.z - wp.z : wp.z - prev.z
        const segYaw = Math.hypot(segDx, segDz) > 0.1 ? Math.atan2(segDx, segDz) : yaw
        const headingDot = Math.cos(wrapAngle(segYaw - yaw))

        // Strongly penalize opposite-direction passes (e.g. Crossroads 5 crossed 3 ways!) and waypoints behind the car!
        if (headingDot < 0.25) score += 28.0 + (0.25 - headingDot) * 20.0
        else score += (1 - headingDot) * 6.5
        if (localFwd < -1.0 && d > 1.8) score += 16.0
      }

      if (score < bestScore) {
        bestScore = score
        bestIdx = i
      }
    }

    // If very close to a plain waypoint (or already slightly past it), step straight to the next waypoint ahead!
    const picked = this.route[bestIdx]
    if (picked && !picked.holdSec && !picked.parkBay && !picked.stopAndSteer && bestIdx + 1 < this.route.length) {
      const dx = picked.x - pos.x
      const dz = picked.z - pos.z
      const d = Math.hypot(dx, dz)
      const behind = hasYaw && (dx * sinY + dz * cosY) < 0.8
      if (d < 2.2 || (d < 5.0 && behind)) {
        bestIdx++
      }
    }

    this.index = bestIdx
    this.active = true
    this.resetTransientState()
    this.lastProgressX = pos.x
    this.lastProgressZ = pos.z
    state.clutch = state.transmission === 'B2' ? 0.50 : 0
    state.steeringHoldMode = true
    state.handbrake = false
    const wp = this.route[this.index]
    const logical = wp?.gear === 'R' && !wp.verticalManeuver && !wp.parallelManeuver ? 'R' : 'D'
    state.setGear(this.resolveGear(state, logical))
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

  stop(state: CarState, engageHandbrake = false) {
    if (!this.active) return
    this.active = false
    this.mirrorDipRequested = false
    this.overrideStatusVi = ''
    this.overrideStatusEn = ''
    this.adjustTimer = 0
    this.stationarySteerTarget = null
    this.stationaryDesiredGear = null
    this.stationaryAdvanceAfter = false
    state.driveDemand = 0
    state.brake = engageHandbrake ? 1 : 0
    state.steeringInput = 0
    if (engageHandbrake) {
      state.handbrake = true
    }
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
    const prevGear = state.gear
    this.stepCore(dt, pos, yaw, state, signalPhase, bayReading, emergencyPhase, waitingForTrafficAhead)
    this.syncManualClutch(dt, state, pos, state.gear !== prevGear)
  }

  private stepCore(
    dt: number,
    pos: Vector3,
    yaw: number,
    state: CarState,
    signalPhase: TrafficSignalPhase,
    bayReading?: BayHelperReading,
    emergencyPhase: EmergencyPhase = 'idle',
    waitingForTrafficAhead = false,
  ) {

    // 0. HUMAN-LIKE EMERGENCY STOP RESPONSE ("Tình huống khẩn cấp — phản ứng tự nhiên ~1.3s -> dừng hẳn & bật Hazard H -> chờ 10s Tút -> tắt sau ~1.1s!")
    if (emergencyPhase !== this.lastEmergencyPhase) {
      this.emergencyReactTimer = 0
      this.lastEmergencyPhase = emergencyPhase
    }
    if (emergencyPhase === 'alarm' || emergencyPhase === 'holding') {
      this.stallTimer = 0
      this.emergencyReactTimer += dt
      state.driveDemand = 0
      state.steeringInput = 0
      // Human reaction: ease off gas & start braking calmly (~0.6s), then toggle Hazard ON around ~1.35s (well inside 5s limit!)
      if (emergencyPhase === 'alarm' && this.emergencyReactTimer < 1.35) {
        state.brake = this.emergencyReactTimer > 0.45 ? 0.78 : 0.25
        this.overrideStatusVi = 'Mô Phỏng · ⚠️ Nghe còi khẩn cấp — đang rà phanh dừng xe...'
        this.overrideStatusEn = 'Auto Demo · ⚠️ Emergency siren — braking smoothly...'
        return
      }
      state.brake = 0.95
      if (!state.hazardLights) state.toggleHazards()
      this.overrideStatusVi = 'Mô Phỏng · ⚠️ Dừng khẩn cấp — đã bật Hazard (H), chờ 10s tiếng Tút!'
      this.overrideStatusEn = 'Auto Demo · ⚠️ Emergency Stop — Hazards ON, waiting 10s clear beep!'
      return
    }
    if (emergencyPhase === 'cleared' && state.hazardLights) {
      this.stallTimer = 0
      this.emergencyReactTimer += dt
      state.driveDemand = 0
      state.brake = 0.85
      if (this.emergencyReactTimer < 1.15) {
        this.overrideStatusVi = 'Mô Phỏng · Nghe tiếng Tút! Chuẩn bị tắt Hazard (H)...'
        this.overrideStatusEn = 'Auto Demo · Clear beep heard! Turning off Hazards...'
        return
      }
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
      state.setGear(this.resolveGear(state, 'P'))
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

    // 0c. STATIONARY STOP-THEN-STEER PHASE ("Dừng hẳn tại điểm canh -> đánh lái xong -> mới lăn bánh!")
    if (this.stationarySteerTarget !== null) {
      this.stallTimer = 0
      state.handbrake = false
      state.driveDemand = 0
      state.brake = 0.94
      const stopped = Math.abs(state.speed) < 0.08
      if (stopped) {
        if (this.stationaryDesiredGear) {
          const targetG = this.resolveGear(state, this.stationaryDesiredGear)
          if (state.gear !== targetG) state.setGear(targetG)
        }
        state.steeringInput = this.stationarySteerTarget
        this.lastSteerCmd = this.stationarySteerTarget
        if (Math.abs(state.steering - this.stationarySteerTarget) < 0.07) {
          const advanceAfter = this.stationaryAdvanceAfter
          this.stationarySteerTarget = null
          this.stationaryDesiredGear = null
          this.stationaryAdvanceAfter = false
          if (this.overrideStatusVi.includes('Dừng hẳn')) {
            this.overrideStatusVi = ''
            this.overrideStatusEn = ''
          }
          if (advanceAfter) {
            this.advance()
          }
          return
        }
      }
      this.overrideStatusVi = 'Mô Phỏng · Dừng hẳn & đánh lái chuẩn điểm canh...'
      this.overrideStatusEn = 'Auto Demo · Full stop & pre-steering on sightline...'
      return
    }

    // 1. ACTIVE HUMAN SELF-CORRECTION MANEUVER (2-beat pull-forward away from tight side then straighten!)
    if (this.adjustTimer > 0) {
      this.adjustTimer -= dt
      state.handbrake = false
      const adjTarget = this.resolveGear(state, this.adjustGear)
      if (state.gear !== adjTarget) {
        if (Math.abs(state.speed) > 0.08) {
          state.driveDemand = 0
          state.brake = 0.94
          return
        }
        state.setGear(adjTarget)
        this.requestStationarySteer(this.adjustSteer, this.adjustGear, false)
        return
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
          const nextWp = this.route[this.index + 1]
          this.advance()
          // When exiting a parallel bay, full-stop + shift D + crank full left (+1) BEFORE rolling out!
          if (nextWp?.parallelExit) {
            this.requestStationarySteer(1.0, 'D', false)
          }
        }
      }
      return
    } else {
      this.bayInsideHold = 0
    }

    // 3. HUMAN CLOSED-LOOP BAY SELF-CORRECTION ("Sửa hẹp trái / hẹp phải / lệch góc chuồng!")
    if (wp.parkBay && bayReading?.kind === wp.parkBay && this.adjustCountForWp < 4) {
      const finishedEntryArc = (!wp.parallelManeuver || this.parallelStage >= 3) && (!wp.verticalManeuver || this.verticalStage >= 2)
      const tightSide = (bayReading.leftCm < 2 || bayReading.rightCm < 2) && bayReading.distanceM < 2.6 && finishedEntryArc
      const crookedDeep = bayReading.angleErrorDeg > 10 && bayReading.distanceM < 2.0 && finishedEntryArc
      const backedTooFar = bayReading.backCm < 3 && !bayReading.fullyInside && finishedEntryArc

      if (tightSide || crookedDeep || backedTooFar) {
        this.adjustCountForWp++
        this.adjustGear = 'D'
        this.adjustTimer = 2.1
        if (bayReading.leftCm < bayReading.rightCm) {
          this.adjustSteer = -0.85
          this.overrideStatusVi = 'Mô Phỏng · Hẹp trái chuồng — dừng & đánh lái tiến sửa'
          this.overrideStatusEn = 'Auto Demo · Tight left — stopping to pre-steer & realign'
        } else {
          this.adjustSteer = 0.85
          this.overrideStatusVi = 'Mô Phỏng · Hẹp phải chuồng — dừng & đánh lái tiến sửa'
          this.overrideStatusEn = 'Auto Demo · Tight right — stopping to pre-steer & realign'
        }
        this.requestStationarySteer(this.adjustSteer, 'D', false)
        return
      }
    }

    // 4. CHECK ARRIVAL / HOLD CONDITION / STOP-AND-STEER SIGHTLINE POINT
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
            if (wp.stopAndSteer !== undefined) {
              this.requestStationarySteer(wp.stopAndSteer, 'D', true)
            } else {
              this.advance()
            }
          }
        }
        return
      }
      if (wp.stopAndSteer !== undefined) {
        this.requestStationarySteer(wp.stopAndSteer, 'D', true)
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

    // 6. GEAR SHIFTING SAFETY (come to full stop before switching R <-> Forward; shift 1 <-> 2 smoothly on the fly with 50% half-clutch in Bài 9!)
    state.handbrake = false
    const wantGear2 = desiredGear === 'D' && pos.x < -64.2 && pos.z > -18.0 && pos.z < 9.5
    const actualDesiredGear = this.resolveGear(state, desiredGear, wantGear2)
    if (state.gear !== actualDesiredGear) {
      const changingDirection = (state.gear === 'R') !== (actualDesiredGear === 'R')
      if (changingDirection && Math.abs(state.speed) > 0.12) {
        state.driveDemand = 0
        state.brake = 0.94
        return
      }
      if (state.transmission === 'B2' && state.clutch < 0.35) {
        state.clutch = 0.50
      }
      state.setGear(actualDesiredGear)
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
          this.overrideStatusVi = 'Mô Phỏng · Hẹp góc / chạm vỉa — dừng sửa lái'
          this.overrideStatusEn = 'Auto Demo · Tight corner — stopping to adjust'
          this.requestStationarySteer(this.adjustSteer, this.adjustGear, false)
          return
        } else {
          this.advance()
          return
        }
      }
    }

    // 8. STEERING CONTROLLER (Forward Pure-Pursuit / Calibrated Stop-Then-Steer Vertical & Parallel / Reverse Stanley)
    const sinY = Math.sin(yaw)
    const cosY = Math.cos(yaw)
    const localFwd = dx * sinY + dz * cosY
    const localLeft = dx * cosY - dz * sinY

    let steerCmd = 0
    if (wp.verticalManeuver) {
      // Exact 1-Shot Kinematic Vietnamese Vertical Parking into flipped Court 1 vertical-1 (-40.775, 26.0, yaw = +PI/2):
      // Stage 0 (D): Full RIGHT lock (-1) until 45° NE (|yawErrFromBay| <= 0.785) -> FULL STOP + shift R + crank FULL LEFT (+1)!
      // Stage 1 (R): Full LEFT lock (+1) -> clean uninterrupted arc straight West into bay -> FULL STOP + straighten (0)!
      // Stage 2 (R): Straighten & glide smoothly West (-X) over twin yellow rear sensor lines until "Tút-Tút!"
      const bayYaw = wp.alignYaw ?? Math.PI / 2
      const yawErrFromBay = wrapAngle(bayYaw - yaw)
      const facingEast = Math.sin(bayYaw) >= 0
      if (this.verticalStage === 0) {
        steerCmd = -1
        const hitFarWall = facingEast ? pos.x >= -32.8 : pos.x <= -40.2
        if (Math.abs(yawErrFromBay) <= 0.785 || hitFarWall) {
          this.verticalStage = 1
          this.requestStationarySteer(1.0, 'R', false)
          return
        }
      } else if (this.verticalStage === 1) {
        const tightLeftCorner = facingEast
          ? (pos.z < 25.58 && pos.x < -37.2 && pos.x > -38.8 && Math.abs(yawErrFromBay) > 0.20)
          : (pos.z > 33.42 && pos.x > -35.8 && pos.x < -34.2 && Math.abs(yawErrFromBay) > 0.20)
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
          this.requestStationarySteer(0, 'R', false)
          return
        }
      } else {
        const latErr = pos.z - wp.z
        const latSign = facingEast ? 1 : -1
        steerCmd = Math.max(-0.55, Math.min(0.55, latSign * latErr * 0.75 - yawErrFromBay * 1.95))
      }
    } else if (wp.parallelManeuver) {
      // Exact Textbook Vietnamese Parallel Parking into flush parallel-1 (cx = +16.0, cz = +32.0, yaw = PI):
      // Every stage transition comes to a FULL STOP & turns steering wheel cleanly before rolling!
      const yawFromNorth = wrapAngle(yaw - Math.PI)
      if (this.parallelStage === 0) {
        steerCmd = 1
        if (yawFromNorth >= 0.64) {
          this.parallelStage = 1
          this.requestStationarySteer(0, 'R', false)
          return
        }
      } else if (this.parallelStage === 1) {
        steerCmd = 0
        if (pos.x >= 14.62) {
          this.parallelStage = 2
          this.requestStationarySteer(1.0, 'R', false)
          return
        }
      } else if (this.parallelStage === 2) {
        steerCmd = 1
        if (yawFromNorth <= 0.05) {
          this.parallelStage = 3
          this.requestStationarySteer(0, 'R', false)
          return
        }
      } else {
        const latErr = pos.x - wp.x
        steerCmd = Math.max(-0.55, Math.min(0.55, -latErr * 0.72 + yawFromNorth * 1.55))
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

    // 9. SPEED CONTROLLER (Brisk on long straights, early decisive slowdown into stops & stop-and-steer sightline points!)
    let targetKmh = wp.speedKmh
    if ((wp.holdSec || wp.stopAndSteer !== undefined) && dist < 9.5) {
      targetKmh = Math.min(targetKmh, Math.max(2.6, dist * 1.35))
    }
    if (Math.abs(steerCmd) > 0.65 && desiredGear === 'D') {
      targetKmh = Math.min(targetKmh, 6.2)
    }

    const dirSign = desiredGear === 'R' ? -1 : 1
    const signedKmh = state.speed * dirSign * 3.6
    const errKmh = targetKmh - signedKmh

    if (errKmh > 0.35) {
      state.brake = 0
      // Confident throttle on 12% hill climb, Bài 9 Gear 2 speed burst, and crisp straight-road cruising!
      const climbingHill = desiredGear === 'D' && pos.x > 53.5 && pos.x < 63.0 && pos.z < 10.2 && pos.z > -6.5
      const speedBurst = desiredGear === 'D' && pos.x < -64.2 && pos.z > -18.0 && pos.z < 9.5
      state.driveDemand = climbingHill
        ? Math.min(1, Math.max(0.75, errKmh / 6))
        : speedBurst
          ? Math.min(1, Math.max(0.85, errKmh / 5))
          : Math.min(1, Math.max(0.18, errKmh / 6.5))
    } else if (errKmh < -0.45) {
      state.driveDemand = 0
      state.brake = Math.min(0.92, (-errKmh - 0.15) / 5.5)
    } else {
      state.driveDemand = 0
      state.brake = 0
    }
  }

  private advance() {
    this.index++
    this.syncedStation = undefined
    this.syncedPos = undefined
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
