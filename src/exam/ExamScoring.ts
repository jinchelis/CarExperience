import type { Vector3 } from 'three'
import type { CarState } from '../car/CarState.ts'
import { isInSpeedChangeZone, type BayHelperReading, type ExamStationId } from '../world/ExamCourseData.ts'
import type { TrafficSignalPhase } from '../world/ExamGrounds.ts'
import type { ExamVoiceOutput } from './ExamVoice.ts'

export type ExamRunStatus = 'idle' | 'running' | 'passed' | 'failed'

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
  maxSec: number
  currentStation: ExamStationId
  completedCount: number
  deductions: readonly ExamDeduction[]
  lastEventVi: string
  lastEventEn: string
}

const PASS_THRESHOLD = 80
const MAX_EXAM_SECONDS = 18 * 60 // Standard 18 minutes for Vietnam B1/B2 practical exam
const CAR_BPILLAR_OFFSET = -0.05 // Corolla E180 driver B-pillar / cockpitEye local Z
const CAR_HALF_TRACK = 0.74      // Wheel track half-width

interface RedLightGate {
  id: string
  axis: 'x' | 'z'
  linePos: number
  dir: 1 | -1
  minPerp: number
  maxPerp: number
}

const redLightGates: readonly RedLightGate[] = [
  { id: 'stop-int-s', axis: 'z', linePos: 9.2, dir: -1, minPerp: -10.5, maxPerp: -1.5 },
  { id: 'stop-int-n', axis: 'z', linePos: -5.2, dir: 1, minPerp: -10.5, maxPerp: -1.5 },
  { id: 'stop-int-e', axis: 'x', linePos: 1.2, dir: -1, minPerp: -2.5, maxPerp: 6.5 },
  { id: 'stop-int-w', axis: 'x', linePos: -13.2, dir: 1, minPerp: -2.5, maxPerp: 6.5 },
  // Bài 10 exit right-turn traffic light (Eastbound traffic leaving Parallel Parking)
  { id: 'stop-parallel-exit', axis: 'x', linePos: -14.2, dir: 1, minPerp: 9.5, maxPerp: 18.5 },
]

/**
 * Official 100-Point Vietnam B1/B2 Practical Exam Scoring Engine (QCVN standard).
 * Evaluates all 11 stations live using exact vehicle world pose, speed, indicators,
 * traffic signal phase, and bay alignment readings. Pure TypeScript — runs identically in browser & Node tests.
 */
export class ExamScoring {
  status: ExamRunStatus = 'idle'
  score = 100
  elapsedSec = 0
  readonly maxSec = MAX_EXAM_SECONDS
  currentStation: ExamStationId = 'start'
  readonly completed = new Set<ExamStationId>()
  readonly deductions: ExamDeduction[] = []
  lastEventVi = 'Bấm "Thi Thật" để bắt đầu chấm điểm 100/100'
  lastEventEn = 'Click "Start Exam" for live 100-point scoring'

  private readonly voice?: ExamVoiceOutput

  // Per-station transient trackers
  private prevX = Number.NaN
  private prevZ = Number.NaN
  private pedStopHold = 0
  private hillPeakX = -100
  private hillStopHold = 0
  private hillStopped = false
  private wheelTrackPenalized = false
  private sCurveEntered = false
  private verticalBayHold = 0
  private parallelBayHold = 0
  private railStopHold = 0
  private speedZoneEntered = false
  private speedZonePeakKmh = 0
  private readonly redLightCooldown = new Map<string, number>()

  constructor(voice?: ExamVoiceOutput) {
    this.voice = voice
  }

  startExam() {
    this.resetInternal()
    this.status = 'running'
    this.currentStation = 'start'
    this.lastEventVi = 'Bắt đầu thi! Bật xi-nhan trái (Q) qua vạch XUẤT PHÁT'
    this.lastEventEn = 'Exam started! Turn on left signal (Q) across START'
    this.voice?.announceStart()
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
    this.currentStation = 'start'
    this.completed.clear()
    this.deductions.length = 0
    this.prevX = Number.NaN
    this.prevZ = Number.NaN
    this.pedStopHold = 0
    this.hillPeakX = -100
    this.hillStopHold = 0
    this.hillStopped = false
    this.wheelTrackPenalized = false
    this.sCurveEntered = false
    this.verticalBayHold = 0
    this.parallelBayHold = 0
    this.railStopHold = 0
    this.speedZoneEntered = false
    this.speedZonePeakKmh = 0
    this.redLightCooldown.clear()
  }

  getSnapshot(): ExamSnapshot {
    return {
      status: this.status,
      score: this.score,
      elapsedSec: this.elapsedSec,
      maxSec: this.maxSec,
      currentStation: this.currentStation,
      completedCount: this.completed.size,
      deductions: this.deductions,
      lastEventVi: this.lastEventVi,
      lastEventEn: this.lastEventEn,
    }
  }

  private deduct(points: number, station: ExamStationId, reasonVi: string, reasonEn: string, immediateFail = false) {
    if (this.status !== 'running') return
    this.score = Math.max(0, this.score - points)
    this.deductions.push({ timeSec: this.elapsedSec, points, station, reasonVi, reasonEn })
    this.lastEventVi = `-${points}đ: ${reasonVi}`
    this.lastEventEn = `-${points}pts: ${reasonEn}`
    if (immediateFail || this.score < PASS_THRESHOLD) {
      this.status = 'failed'
      this.voice?.announceDeduction(points, reasonVi, reasonEn)
      this.voice?.announceResult(false, this.score)
    } else {
      this.voice?.announceDeduction(points, reasonVi, reasonEn)
    }
  }

  private completeStation(done: ExamStationId, next?: ExamStationId, eventVi?: string, eventEn?: string) {
    if (this.status !== 'running' || this.completed.has(done)) return
    this.completed.add(done)
    if (next) {
      this.currentStation = next
      if (eventVi) this.lastEventVi = eventVi
      if (eventEn) this.lastEventEn = eventEn
      this.voice?.announceStation(next)
    }
  }

  update(
    dt: number,
    pos: Vector3,
    yaw: number,
    state: CarState,
    signalPhase: TrafficSignalPhase,
    bayReading?: BayHelperReading,
  ) {
    if (this.status !== 'running' || !Number.isFinite(dt) || dt <= 0) return

    this.elapsedSec += dt
    if (this.elapsedSec >= this.maxSec) {
      this.status = 'failed'
      this.lastEventVi = 'Hết thời gian 18 phút — Thi trượt'
      this.lastEventEn = '18-minute time limit exceeded — Failed'
      this.voice?.announceResult(false, this.score)
      return
    }

    const x = pos.x
    const z = pos.z
    const absSpeed = Math.abs(state.speed)
    const speedKmh = absSpeed * 3.6
    const hasPrev = Number.isFinite(this.prevX) && Number.isFinite(this.prevZ)

    // 1. Bài 1 — Xuất phát (cross x = -46.0 heading +X on bottom straight z ∈ [39, 49])
    if (!this.completed.has('start') && z > 39 && z < 49 && x >= -45.5 && (!hasPrev || this.prevX < -45.5 || x < -42)) {
      if (!state.leftIndicator) {
        this.deduct(5, 'start', 'Không bật xi-nhan trái khi xuất phát', 'No left turn signal at Start')
      }
      if (this.status === 'running') {
        this.completeStation('start', 'pedestrian', 'Qua vạch xuất phát! Tiếp theo: Nhường người đi bộ', 'Cleared Start! Next: Pedestrian Yield')
      }
    }

    // 2. Bài 2 — Dừng xe nhường đường cho người đi bộ (YELLOW B-pillar line at x = -30.5, WHITE front line at -28.05)
    if (!this.completed.has('pedestrian') && z > 39 && z < 49) {
      if (x > -34.5 && x < -27.5 && absSpeed < 0.20) {
        this.pedStopHold += dt
        if (this.pedStopHold >= 0.25) {
          const bPillarX = x + CAR_BPILLAR_OFFSET
          const diff = bPillarX - (-30.5)
          if (diff < -0.68) {
            this.deduct(5, 'pedestrian', 'Dừng chưa đến vạch vàng người đi bộ', 'Stopped too early before yellow line')
          } else if (diff > 0.68) {
            this.deduct(5, 'pedestrian', 'Dừng quá vạch người đi bộ', 'Stopped past pedestrian stop line')
          }
          if (this.status === 'running') {
            this.completeStation('pedestrian', 'hill-start', 'Hoàn thành Bài 2! Tiếp theo: Dốc Đề-pa 10%', 'Passed Pedestrian! Next: 10% Hill Start')
          }
        }
      } else {
        this.pedStopHold = 0
        if (x >= -27.0 && x < -14) {
          this.deduct(5, 'pedestrian', 'Không dừng xe nhường người đi bộ', 'Skipped pedestrian stop')
          if (this.status === 'running') {
            this.completeStation('pedestrian', 'hill-start', 'Tiếp theo: Dốc Đề-pa 10%', 'Next: 10% Hill Start')
          }
        }
      }
    }

    // 3. Bài 3 — Dừng & khởi hành ngang dốc 10% (YELLOW B-pillar line at x = 0.0, WHITE front line at +2.45)
    if (!this.completed.has('hill-start') && z > 39 && z < 49) {
      if (x > -8.5 && x < 5.5) {
        if (x > this.hillPeakX) this.hillPeakX = x
        if (this.hillPeakX - x > 0.50) {
          this.deduct(25, 'hill-start', 'Tụt dốc quá 50 cm — Thi trượt', 'Rolled back > 50 cm on hill — Failed', true)
          this.prevX = x
          this.prevZ = z
          return
        }
      }
      if (!this.hillStopped && x > -4.5 && x < 3.2 && absSpeed < 0.20) {
        this.hillStopHold += dt
        if (this.hillStopHold >= 0.25) {
          this.hillStopped = true
          const bPillarX = x + CAR_BPILLAR_OFFSET
          const diff = bPillarX - 0.0
          if (diff < -0.68) {
            this.deduct(5, 'hill-start', 'Dừng ngang dốc chưa tới vạch vàng', 'Stopped too early on hill')
          } else if (diff > 0.68) {
            this.deduct(5, 'hill-start', 'Dừng ngang dốc quá vạch', 'Stopped past hill line')
          } else {
            this.lastEventVi = 'Dừng dốc đẹp! Nhả phanh tay khởi hành vượt dốc'
            this.lastEventEn = 'Clean hill stop! Release handbrake and climb'
            this.voice?.playPassChime()
          }
        }
      } else if (!this.hillStopped) {
        this.hillStopHold = 0
      }

      if (x >= 7.5 && x < 34) {
        if (!this.hillStopped) {
          this.deduct(5, 'hill-start', 'Không dừng xe ngang dốc', 'Skipped hill stop')
        }
        if (this.status === 'running') {
          this.completeStation('hill-start', 'wheel-track-z', 'Vượt dốc thành công! Tiếp theo: Đôi đũa & Chữ Z', 'Hill cleared! Next: Wheel Track & Z-Turn')
        }
      }
    }

    // 4. Bài 4 — Đôi đũa (Vệt bánh xe) & Đường vuông góc chữ Z (rails at z = 23.22 & 23.68, center 23.45, x ∈ [30, 42])
    if (!this.completed.has('wheel-track-z')) {
      if (x > 30 && x < 42 && z > 22.4 && z < 27.5 && !this.wheelTrackPenalized) {
        // Right wheel world Z for local (-CAR_HALF_TRACK, 0, 0) rotated by yaw
        const rightWheelZ = z + CAR_HALF_TRACK * Math.sin(yaw)
        if (rightWheelZ < 23.02 || rightWheelZ > 23.88) {
          this.wheelTrackPenalized = true
          this.deduct(5, 'wheel-track-z', 'Bánh xe đè vạch đôi đũa (vệt bánh xe)', 'Right wheel touched wheel-track sensor rails')
        }
      }
      if (x <= 4.0 && x > -2.0 && z > 31.2 && z < 36.8) {
        this.completeStation('wheel-track-z', 'intersection', 'Qua bài Chữ Z! Tiếp theo: Ngã tư đèn tín hiệu', 'Z-turn cleared! Next: Traffic Light Junction')
      }
    }

    // 5. Red-Light Crossing Check (applies to main Bài 5 crossroads AND Bài 10 exit traffic light!)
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
          const st: ExamStationId = gate.id === 'stop-parallel-exit' ? 'parallel-parking' : 'intersection'
          this.deduct(10, st, 'Vượt đèn đỏ', 'Ran red traffic light')
        }
      }
    }

    // Complete Bài 5 when entering main crossroads center on green/yellow
    if (!this.completed.has('intersection') && Math.abs(x - (-6)) < 5.5 && Math.abs(z - 2) < 5.5 && signalPhase !== 'R') {
      this.completeStation('intersection', 's-curve', 'Qua ngã tư an toàn! Tiếp theo: Đường vòng Chữ S', 'Junction cleared! Next: S-Curve Alley')
    }

    // 6. Bài 6 — Đường vòng quanh co (Chữ S)
    if (!this.completed.has('s-curve')) {
      if (x >= 1 && x <= 14 && z >= -28 && z <= -20) this.sCurveEntered = true
      if (this.sCurveEntered && x >= 24 && z >= -4 && z <= 6) {
        this.completeStation('s-curve', 'vertical-parking', 'Qua vòng Chữ S! Tiếp theo: Ghép xe dọc', 'S-Curve cleared! Next: Vertical Bay Parking')
      }
    }

    // 7. Bài 7 — Ghép xe dọc vào nơi đỗ
    if (!this.completed.has('vertical-parking')) {
      if (bayReading?.kind === 'vertical' && bayReading.fullyInside && absSpeed < 0.25) {
        this.verticalBayHold += dt
        if (this.verticalBayHold >= 0.5) {
          this.completed.add('vertical-parking')
          this.currentStation = 'rail-crossing'
          this.lastEventVi = 'Bính boong! Đã nhận bài ghép dọc — Tiếp theo: Đường sắt'
          this.lastEventEn = 'Vertical bay accepted! Next: Railway Crossing'
          this.voice?.announceBayAccepted('vertical')
        }
      } else {
        this.verticalBayHold = 0
      }
    }

    // 8. Bài 8 — Tạm dừng ở chỗ có đường sắt chạy qua (YELLOW B-pillar line at z = -10.5, WHITE front line at -12.95, heading -Z)
    if (!this.completed.has('rail-crossing') && x > 53.5 && x < 63.5) {
      if (z > -13.5 && z < -6.5 && absSpeed < 0.20) {
        this.railStopHold += dt
        if (this.railStopHold >= 0.25) {
          const bPillarZ = z - CAR_BPILLAR_OFFSET // heading -Z: local z=-0.05 sits at +0.05 in world Z
          const overshoot = -10.5 - bPillarZ      // positive if B-pillar passed past -10.5 toward rails (-18)
          if (overshoot < -0.68) {
            this.deduct(5, 'rail-crossing', 'Dừng quá xa vạch vàng đường sắt', 'Stopped too far from railway yellow line')
          } else if (overshoot > 0.68) {
            this.deduct(5, 'rail-crossing', 'Dừng quá vạch đường sắt', 'Stopped past railway stop line')
          }
          if (this.status === 'running') {
            this.completeStation('rail-crossing', 'speed-change', 'Hoàn thành Bài 8! Tiếp theo: Tăng tốc đường bằng', 'Railway cleared! Next: Straight Speed Change')
          }
        }
      } else {
        this.railStopHold = 0
        if (z <= -14.2 && z > -24) {
          this.deduct(5, 'rail-crossing', 'Không dừng xe trước đường sắt', 'Skipped railway stop')
          if (this.status === 'running') {
            this.completeStation('rail-crossing', 'speed-change', 'Tiếp theo: Tăng tốc đường bằng', 'Next: Straight Speed Change')
          }
        }
      }
    }

    // 9. Bài 9 — Thay đổi số trên đường bằng (top straight z ∈ [-50, -39], x ∈ [-46, 42])
    if (!this.completed.has('speed-change') && isInSpeedChangeZone(x, z)) {
      this.speedZoneEntered = true
      if (speedKmh > this.speedZonePeakKmh) this.speedZonePeakKmh = speedKmh
      if (this.speedZoneEntered && x <= -34) {
        if (this.speedZonePeakKmh < 20) {
          this.deduct(5, 'speed-change', 'Không đạt tốc độ trên 20 km/h ở bài tăng tốc', 'Did not exceed 20 km/h in speed zone')
        }
        if (speedKmh > 22) {
          this.deduct(5, 'speed-change', 'Chưa giảm tốc độ dưới 20 km/h trước biển kết thúc', 'Did not slow below 20 km/h before end sign')
        }
        if (this.status === 'running') {
          this.completeStation('speed-change', 'parallel-parking', 'Qua bài tăng tốc! Tiếp theo: Ghép xe ngang', 'Speed change cleared! Next: Parallel Parking')
        }
      }
    }

    // 10. Bài 10 — Ghép xe ngang vào nơi đỗ
    if (!this.completed.has('parallel-parking')) {
      if (bayReading?.kind === 'parallel' && bayReading.fullyInside && absSpeed < 0.25) {
        this.parallelBayHold += dt
        if (this.parallelBayHold >= 0.5) {
          this.completed.add('parallel-parking')
          this.currentStation = 'finish'
          this.lastEventVi = 'Bính boong! Đã nhận bài ghép ngang — Tới đèn bật xi-nhan phải về KẾT THÚC'
          this.lastEventEn = 'Parallel bay accepted! Signal right at traffic light to FINISH'
          this.voice?.announceBayAccepted('parallel')
        }
      } else {
        this.parallelBayHold = 0
      }
    }

    // 11. Bài 11 — Kết thúc (cross x = -45.5 heading -X on Finish straight z ∈ [22, 30.5])
    if (!this.completed.has('finish') && z > 22 && z < 30.5 && x <= -45.5 && (!hasPrev || this.prevX > -45.5)) {
      if (!state.rightIndicator) {
        this.deduct(5, 'finish', 'Không bật xi-nhan phải khi qua vạch kết thúc', 'No right turn signal at Finish line')
      }
      this.completed.add('finish')
      if (this.status === 'running') {
        const passed = this.score >= PASS_THRESHOLD
        this.status = passed ? 'passed' : 'failed'
        this.lastEventVi = passed
          ? `THI ĐẠT ${this.score}/100! Cua trái vòng về đậu trước nhà trường`
          : `THI TRƯỢT (${this.score}/100) · Đưa xe về bãi đỗ`
        this.lastEventEn = passed
          ? `PASSED ${this.score}/100! Loop left back to the School House curb`
          : `FAILED (${this.score}/100) · Return to staging area`
        this.voice?.announceResult(passed, this.score)
      }
    }

    this.prevX = x
    this.prevZ = z
  }
}
