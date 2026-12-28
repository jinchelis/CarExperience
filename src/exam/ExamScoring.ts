import type { Vector3 } from 'three'
import type { CarState } from '../car/CarState.ts'
import {
  baySensorSegments2D,
  distPointToSegment2D,
  examEmergencySpots,
  examSequenceTriggerZones,
  examStations,
  hatchedNoEntryZone2D,
  isInSpeedChangeZone,
  isWheelOnGrassIsland2D,
  projectFourWheels2D,
  S_CURVE_BLOCK,
  sCurveSensorSegments2D,
  solidYellowDividerSegments2D,
  zTurnSensorSegments2D,
  type BayHelperReading,
  type EmergencySpotId,
  type ExamStationId,
} from '../world/ExamCourseData.ts'
import type { TrafficSignalPhase } from '../world/ExamGrounds.ts'
import type { ExamVoiceOutput } from './ExamVoice.ts'

export type ExamRunStatus = 'idle' | 'running' | 'passed' | 'failed'
export type EmergencyPhase = 'idle' | 'alarm' | 'holding' | 'cleared' | 'done'

export interface ExamDeduction {
  timeSec: number
  points: number
  station: ExamStationId
  reasonVi: string
  reasonEn: string
}

export interface ExamSnapshot {
  status: ExamRunStatus
  score: number
  elapsedSec: number
  stationElapsedSec: number
  maxSec: number
  currentStation: ExamStationId
  completedCount: number
  deductions: readonly ExamDeduction[]
  lastEventVi: string
  lastEventEn: string
  failReasonVi: string
  failReasonEn: string
  emergencyPhase: EmergencyPhase
  emergencyCountdown: number
  /** True when approaching the active D emergency spot (authentic ECOTEK dashboard D-lamp pre-blink!). */
  emergencyWarn: boolean
  waitingForTraffic: boolean
}

const PASS_THRESHOLD = 80
const MAX_EXAM_SECONDS = 18 * 60
// Exact Corolla E180 upright exam driver shoulder/eye center (aligned with cockpitEye z=+0.10 & B-pillar z=-0.10 -> 0.00!)
const CAR_BPILLAR_OFFSET = 0.00
const CAR_HALF_TRACK = 0.74

interface RedLightGate {
  id: string
  axis: 'x' | 'z'
  linePos: number
  dir: 1 | -1
  minPerp: number
  maxPerp: number
}

const redLightGates: readonly RedLightGate[] = [
  { id: 'stop-int-s', axis: 'z', linePos: 7.8, dir: -1, minPerp: -4.2, maxPerp: 4.2 },
  { id: 'stop-int-n', axis: 'z', linePos: -3.8, dir: 1, minPerp: -4.2, maxPerp: 4.2 },
  { id: 'stop-int-e', axis: 'x', linePos: 5.8, dir: -1, minPerp: -2.2, maxPerp: 6.2 },
  { id: 'stop-int-w', axis: 'x', linePos: -5.8, dir: 1, minPerp: -2.2, maxPerp: 6.2 },
  // Bài 10B exit traffic light (aligned with rightward-shifted lane x = +12.2!)
  { id: 'stop-parallel-exit', axis: 'z', linePos: 9.8, dir: -1, minPerp: 7.5, maxPerp: 16.8 },
]

/**
 * Official 100-Point Vietnam B1/B2 Practical Exam Scoring Engine (Image 1 & Image 2 layout).
 * Checks exact B-pillar alignment on yellow stop lines, Bài 4B đôi đũa wheel-track rails,
 * Bài 5 & 10B traffic signals, Bài 6B 180° S-curve, Bài 7B & 10B parking bays, Bài 8 railway,
 * Bài 9 speed change, and Bài 11 finish signal.
 */
const STATION_ORDER: readonly ExamStationId[] = [
  'start',
  'pedestrian',
  'hill-start',
  'wheel-track-z',
  'intersection',
  's-curve',
  'vertical-parking',
  'rail-crossing',
  'speed-change',
  'parallel-parking',
  'finish',
]

export class ExamScoring {
  status: ExamRunStatus = 'idle'
  score = 100
  elapsedSec = 0
  stationElapsedSec = 0
  readonly maxSec = MAX_EXAM_SECONDS
  currentStation: ExamStationId = 'start'
  readonly completed = new Set<ExamStationId>()
  readonly deductions: ExamDeduction[] = []
  lastEventVi = 'Bấm "Thi Thật" hoặc "Mô Phỏng" để chấm điểm 100/100'
  lastEventEn = 'Click "Start Exam" or "Auto Demo" for 100-point scoring'
  failReasonVi = ''
  failReasonEn = ''

  private readonly voice?: ExamVoiceOutput
  private readonly wheels2D = new Float64Array(8)
  private readonly sensorCooldown = new Map<string, number>()
  private lastStallCount = -1
  /** Forward/back driver seat eye offset (local +Z meters from car center) so adjusting "Chỉnh ghế" keeps shoulder/eye sightline centered at 0 cm! */
  seatOffsetZ = 0

  private prevX = Number.NaN
  private prevZ = Number.NaN
  private startLinedUp = true
  private startLineupHold = 0
  private idleLineupHold = 0
  private startElapsedSec = 0
  private start20sPenalized = false
  private startSignalCancelChecked = false
  private pedStopHold = 0
  private hillMinZ = 100 // Heading -Z uphill: smaller Z = further uphill!
  private hillStopHold = 0
  private hillStopped = false
  private hillDepartElapsedSec = 0
  private wheelTrackEntered = false
  private wheelTrackPenalized = false
  private sCurveEntered = false
  private verticalEntered = false
  private verticalElapsedSec = 0
  private verticalTimePenalties = 0
  private verticalBayHold = 0
  private postBayLeftSignalChecked = false
  private parallelEntered = false
  private parallelElapsedSec = 0
  private parallelTimePenalties = 0
  private parallelBayHold = 0
  private postParallelIntersectionAnnounced = false
  private postParallelSignalCleared = false
  private railStopHold = 0
  private speedZoneEntered = false
  private speedZonePeakKmh = 0
  private overspeedSec = 0
  private redLightCount = 0
  private readonly redLightCooldown = new Map<string, number>()

  // Authentic Vietnam Emergency Stop ("Điểm D — Tình huống khẩn cấp — bật đèn Hazard H") state machine
  // Randomly picks 1 of the 4 official D spots (D1..D4) per exam run just like real chip cars!
  activeEmergencySpotId: EmergencySpotId = 'D2'
  emergencyPhase: EmergencyPhase = 'idle'
  emergencyTimer = 0
  emergencyWarn = false
  waitingForTraffic = false

  constructor(voice?: ExamVoiceOutput) {
    this.voice = voice
  }

  private pickRandomEmergencySpot(candidates: readonly EmergencySpotId[] = examEmergencySpots.map(s => s.id)): EmergencySpotId {
    if (candidates.length === 0) return 'D2'
    return candidates[Math.floor(Math.random() * candidates.length)]!
  }

  setEmergencySpot(spotId: EmergencySpotId) {
    this.activeEmergencySpotId = spotId
  }

  startExam(waitForLineup = false, forcedEmergencySpot?: EmergencySpotId) {
    this.resetInternal()
    if (forcedEmergencySpot) this.activeEmergencySpotId = forcedEmergencySpot
    this.status = 'running'
    this.currentStation = 'start'
    this.startLinedUp = !waitForLineup
    if (waitForLineup) {
      this.lastEventVi = 'Đưa xe tới trước vạch XUẤT PHÁT, dừng thẳng xe để nghe loa "Bắt đầu thi!"'
      this.lastEventEn = 'Pull up before START and stop straight to hear "Exam begins!"'
      this.voice?.announceWelcome?.()
    } else {
      this.lastEventVi = 'Bắt đầu thi! Bật xi-nhan trái (Q) qua vạch XUẤT PHÁT'
      this.lastEventEn = 'Exam started! Turn on left signal (Q) across START'
      this.voice?.announceStart()
    }
  }

  /**
   * Starts a scored practice/demo run directly from a chosen station (marking prior stations as pre-completed
   * so jumping to e.g. Bài 5 or Bài 7 never triggers a false "wrong exam sequence" Game Over!).
   */
  startFromStation(stationId: ExamStationId) {
    if (stationId === 'start') {
      this.startExam()
      return
    }
    this.resetInternal()
    this.status = 'running'
    this.syncToStation(stationId)
    const st = examStations.find(s => s.id === stationId)
    const nameVi = st?.nameVi ?? stationId
    const nameEn = st?.nameEn ?? stationId
    this.lastEventVi = `Bắt đầu từ ${nameVi} — tiếp tục chạy thẳng về đích!`
    this.lastEventEn = `Started from ${nameEn} — continue forward!`
  }

  /**
   * Synchronizes prerequisite station completion when the user intentionally teleports via the station dropdown
   * during an active run, preventing false "Đi sai trình tự bài thi" direct-fail errors.
   */
  syncToStation(stationId: ExamStationId) {
    const idx = STATION_ORDER.indexOf(stationId)
    if (idx < 0) return
    this.completed.clear()
    for (let i = 0; i < idx; i++) {
      this.completed.add(STATION_ORDER[i]!)
    }
    this.currentStation = stationId
    this.stationElapsedSec = 0
    this.prevX = Number.NaN
    this.prevZ = Number.NaN
    this.hillMinZ = 100
    this.hillStopped = false
    this.hillStopHold = 0
    this.hillDepartElapsedSec = 0
    this.wheelTrackEntered = false
    this.wheelTrackPenalized = false
    this.sCurveEntered = false
    this.verticalEntered = false
    this.verticalElapsedSec = 0
    this.verticalTimePenalties = 0
    this.verticalBayHold = 0
    this.postBayLeftSignalChecked = idx >= STATION_ORDER.indexOf('rail-crossing')
    this.parallelEntered = false
    this.parallelElapsedSec = 0
    this.parallelTimePenalties = 0
    this.parallelBayHold = 0
    this.postParallelIntersectionAnnounced = idx >= STATION_ORDER.indexOf('finish')
    this.postParallelSignalCleared = idx >= STATION_ORDER.indexOf('finish')
    this.railStopHold = 0
    this.speedZoneEntered = false
    this.speedZonePeakKmh = 0
    this.overspeedSec = 0
    // Pick an upcoming D emergency spot (D1..D3) that still lies ahead of the selected station!
    const upcomingSpots: EmergencySpotId[] = []
    if (idx <= STATION_ORDER.indexOf('intersection')) upcomingSpots.push('D1')
    if (idx <= STATION_ORDER.indexOf('vertical-parking')) upcomingSpots.push('D2')
    if (idx <= STATION_ORDER.indexOf('rail-crossing')) upcomingSpots.push('D3')
    if (upcomingSpots.length === 0) {
      this.emergencyPhase = 'done'
    } else {
      this.activeEmergencySpotId = this.pickRandomEmergencySpot(upcomingSpots)
      this.emergencyPhase = 'idle'
      this.emergencyTimer = 0
    }
  }

  resetToPractice() {
    this.resetInternal()
    this.status = 'idle'
    this.lastEventVi = 'Chế độ tập tự do · Bấm "Thi Thật" để chấm điểm'
    this.lastEventEn = 'Free practice · Click "Start Exam" for scoring'
    this.voice?.stop()
  }

  private resetInternal() {
    this.score = 100
    this.elapsedSec = 0
    this.stationElapsedSec = 0
    this.currentStation = 'start'
    this.completed.clear()
    this.deductions.length = 0
    this.failReasonVi = ''
    this.failReasonEn = ''
    this.sensorCooldown.clear()
    this.prevX = Number.NaN
    this.prevZ = Number.NaN
    this.startLinedUp = true
    this.startLineupHold = 0
    this.idleLineupHold = 0
    this.startElapsedSec = 0
    this.start20sPenalized = false
    this.startSignalCancelChecked = false
    this.pedStopHold = 0
    this.hillMinZ = 100
    this.hillStopHold = 0
    this.hillStopped = false
    this.hillDepartElapsedSec = 0
    this.wheelTrackEntered = false
    this.wheelTrackPenalized = false
    this.sCurveEntered = false
    this.verticalEntered = false
    this.verticalElapsedSec = 0
    this.verticalTimePenalties = 0
    this.verticalBayHold = 0
    this.postBayLeftSignalChecked = false
    this.parallelEntered = false
    this.parallelElapsedSec = 0
    this.parallelTimePenalties = 0
    this.parallelBayHold = 0
    this.postParallelIntersectionAnnounced = false
    this.postParallelSignalCleared = false
    this.railStopHold = 0
    this.speedZoneEntered = false
    this.speedZonePeakKmh = 0
    this.overspeedSec = 0
    this.redLightCount = 0
    this.redLightCooldown.clear()
    this.activeEmergencySpotId = this.pickRandomEmergencySpot()
    this.emergencyPhase = 'idle'
    this.emergencyTimer = 0
    this.emergencyWarn = false
    this.waitingForTraffic = false
    this.lastStallCount = -1
  }

  getSnapshot(): ExamSnapshot {
    const emergencyCountdown =
      this.emergencyPhase === 'alarm' ? Math.max(0, 5.0 - this.emergencyTimer) :
      this.emergencyPhase === 'holding' ? Math.max(0, 10.0 - this.emergencyTimer) :
      this.emergencyPhase === 'cleared' ? Math.max(0, 5.0 - this.emergencyTimer) : 0
    return {
      status: this.status,
      score: this.score,
      elapsedSec: this.elapsedSec,
      stationElapsedSec: this.stationElapsedSec,
      maxSec: this.maxSec,
      currentStation: this.currentStation,
      completedCount: this.completed.size,
      deductions: this.deductions,
      lastEventVi: this.lastEventVi,
      lastEventEn: this.lastEventEn,
      failReasonVi: this.failReasonVi,
      failReasonEn: this.failReasonEn,
      emergencyPhase: this.emergencyPhase,
      emergencyCountdown,
      emergencyWarn: this.emergencyWarn,
      waitingForTraffic: this.waitingForTraffic,
    }
  }

  private deduct(points: number, station: ExamStationId, reasonVi: string, reasonEn: string, immediateFail = false) {
    if (this.status !== 'running') return
    // Authentic QCVN disqualification: immediate-fail violations drop score straight to 0/100 (truất quyền thi)!
    const actualDeduct = immediateFail ? this.score : points
    this.score = immediateFail ? 0 : Math.max(0, this.score - points)
    this.deductions.push({ timeSec: this.elapsedSec, points: actualDeduct, station, reasonVi, reasonEn })
    this.lastEventVi = immediateFail ? `LOẠI TRỰC TIẾP (0đ): ${reasonVi}` : `-${points}đ: ${reasonVi}`
    this.lastEventEn = immediateFail ? `DISQUALIFIED (0 pts): ${reasonEn}` : `-${points}pts: ${reasonEn}`
    if (immediateFail || this.score < PASS_THRESHOLD) {
      this.status = 'failed'
      this.failReasonVi = immediateFail ? reasonVi : `Điểm dưới ${PASS_THRESHOLD}/100 (${reasonVi})`
      this.failReasonEn = immediateFail ? reasonEn : `Score below ${PASS_THRESHOLD}/100 (${reasonEn})`
      this.voice?.announceDeduction(actualDeduct, reasonVi, reasonEn)
      this.voice?.announceResult(false, this.score)
    } else {
      this.voice?.announceDeduction(points, reasonVi, reasonEn)
    }
  }

  /** Lightweight 2D XZ check whether any of the 4 projected wheels touches a sensor line segment (repeats -5 pts every 5s if not fixed!). */
  private checkSensorLines2D(
    key: string,
    station: ExamStationId,
    segments: readonly (readonly [number, number, number, number])[],
    thresholdM: number,
    reasonVi: string,
    reasonEn: string,
  ) {
    const last = this.sensorCooldown.get(key) ?? -999
    if (this.elapsedSec - last < 5.0) return
    for (let w = 0; w < 4; w++) {
      const wx = this.wheels2D[w * 2]!
      const wz = this.wheels2D[w * 2 + 1]!
      for (const [ax, az, bx, bz] of segments) {
        if (distPointToSegment2D(wx, wz, ax, az, bx, bz) < thresholdM) {
          this.sensorCooldown.set(key, this.elapsedSec)
          this.deduct(5, station, reasonVi, reasonEn)
          return
        }
      }
    }
  }

  private completeStation(done: ExamStationId, next?: ExamStationId, eventVi?: string, eventEn?: string) {
    if (this.status !== 'running' || this.completed.has(done)) return
    this.completed.add(done)
    if (next) {
      this.currentStation = next
      this.stationElapsedSec = 0
      if (eventVi) this.lastEventVi = eventVi
      if (eventEn) this.lastEventEn = eventEn
      this.voice?.announceStation(next)
    }
  }

  private isStoppedStraightBeforeStart(x: number, z: number, yaw: number, absSpeed: number): boolean {
    if (absSpeed >= 0.22) return false
    if (x < 57.2 || x > 62.2 || z < 36.8 || z > 41.8) return false
    let err = yaw - Math.PI
    while (err > Math.PI) err -= Math.PI * 2
    while (err < -Math.PI) err += Math.PI * 2
    return Math.abs(err) <= 0.22
  }

  update(
    dt: number,
    pos: Vector3,
    yaw: number,
    state: CarState,
    signalPhase: TrafficSignalPhase,
    bayReading?: BayHelperReading,
    waitingForTrafficAhead = false,
  ) {
    if (!Number.isFinite(dt) || dt <= 0) return

    const absSpeed = Math.abs(state.speed)

    // Authentic driving-school trigger: in Free Practice or after parking from a passed run,
    // pulling up & stopping straight before the START line automatically triggers "Bắt đầu thi!"
    if (this.status === 'idle' || this.status === 'passed') {
      if (this.isStoppedStraightBeforeStart(pos.x, pos.z, yaw, absSpeed)) {
        this.idleLineupHold += dt
        if (this.idleLineupHold >= 0.55) {
          this.startExam(false)
        }
      } else {
        this.idleLineupHold = 0
      }
      return
    }
    if (this.status !== 'running') return

    // If waiting for candidate to pull up straight before START line, pause exam timers until lined up!
    if (!this.startLinedUp && !this.completed.has('start')) {
      if (this.isStoppedStraightBeforeStart(pos.x, pos.z, yaw, absSpeed)) {
        this.startLineupHold += dt
        if (this.startLineupHold >= 0.40) {
          this.startLinedUp = true
          this.startLineupHold = 0
          this.lastEventVi = 'BẮT ĐẦU THI! Bật xi-nhan trái (Q) qua vạch XUẤT PHÁT'
          this.lastEventEn = 'EXAM BEGINS! Turn on left signal (Q) across START'
          this.voice?.announceStart()
        }
      } else {
        this.startLineupHold = 0
        // If candidate drove right across START without stopping first, unlock scoring cleanly
        if (pos.x > 53.5 && pos.x < 63.5 && pos.z <= 35.5) {
          this.startLinedUp = true
        } else {
          this.prevX = pos.x
          this.prevZ = pos.z
          return
        }
      }
      if (!this.startLinedUp) {
        this.prevX = pos.x
        this.prevZ = pos.z
        return
      }
    }
    // Authentic exam rule: pause exam clock while queued behind another candidate finishing a station!
    this.waitingForTraffic = waitingForTrafficAhead && absSpeed < 0.35 && this.emergencyPhase !== 'alarm' && this.emergencyPhase !== 'holding'
    if (!this.waitingForTraffic) {
      this.elapsedSec += dt
      this.stationElapsedSec += dt
    }
    if (this.elapsedSec >= this.maxSec) {
      this.status = 'failed'
      this.failReasonVi = 'Hết thời gian 18 phút'
      this.failReasonEn = '18-minute time limit exceeded'
      this.lastEventVi = 'Hết thời gian 18 phút — Thi trượt'
      this.lastEventEn = '18-minute time limit exceeded — Failed'
      this.voice?.announceResult(false, this.score)
      return
    }

    const x = pos.x
    const z = pos.z
    const speedKmh = absSpeed * 3.6
    const hasPrev = Number.isFinite(this.prevX) && Number.isFinite(this.prevZ)
    const activeDt = this.waitingForTraffic ? 0 : dt

    // Project all 4 wheel contact points onto 2D XZ plane (zero allocations!) for fast curb-mount & "ống hơi" sensor checks!
    projectFourWheels2D(x, z, yaw, this.wheels2D)

    // DIRECT-FAIL A: Leo vỉa hè (2D wheel inside curbed grass island OR chassis climbing curb outside Bài 3 Hill ramp!)
    const onHillRamp = x >= 52.5 && x <= 63.5 && z >= -32.0 && z <= 12.0
    let mountedCurb = !onHillRamp && pos.y > 0.34
    if (!mountedCurb) {
      for (let w = 0; w < 4; w++) {
        if (isWheelOnGrassIsland2D(this.wheels2D[w * 2]!, this.wheels2D[w * 2 + 1]!, 0.25)) {
          mountedCurb = true
          break
        }
      }
    }
    if (mountedCurb) {
      this.deduct(25, this.currentStation, 'Bánh xe leo lên vỉa hè — Thi trượt trực tiếp', 'Wheel mounted curb — Immediate Fail', true)
      this.prevX = x
      this.prevZ = z
      return
    }

    // DIRECT-FAIL B: Đi sai trình tự bài thi (entered exclusive Trigger Zone of a later station before completing prerequisite!)
    for (const tz of examSequenceTriggerZones) {
      if (x >= tz.minX && x <= tz.maxX && z >= tz.minZ && z <= tz.maxZ) {
        if (!this.completed.has(tz.requires) && !this.completed.has(tz.station)) {
          this.deduct(
            25,
            tz.station,
            `Đi sai trình tự bài thi: vào ${tz.labelVi} khi chưa hoàn thành ${tz.reqVi}`,
            `Wrong exam sequence: entered ${tz.labelEn} before completing ${tz.reqEn}`,
            true,
          )
          this.prevX = x
          this.prevZ = z
          return
        }
      }
    }

    // QCVN Solid Yellow Lane Divider / Perimeter Line Sensor (-5 pts on touch, repeats every 5s if not corrected!)
    this.checkSensorLines2D(
      'solid-yellow-line',
      this.currentStation,
      solidYellowDividerSegments2D,
      0.16,
      'Bánh xe cán vạch vàng nét liền phân làn',
      'Wheel crossed solid yellow divider line',
    )
    // QCVN 4.2 Hatched No-Entry Island between Bài 10B & Bài 11 (-5 pts on touch, repeats every 5s; driving past into Bài 11 triggers wrong-sequence FAIL!)
    {
      let wheelInHatch = false
      for (let w = 0; w < 4; w++) {
        const wx = this.wheels2D[w * 2]!
        const wz = this.wheels2D[w * 2 + 1]!
        if (
          wx >= hatchedNoEntryZone2D.minX &&
          wx <= hatchedNoEntryZone2D.maxX &&
          wz >= hatchedNoEntryZone2D.minZ &&
          wz <= hatchedNoEntryZone2D.maxZ
        ) {
          wheelInHatch = true
          break
        }
      }
      if (wheelInHatch) {
        const lastPen = this.sensorCooldown.get('hatched-no-entry') ?? -999
        if (this.elapsedSec - lastPen >= 5.0) {
          this.sensorCooldown.set('hatched-no-entry', this.elapsedSec)
          this.deduct(5, this.currentStation, 'Bánh xe đè vạch chéo kênh hóa dòng xe (vùng cấm đi vào)', 'Wheel entered hatched no-entry island')
        }
      }
    }
    if (this.status !== 'running') {
      this.prevX = x
      this.prevZ = z
      return
    }

    // 0. Official 3 Vietnam Emergency-Stop Spots ("3 Điểm D1–D3 · Tình huống khẩn cấp — Hazard H"):
    // Randomly fires AT MOST ONCE per exam run; red D lamp pre-blinks ~7s ahead (<=26m), NO countdown seconds shown!
    this.emergencyWarn = false
    if (this.emergencyPhase === 'idle') {
      const spot = examEmergencySpots.find(s => s.id === this.activeEmergencySpotId)
      if (spot && this.completed.has(spot.requires)) {
        const distToSpot = Math.hypot(x - spot.x, z - spot.z)
        if (distToSpot <= 26.0) {
          this.emergencyWarn = true
        }
        if (x >= spot.minX && x <= spot.maxX && z >= spot.minZ && z <= spot.maxZ) {
          this.emergencyPhase = 'alarm'
          this.emergencyTimer = 0
          this.emergencyWarn = false
          this.lastEventVi = `⚠️ TÌNH HUỐNG KHẨN CẤP! Dừng xe & bật đèn Hazard (H)!`
          this.lastEventEn = `⚠️ EMERGENCY STOP! Brake & activate Hazards (H)!`
          this.voice?.playEmergencySiren?.()
        }
      }
    } else if (this.emergencyPhase === 'alarm') {
      this.emergencyTimer += dt
      if (absSpeed < 0.25 && state.hazardLights) {
        this.emergencyPhase = 'holding'
        this.emergencyTimer = 0
        this.lastEventVi = 'Đã dừng khẩn cấp & bật Hazard! Giữ nguyên chờ tiếng "Tút!"...'
        this.lastEventEn = 'Emergency stop active! Hold Hazards until clear beep...'
      } else if (this.emergencyTimer >= 5.0) {
        this.emergencyPhase = 'done'
        this.deduct(10, this.currentStation, 'Không dừng khẩn cấp / không bật đèn Hazard (H) kịp thời', 'Failed emergency stop / hazard lights in time')
      }
    } else if (this.emergencyPhase === 'holding') {
      this.emergencyTimer += dt
      if (!state.hazardLights || absSpeed > 0.50) {
        this.emergencyPhase = 'done'
        this.deduct(10, this.currentStation, 'Tắt đèn khẩn cấp hoặc di chuyển trước khi có tiếng Tút!', 'Cancelled hazards or moved before clear beep!')
      } else if (this.emergencyTimer >= 10.0) {
        this.emergencyPhase = 'cleared'
        this.emergencyTimer = 0
        this.lastEventVi = 'TÚT! Hết khẩn cấp — Tắt đèn Hazard (H) rồi đi tiếp!'
        this.lastEventEn = 'CLEAR BEEP! Turn OFF Hazards (H) and proceed!'
        this.voice?.playEmergencyClearBeep?.()
      }
    } else if (this.emergencyPhase === 'cleared') {
      this.emergencyTimer += dt
      if (!state.hazardLights) {
        this.emergencyPhase = 'done'
        this.lastEventVi = `Hoàn thành Dừng khẩn cấp! Tiếp tục bài thi`
        this.lastEventEn = `Emergency Stop passed! Continue course`
        this.voice?.playPassChime()
      } else if (this.emergencyTimer >= 5.0) {
        this.emergencyPhase = 'done'
        this.deduct(10, this.currentStation, 'Phản ứng chậm — chưa tắt đèn Hazard (H) sau tiếng Tút', 'Slow reaction — did not turn off Hazards after clear beep')
      }
    }

    // Manual (Hạng B) engine stall penalty (-5 pts per stall: stopping without clutch or dumping clutch to 0% on hill!)
    if (this.lastStallCount < 0) {
      this.lastStallCount = state.stallCount
    } else if (state.stallCount > this.lastStallCount) {
      this.lastStallCount = state.stallCount
      this.deduct(
        5,
        this.currentStation,
        'Để xe bị chết máy (đạp côn khi dừng · rà nửa côn 50% lên dốc · bấm E đề lại)',
        'Engine stalled (press clutch to stop, use 50% half-clutch on hill, press E to restart)',
      )
      if (this.status !== 'running') {
        this.prevX = x
        this.prevZ = z
        return
      }
    }

    // 0b. QCVN Overspeed Rule (> 24 km/h outside Bài 9 Speed Change):
    // Every 3.0s continuously above 24 km/h deducts 1 point; brief 1–2s dips back <= 24 km/h reset timer with 0 penalty;
    // falling below 80/100 (e.g. >1 min overspeed = -21 pts) triggers automatic FAIL & stop exam!
    if (!isInSpeedChangeZone(x, z) && speedKmh > 24.0) {
      this.overspeedSec += activeDt
      while (this.overspeedSec >= 3.0 && this.status === 'running') {
        this.overspeedSec -= 3.0
        this.deduct(1, this.currentStation, 'Chạy quá tốc độ 24 km/h (mỗi 3 giây -1đ)', 'Exceeded 24 km/h speed limit (-1 pt per 3s)')
      }
      if (this.status !== 'running') {
        this.prevX = x
        this.prevZ = z
        return
      }
    } else {
      this.overspeedSec = 0
    }

    // 1. Bài 1 — Xuất phát (East straight x ∈ [53.5, 63.5], heading -Z across z = +36.0)
    //    QCVN time limits: > 20s -> -5pts; > 30s -> immediate FAIL (Game Over)!
    if (!this.completed.has('start')) {
      this.startElapsedSec += activeDt
      this.stationElapsedSec = this.startElapsedSec
      if (!this.start20sPenalized && this.startElapsedSec > 20) {
        this.start20sPenalized = true
        this.deduct(5, 'start', 'Quá 20 giây chưa qua vạch xuất phát', 'Exceeded 20s at Start line')
      }
      if (this.startElapsedSec > 30) {
        this.deduct(25, 'start', 'Quá 30 giây không xuất phát — Thi trượt', 'Exceeded 30s at Start line — Failed', true)
        this.prevX = x
        this.prevZ = z
        return
      }
      if (x > 53.5 && x < 63.5 && z <= 35.5 && (!hasPrev || this.prevZ > 35.5 || z > 32.0)) {
        if (!state.leftIndicator) {
          this.deduct(5, 'start', 'Không bật xi-nhan trái khi xuất phát', 'No left turn signal at Start')
        }
        if (this.status === 'running') {
          this.completeStation('start', 'pedestrian', 'Qua vạch xuất phát! Tắt xi-nhan trái & tiến tới Bài 2', 'Cleared Start! Cancel left signal & approach Pedestrian')
        }
      }
    } else if (!this.startSignalCancelChecked && x > 53.5 && x < 63.5 && z <= 26.0 && z > 18.0) {
      // QCVN Start Rule: must cancel left indicator within ~10m after crossing Start line!
      this.startSignalCancelChecked = true
      if (state.leftIndicator) {
        this.deduct(5, 'start', 'Không tắt xi-nhan trái sau khi qua vạch xuất phát', 'Did not cancel left signal after Start line')
      }
    }

    // 2. Bài 2 — Nhường người đi bộ (East straight heading -Z, YELLOW B-pillar line z = +22.0, strict QCVN ±50 cm!)
    if (!this.completed.has('pedestrian') && x > 53.5 && x < 63.5) {
      if (z > 19.0 && z < 26.0 && absSpeed < 0.20) {
        this.pedStopHold += dt
        if (this.pedStopHold >= 0.25) {
          const bPillarZ = z - (CAR_BPILLAR_OFFSET + this.seatOffsetZ)
          const overshoot = 22.0 - bPillarZ // positive if passed past +22.0 toward -Z
          const errCm = Math.round(overshoot * 100)
          const errSign = errCm >= 0 ? `+${errCm}` : `${errCm}`
          if (overshoot < -0.50) {
            this.deduct(5, 'pedestrian', `Dừng non trước vạch người đi bộ (${errSign} cm)`, `Stopped too early before yellow line (${errSign} cm)`)
          } else if (overshoot > 0.50) {
            this.deduct(5, 'pedestrian', `Dừng lố quá vạch người đi bộ (${errSign} cm)`, `Stopped past pedestrian stop line (${errSign} cm)`)
          }
          if (this.status === 'running') {
            this.completeStation('pedestrian', 'hill-start', `Dừng Bài 2 chuẩn (${errSign} cm)! Tiếp theo: Dốc Đề-pa`, `Clean Pedestrian stop (${errSign} cm)! Next: Hill Start`)
          }
        }
      } else {
        this.pedStopHold = 0
        if (z <= 18.5 && z > 10.0) {
          this.deduct(5, 'pedestrian', 'Không dừng xe nhường người đi bộ', 'Skipped pedestrian stop')
          if (this.status === 'running') {
            this.completeStation('pedestrian', 'hill-start', 'Tiếp theo: Dốc Đề-pa', 'Next: Hill Start')
          }
        }
      }
    }

    // 3. Bài 3 — Dừng & khởi hành ngang dốc 10% (15m lên dốc cao 1.5m, rộng 7m, YELLOW B-pillar line z = +1.5 -> toàn bộ xe cách chân dốc > 6m)
    if (!this.completed.has('hill-start') && x > 53.5 && x < 63.5) {
      if (z < 9.0 && z > -3.5) {
        if (z < this.hillMinZ) this.hillMinZ = z
        if (z - this.hillMinZ > 0.50) {
          this.deduct(25, 'hill-start', 'Tụt dốc quá 50 cm — Thi trượt', 'Rolled back > 50 cm on hill — Failed', true)
          this.prevX = x
          this.prevZ = z
          return
        }
      }
      if (!this.hillStopped && z > -2.0 && z < 6.0 && absSpeed < 0.20) {
        this.hillStopHold += dt
        if (this.hillStopHold >= 0.25) {
          this.hillStopped = true
          this.hillDepartElapsedSec = 0
          this.stationElapsedSec = 0
          const bPillarZ = z - (CAR_BPILLAR_OFFSET + this.seatOffsetZ)
          const overshoot = 1.5 - bPillarZ
          const errCm = Math.round(overshoot * 100)
          const errSign = errCm >= 0 ? `+${errCm}` : `${errCm}`
          if (overshoot < -0.50) {
            // Vùng 1 — Dừng chưa tới vạch quy định: chỉ trừ 5 điểm, vẫn được đi tiếp!
            this.deduct(5, 'hill-start', `Dừng ngang dốc chưa tới vạch (${errSign} cm)`, `Stopped too early on hill (${errSign} cm)`)
          } else if (overshoot > 0.50) {
            // Vùng 2 — Dừng vượt quá vạch quy định ngang dốc: LOẠI TRỰC TIẾP (về 0 điểm)!
            this.deduct(100, 'hill-start', `Dừng ngang dốc quá vạch quy định (${errSign} cm) — Truất quyền thi`, `Stopped past hill stop line (${errSign} cm) — Disqualified`, true)
            this.prevX = x
            this.prevZ = z
            return
          } else {
            this.lastEventVi = `Dừng dốc đẹp (${errSign} cm)! Khởi hành qua dốc trong 30 giây`
            this.lastEventEn = `Clean hill stop (${errSign} cm)! Clear hill within 30s`
            this.voice?.playPassChime()
          }
        }
      } else if (!this.hillStopped) {
        this.hillStopHold = 0
      }

      // QCVN Hill Start 30-second limit: if stopped on slope & > 30s without clearing the hill -> immediate FAIL (0 pts)!
      if (this.hillStopped && z > -7.5) {
        this.hillDepartElapsedSec += activeDt
        this.stationElapsedSec = this.hillDepartElapsedSec
        if (this.hillDepartElapsedSec > 30) {
          this.deduct(100, 'hill-start', 'Quá 30 giây không khởi hành qua dốc — Truất quyền thi', 'Exceeded 30s to clear hill — Disqualified', true)
          this.prevX = x
          this.prevZ = z
          return
        }
      }

      if (z <= -7.5 && z > -34) {
        if (!this.hillStopped) {
          // Chạy lố qua dốc luôn KHÔNG DỪNG -> LOẠI TRỰC TIẾP (về 0 điểm)!
          this.deduct(100, 'hill-start', 'Không dừng xe ngang dốc — Truất quyền thi', 'Did not stop on hill ramp — Disqualified', true)
          this.prevX = x
          this.prevZ = z
          return
        }
        if (this.status === 'running') {
          this.completeStation('hill-start', 'wheel-track-z', 'Vượt dốc thành công! Tiếp theo: Đôi đũa & Chữ Z', 'Hill cleared! Next: Wheel Track & Z-Turn')
        }
      }
    }

    // 4. Bài 4B — Đôi đũa gọn 3.8m (9.0m căn thẳng trước + 3.9m thoát ra trước Chữ Z!) & Đường hẹp vuông góc Chữ Z
    if (!this.completed.has('wheel-track-z')) {
      if (z > -36.5 && z < -20.0 && x > 22.5 && x < 29.0) {
        this.wheelTrackEntered = true
      }
      if (z > -28.8 && z < -25.0 && x > 23.0 && x < 29.0 && !this.wheelTrackPenalized) {
        // Heading +Z (yaw ≈ 0): local (-0.74, 0, 0) rotated by yaw -> wx = x - 0.74 * cos(yaw)
        // Strict QCVN Đôi đũa rails at x = 23.74 & 24.36:
        // - Completely missing the wheel-track corridor (< 23.40 or > 24.75) -> DISQUALIFIED (0 pts)!
        // - Touching/clipping either rail (< 23.68 or > 24.42) -> -5 pts!
        const rightWheelX = x - CAR_HALF_TRACK * Math.cos(yaw)
        if (rightWheelX < 23.40 || rightWheelX > 24.75) {
          this.wheelTrackPenalized = true
          this.deduct(100, 'wheel-track-z', 'Không qua được vệt bánh xe (đi ngoài đôi đũa) — Truất quyền thi', 'Missed wheel-track channel completely — Disqualified', true)
          this.prevX = x
          this.prevZ = z
          return
        }
        if (rightWheelX < 23.72 || rightWheelX > 24.38) {
          this.wheelTrackPenalized = true
          this.deduct(5, 'wheel-track-z', 'Bánh xe đè vạch đôi đũa (vệt bánh xe)', 'Right wheel touched wheel-track rails')
        }
      }
      if (this.wheelTrackEntered && x > 23.0 && x < 38.6 && z > -22.2 && z < -5.8) {
        this.checkSensorLines2D('z-turn-pipe', 'wheel-track-z', zTurnSensorSegments2D, 0.17, 'Bánh xe đè vạch ống hơi đường hẹp vuông góc (chữ Z)', 'Wheel touched Z-turn sensor pipe')
      }
      if (this.wheelTrackEntered && x <= 16.0 && x > 6.5 && z > -3.0 && z < 3.5) {
        this.completeStation('wheel-track-z', 'intersection', 'Qua bài 4B Chữ Z! Đi thẳng qua đèn tín hiệu ngã tư', 'Z-turn cleared! Go straight through the traffic light')
      }
    }

    // 5. Red-Light Crossing Check (Center Crossroads 5 AND Bài 10B exit signal!)
    if (hasPrev && signalPhase === 'R') {
      for (const gate of redLightGates) {
        const lastPen = this.redLightCooldown.get(gate.id) ?? -999
        if (this.elapsedSec - lastPen < 6.0) continue
        const perp = gate.axis === 'x' ? z : x
        if (perp < gate.minPerp || perp > gate.maxPerp) continue
        const prevVal = gate.axis === 'x' ? this.prevX : this.prevZ
        const currVal = gate.axis === 'x' ? x : z
        const crossed = gate.dir === 1
          ? (prevVal < gate.linePos && currVal >= gate.linePos)
          : (prevVal > gate.linePos && currVal <= gate.linePos)
        if (crossed) {
          this.redLightCooldown.set(gate.id, this.elapsedSec)
          this.redLightCount++
          const st: ExamStationId = gate.id === 'stop-parallel-exit' ? 'parallel-parking' : 'intersection'
          if (this.redLightCount >= 2) {
            this.deduct(100, st, 'Vượt đèn đỏ liên tiếp — Truất quyền thi', 'Repeated red light violation — Disqualified', true)
            this.prevX = x
            this.prevZ = z
            return
          }
          this.deduct(10, st, 'Vượt đèn đỏ', 'Ran red traffic light')
        }
      }
    }

    // Complete Bài 5 when crossing Center Crossroads (0, +2) on green/yellow
    if (!this.completed.has('intersection') && Math.abs(x) < 5.5 && Math.abs(z - 2) < 5.5 && signalPhase !== 'R') {
      this.completeStation('intersection', 's-curve', 'Qua ngã tư an toàn! Tiếp theo: Đường vòng 6B (Bo phải 180°)', 'Junction cleared! Next: S-Curve 6B')
    }

    // 6. Bài 6B — Đường vòng quanh co (True Letter "S": ALWAYS active inside S_CURVE_BLOCK so touching yellow/red border immediately deducts -5 pts!)
    if (!this.completed.has('s-curve')) {
      const insideSBlock =
        x > S_CURVE_BLOCK.minX &&
        x < S_CURVE_BLOCK.maxX &&
        z > S_CURVE_BLOCK.minZ &&
        z < S_CURVE_BLOCK.maxZ
      if (insideSBlock) {
        this.sCurveEntered = true
        this.checkSensorLines2D('s-curve-pipe', 's-curve', sCurveSensorSegments2D, 0.20, 'Bánh xe đè vạch ống hơi đường vòng chữ S', 'Wheel touched S-curve sensor pipe')
      }
      if (this.sCurveEntered && x > -9.5 && x < 2 && z > -37.5 && z < -26.0) {
        this.completeStation('s-curve', 'vertical-parking', 'Qua vòng Chữ S 6B! Bo phải đi thẳng đèn đỏ vào Ghép dọc 7B', 'S-Curve 6B cleared! Turn right straight through signal to Vertical Parking 7B')
      }
    }

    // 7. Bài 7B — Ghép xe dọc vào nơi đỗ (2 chuồng dọc lật hướng Nam · quá 2 phút -5đ, lặp lại mỗi 2 phút!)
    if (!this.completed.has('vertical-parking')) {
      if (!this.verticalEntered && ((x > -44.0 && x < -11.5 && z >= 19.8 && z <= 38.6) || bayReading?.kind === 'vertical')) {
        this.verticalEntered = true
        this.verticalElapsedSec = 0
        this.stationElapsedSec = 0
      }
      if (this.verticalEntered) {
        this.verticalElapsedSec += activeDt
        this.stationElapsedSec = this.verticalElapsedSec
        const expectedPenalties = Math.floor(this.verticalElapsedSec / 120)
        while (this.verticalTimePenalties < expectedPenalties && this.status === 'running') {
          this.verticalTimePenalties++
          const mins = this.verticalTimePenalties * 2
          this.deduct(5, 'vertical-parking', `Quá ${mins} phút bài ghép xe dọc`, `Exceeded ${mins} min in vertical parking`)
        }
        if (this.status !== 'running') {
          this.prevX = x
          this.prevZ = z
          return
        }
        // Lightweight 2D XZ wheel-vs-segment "ống hơi" sensor check ONLY while inside active vertical bay envelope!
        if (bayReading?.kind === 'vertical' && bayReading.distanceM < 3.3 && Math.min(bayReading.leftCm, bayReading.rightCm, bayReading.backCm) < 12) {
          const segs = baySensorSegments2D.get(bayReading.bayId)
          if (segs) {
            this.checkSensorLines2D(`bay-${bayReading.bayId}`, 'vertical-parking', segs, 0.16, 'Bánh xe đè vạch ống hơi chuồng ghép dọc', 'Wheel crossed vertical bay sensor pipe')
          }
        }
      }
      if (bayReading?.kind === 'vertical' && bayReading.fullyInside && absSpeed < 0.25) {
        this.verticalBayHold += dt
        if (this.verticalBayHold >= 0.5) {
          this.completed.add('vertical-parking')
          this.currentStation = 'rail-crossing'
          this.stationElapsedSec = 0
          this.lastEventVi = 'Bính boong! Đã nhận bài ghép dọc 7B — Ra chuồng đi đường riêng bên Tây lên Ngã tư dừng đèn đỏ, bật xi-nhan trái (Q) RẼ TRÁI qua Đường sắt'
          this.lastEventEn = 'Vertical bay accepted! Take inner West lane to Crossroads West arm, stop on red, signal LEFT (Q) & TURN LEFT to Railway'
          this.voice?.announceBayAccepted('vertical')
        }
      } else {
        this.verticalBayHold = 0
      }
    } else if (
      !this.postBayLeftSignalChecked &&
      hasPrev &&
      ((z > -2.2 && z < 6.8 && this.prevX < -5.8 && x >= -5.8) ||
        (x > -4.2 && x < 4.2 && this.prevZ > 7.8 && z <= 7.8))
    ) {
      // Authentic Vietnam route after Bài 7B: approach Crossroads 5 from West arm (stop-int-w, x = -5.8) with LEFT indicator (Q) & TURN LEFT Northbound to Bài 8!
      this.postBayLeftSignalChecked = true
      if (!state.leftIndicator) {
        this.deduct(5, 'vertical-parking', 'Không bật xi-nhan trái khi rẽ trái qua ngã tư sau ghép dọc', 'No left turn signal turning left at junction after vertical parking')
      } else {
        this.lastEventVi = 'Bật xi-nhan trái chuẩn! Rẽ trái lên hướng Bắc rồi rẽ trái qua Bài 8 Đường sắt'
        this.lastEventEn = 'Left signal verified! Turn left Northbound then left to Bài 8 Railway'
      }
    }

    // 8. Bài 8 — Tạm dừng đường sắt (North straight z ∈ [-49, -39], heading -X, YELLOW B-pillar line x = -16.0)
    if (!this.completed.has('rail-crossing') && z < -39 && z > -49) {
      if (x > -19.0 && x < -12.0 && absSpeed < 0.20) {
        this.railStopHold += dt
        if (this.railStopHold >= 0.25) {
          const bPillarX = x - (CAR_BPILLAR_OFFSET + this.seatOffsetZ) // heading -X: local +Z eye offset shifts world X toward -X
          const overshoot = -16.0 - bPillarX      // positive if eye/shoulder passed past -16.0 toward rails (-24.5)
          const errCm = Math.round(overshoot * 100)
          const errSign = errCm >= 0 ? `+${errCm}` : `${errCm}`
          if (overshoot < -0.50) {
            this.deduct(5, 'rail-crossing', `Dừng non trước vạch đường sắt (${errSign} cm)`, `Stopped too far from railway yellow line (${errSign} cm)`)
          } else if (overshoot > 0.50) {
            this.deduct(5, 'rail-crossing', `Dừng lố quá vạch đường sắt (${errSign} cm)`, `Stopped past railway stop line (${errSign} cm)`)
          }
          if (this.status === 'running') {
            this.completeStation('rail-crossing', 'speed-change', `Dừng Bài 8 chuẩn (${errSign} cm)! Tiếp theo: Tăng tốc đường bằng`, `Clean Railway stop (${errSign} cm)! Next: Speed Change`)
          }
        }
      } else {
        this.railStopHold = 0
        if (x <= -19.5 && x > -28) {
          this.deduct(5, 'rail-crossing', 'Không dừng xe trước đường sắt', 'Skipped railway stop')
          if (this.status === 'running') {
            this.completeStation('rail-crossing', 'speed-change', 'Tiếp theo: Tăng tốc đường bằng', 'Next: Straight Speed Change')
          }
        }
      }
    }

    // 9. Bài 9 — Thay đổi số trên đường bằng (West straight heading +Z: x ∈ [-63, -53], z ∈ [-36, +34])
    if (!this.completed.has('speed-change') && isInSpeedChangeZone(x, z)) {
      this.speedZoneEntered = true
      if (speedKmh > this.speedZonePeakKmh) this.speedZonePeakKmh = speedKmh
      if (this.speedZoneEntered && z >= 25.5) {
        if (this.speedZonePeakKmh < 20) {
          this.deduct(5, 'speed-change', 'Không đạt tốc độ trên 20 km/h ở bài tăng tốc', 'Did not exceed 20 km/h in speed zone')
        }
        if (speedKmh > 20.5) {
          this.deduct(5, 'speed-change', 'Chưa giảm tốc độ dưới 20 km/h trước biển kết thúc', 'Did not slow below 20 km/h before end sign')
        }
        if (this.status === 'running') {
          this.completeStation('speed-change', 'parallel-parking', 'Qua bài tăng tốc! Tiếp theo: Ghép xe ngang 10B', 'Speed change cleared! Next: Parallel Parking 10B')
        }
      }
    }

    // 10. Bài 10B — Ghép xe ngang vào nơi đỗ (quá 2 phút -5đ, lặp lại mỗi 2 phút; bỏ qua chuồng tập tự do cạnh đích!)
    if (!this.completed.has('parallel-parking')) {
      const inParallelLane = x > 8.5 && x < 18.5 && z >= 17.0 && z <= 40.0
      const nearScoredBay = bayReading?.kind === 'parallel' && !bayReading.practiceOnly
      if (!this.parallelEntered && (inParallelLane || nearScoredBay)) {
        this.parallelEntered = true
        this.parallelElapsedSec = 0
        this.stationElapsedSec = 0
      }
      if (this.parallelEntered) {
        this.parallelElapsedSec += activeDt
        this.stationElapsedSec = this.parallelElapsedSec
        const expectedPenalties = Math.floor(this.parallelElapsedSec / 120)
        while (this.parallelTimePenalties < expectedPenalties && this.status === 'running') {
          this.parallelTimePenalties++
          const mins = this.parallelTimePenalties * 2
          this.deduct(5, 'parallel-parking', `Quá ${mins} phút bài ghép xe ngang`, `Exceeded ${mins} min in parallel parking`)
        }
        if (this.status !== 'running') {
          this.prevX = x
          this.prevZ = z
          return
        }
        // Lightweight 2D XZ wheel-vs-segment "ống hơi" sensor check ONLY while inside active parallel bay envelope!
        if (nearScoredBay && bayReading.distanceM < 3.4 && Math.min(bayReading.leftCm, bayReading.rightCm, bayReading.backCm) < 12) {
          const segs = baySensorSegments2D.get(bayReading.bayId)
          if (segs) {
            this.checkSensorLines2D(`bay-${bayReading.bayId}`, 'parallel-parking', segs, 0.16, 'Bánh xe đè vạch ống hơi chuồng ghép ngang', 'Wheel crossed parallel bay sensor pipe')
          }
        }
      }
      if (nearScoredBay && bayReading.fullyInside && absSpeed < 0.25) {
        this.parallelBayHold += dt
        if (this.parallelBayHold >= 0.5) {
          this.completed.add('parallel-parking')
          this.currentStation = 'intersection'
          this.stationElapsedSec = 0
          this.lastEventVi = 'Bính boong! Đã nhận bài ghép ngang 10B — Ra chuồng tới Ngã tư đèn tín hiệu cuối, bật xi-nhan phải (R) RẼ PHẢI!'
          this.lastEventEn = 'Parallel bay accepted! Exit to the final traffic light intersection & signal RIGHT (R)!'
          this.voice?.announceBayAccepted('parallel')
        }
      } else {
        this.parallelBayHold = 0
      }
    } else if (!this.postParallelSignalCleared) {
      // Authentic 4th Traffic Light Intersection right after Bài 10B (Ghép ngang) before Bài 11 (Kết thúc)!
      if (!this.postParallelIntersectionAnnounced && x > 8.5 && x < 14.3 && z > 10.5 && z < 28.0) {
        this.postParallelIntersectionAnnounced = true
        this.currentStation = 'intersection'
        this.stationElapsedSec = 0
        this.lastEventVi = 'Bài thi qua ngã tư có tín hiệu (cuối): Dừng đèn đỏ trước vạch trắng, bật xi-nhan phải (R) RẼ PHẢI về Kết thúc!'
        this.lastEventEn = 'Final traffic light intersection: stop on red, signal RIGHT (R) & turn right toward Finish!'
        this.voice?.announceStation('intersection')
      }
      if (hasPrev && x > 7.5 && x < 16.8 && this.prevZ > 9.8 && z <= 9.8) {
        this.postParallelSignalCleared = true
        if (!state.rightIndicator) {
          this.deduct(5, 'intersection', 'Không bật xi-nhan phải khi rẽ phải qua ngã tư cuối', 'No right turn signal at final traffic light intersection')
        }
        if (this.status === 'running') {
          this.currentStation = 'finish'
          this.stationElapsedSec = 0
          this.lastEventVi = 'Qua ngã tư cuối! Tiếp theo: Bài thi Kết thúc — Bật xi-nhan phải (R) qua vạch KẾT THÚC'
          this.lastEventEn = 'Final intersection cleared! Next: Finish line — Keep RIGHT signal (R) ON across FINISH'
          this.voice?.announceStation('finish')
        }
      }
    }

    // 11. Bài 11 — Kết thúc (Extended Finish straight shifted right to x = 28.5, heading +Z across z = +35.0)
    if (!this.completed.has('finish') && x > 23.0 && x < 34.0 && z >= 35.0 && (!hasPrev || this.prevZ < 35.0)) {
      if (!state.rightIndicator) {
        this.deduct(5, 'finish', 'Không bật xi-nhan phải khi qua vạch kết thúc', 'No right turn signal at Finish line')
      }
      this.completed.add('finish')
      if (this.status === 'running') {
        const passed = this.score >= PASS_THRESHOLD
        this.status = passed ? 'passed' : 'failed'
        this.lastEventVi = passed
          ? `THI ĐẠT ${this.score}/100! Đỗ gọn xe vào lề trước Nhà điều hành (bên trường)`
          : `THI TRƯỢT (${this.score}/100) · Đưa xe về bãi đỗ bên trường`
        this.lastEventEn = passed
          ? `PASSED ${this.score}/100! Park cleanly beside the Driving School hall`
          : `FAILED (${this.score}/100) · Return car to school parking`
        this.voice?.announceResult(passed, this.score)
      }
    }

    this.prevX = x
    this.prevZ = z
  }
}
