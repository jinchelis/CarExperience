import type { CarState, GearPosition, TransmissionMode } from '../car/CarState'
import { formatSteeringTurns } from '../car/TrainingSteering'
import type { ExamSnapshot } from '../exam/ExamScoring'
import { examStations, type BayHelperReading, type ExamStationId } from '../world/ExamCourseData'
import type { Language } from './i18n'

export interface TrainingPanelActions {
  selectStation(id: ExamStationId): void
  startExam(): void
  toggleDemo(): void
  unstickInPlace(): void
  resetExam(): void
  toggleExamVoice(): boolean
  toggleTrafficCars(): boolean
  toggleHazards(): void
  setTransmission(mode: TransmissionMode): void
  setGear(gear: GearPosition): void
  toggleHandbrake(): void
  setClutch(value?: number): void
  setHoldSteering(enabled: boolean): void
  straightenWheel(): void
  fullLock(side: 'left' | 'right'): void
  setSteeringDirect(value: number): void
  setVirtualPedals(throttle: number, brake: number): void
  toggleMirrorDip(): void
  toggleSeatAdjust(): boolean
  adjustSeat(axis: 'forward' | 'height', delta: -1 | 1): void
  switchExperienceMode(): void
}

const labels = {
  vi: {
    station: 'Bài thi sa hình',
    handbrake: 'Phanh tay',
    holdSteer: 'Giữ góc lái',
    straighten: 'Thẳng lái',
    lockLeft: 'Hết trái',
    lockRight: 'Hết phải',
    virtualWheel: 'Vô lăng',
    mirrorDip: 'Cụp gương',
    seatAdjust: 'Chỉnh ghế',
    seatHint: 'W/S: Tiến/Lùi · ↑/↓: Cao/Thấp · Esc xong',
    gearHint: 'Chuyển số:',
    clutch: 'Chân côn (B2)',
    halfClutch: 'Nửa côn',
    pedalBrake: 'PHANH',
    pedalGas: 'GA',
    switchScenic: 'Phố Nhật SLS',
    bayVertical: 'Căn chuồng dọc',
    bayParallel: 'Căn chuồng ngang',
    bayOk: 'GỌN TRONG CHUỒNG',
    bayLeft: 'Trái',
    bayRight: 'Phải',
    bayBack: 'Sau',
    bayAngle: 'Lệch',
    tipTitle: 'Điểm canh',
    b1Hint: 'B1 · Tự bò ~3.5 km/h',
    b2Hint: 'B2 · Đỡ côn + Phanh tay',
    examStart: 'Thi Thật',
    examRetry: 'Thi Lại',
    demoStart: 'Mô Phỏng',
    demoResume: 'Tiếp MP',
    demoStop: 'Dừng MP',
    unstickTitle: 'Gỡ kẹt · Đặt lại xe tại chỗ (không về Bài 1)',
    trafficCars: 'Xe khác',
    voiceOn: 'Loa',
    voiceOff: 'Tắt loa',
    statusIdle: 'TẬP TỰ DO',
    statusRunning: 'ĐANG THI',
    statusDemo: 'MÔ PHỎNG',
    statusPassed: 'THI ĐẠT',
    statusFailed: 'THI TRƯỢT',
    statusWaiting: 'CHỜ XE · DỪNG GIỜ',
    emAlarm: '⚠️ TÌNH HUỐNG KHẨN CẤP! DỪNG XE & BẬT HAZARD (H)',
    emHold: '⚠️ ĐANG DỪNG KHẨN CẤP · GIỮ HAZARD CHỜ TIẾNG TÚT',
    emClear: '✅ TÚT! TẮT HAZARD (H) TRONG 5S RỒI ĐI TIẾP',
    emBtnOn: 'Bật Hazard (H)',
    emBtnOff: 'Tắt Hazard (H)',
  },
  en: {
    station: 'Exam Station',
    handbrake: 'Handbrake',
    holdSteer: 'Hold Steer',
    straighten: 'Straighten',
    lockLeft: 'Full Left',
    lockRight: 'Full Right',
    virtualWheel: 'Wheel',
    mirrorDip: 'Dip Mirrors',
    seatAdjust: 'Seat',
    seatHint: 'W/S: Fwd/Back · ↑/↓: Up/Down · Esc done',
    gearHint: 'Shift gears:',
    clutch: 'Clutch (B2)',
    halfClutch: 'Half-Clutch',
    pedalBrake: 'BRAKE',
    pedalGas: 'GAS',
    switchScenic: 'Sakura SLS',
    bayVertical: 'Vertical Bay Helper',
    bayParallel: 'Parallel Bay Helper',
    bayOk: 'CLEAR INSIDE BAY',
    bayLeft: 'L',
    bayRight: 'R',
    bayBack: 'Rear',
    bayAngle: 'Angle',
    tipTitle: 'Sightline Tip',
    b1Hint: 'B1 · Auto Creep ~3.5 km/h',
    b2Hint: 'B2 · Half-Clutch & Hill Hold',
    examStart: 'Start Exam',
    examRetry: 'Retry',
    demoStart: 'Auto Demo',
    demoResume: 'Resume',
    demoStop: 'Pause',
    unstickTitle: 'Unstick · Respawn cleanly in place (keep progress)',
    trafficCars: 'Traffic',
    voiceOn: 'PA',
    voiceOff: 'Muted',
    statusIdle: 'PRACTICE',
    statusRunning: 'IN EXAM',
    statusDemo: 'AUTO DEMO',
    statusPassed: 'PASSED',
    statusFailed: 'FAILED',
    statusWaiting: 'QUEUED · CLOCK PAUSED',
    emAlarm: '⚠️ EMERGENCY STOP! BRAKE & PRESS HAZARD (H)',
    emHold: '⚠️ HOLDING EMERGENCY STOP · WAIT FOR CLEAR BEEP',
    emClear: '✅ CLEAR BEEP! TURN OFF HAZARD (H) WITHIN 5S',
    emBtnOn: 'Hazard ON (H)',
    emBtnOff: 'Hazard OFF (H)',
  },
} as const

/**
 * Driving-school practice HUD mounted only in Vietnam B-Class Exam mode.
 * Provides: 11-station teleport + sightline tips, B1/B2 mode, P/R/N/D shifter,
 * handbrake, live ±540° steering turns gauge, touch/mouse virtual wheel & pedals,
 * parking mirror dip toggle, and live bay clearance helper.
 */
export class TrainingPanel {
  private readonly root = document.createElement('div')
  private readonly stationSelect: HTMLSelectElement
  private readonly tipBanner: HTMLElement
  private readonly tipText: HTMLElement
  private readonly bayBox: HTMLElement
  private readonly bayTitle: HTMLElement
  private readonly bayMetrics: HTMLElement
  private readonly steerLabel: HTMLElement
  private readonly steerFill: HTMLElement
  private readonly holdBtn: HTMLButtonElement
  private readonly mirrorBtn: HTMLButtonElement
  private readonly seatBtn: HTMLButtonElement
  private readonly seatPopover: HTMLElement
  private readonly seatHintEl: HTMLElement
  private readonly wheelToggleBtn: HTMLButtonElement
  private readonly handbrakeBtn: HTMLButtonElement
  private readonly b1Btn: HTMLButtonElement
  private readonly b2Btn: HTMLButtonElement
  private readonly gearButtons = new Map<GearPosition, HTMLButtonElement>()
  private readonly clutchRow: HTMLElement
  private readonly clutchSlider: HTMLInputElement
  private readonly clutchPct: HTMLElement
  private readonly halfClutchBtn: HTMLButtonElement
  private readonly virtualDeck: HTMLElement
  private readonly wheelDisc: HTMLElement
  private readonly gasBtn: HTMLButtonElement
  private readonly brakeBtn: HTMLButtonElement
  private readonly scoreCard: HTMLElement
  private readonly scorePts: HTMLElement
  private readonly scoreBadge: HTMLElement
  private readonly scoreDFlag: HTMLElement
  private readonly scoreTimer: HTMLElement
  private readonly scoreEvent: HTMLElement
  private readonly examStartBtn: HTMLButtonElement
  private readonly demoBtn: HTMLButtonElement
  private readonly unstickBtn: HTMLButtonElement
  private readonly voiceBtn: HTMLButtonElement
  private readonly trafficBtn: HTMLButtonElement
  private readonly emergencyBanner: HTMLElement
  private readonly emergencyText: HTMLElement
  private readonly emergencyBtn: HTMLButtonElement
  private readonly resultBanner: HTMLElement
  private readonly resultTitle: HTMLElement
  private readonly resultReason: HTMLElement
  private readonly resultRetryBtn: HTMLButtonElement
  private readonly deductionList: HTMLUListElement
  private readonly actions: TrainingPanelActions

  private language: Language
  private activeStation: ExamStationId = 'start'
  private voiceMuted = false
  private trafficEnabled = true
  private lastDeductionCount = -1
  private virtualOpen = false
  private draggingWheel = false
  private wheelPointerId = -1
  private wheelLastAngle = 0
  private wheelValue = 0
  private gasPressed = false
  private brakePressed = false
  private lastGasPct = -1
  private lastBrakePct = -1
  private lastSteerKey = ''
  private lastWheelDeg = ''
  private lastBayHtml = ''
  private lastBayTitle = ''
  private hudVisible = false
  private tipFadeTimer = 0
  private tipHideTimer = 0

  constructor(container: HTMLElement, language: Language, actions: TrainingPanelActions) {
    this.language = language
    this.actions = actions
    // Auto-open virtual wheel & pedals on touch/narrow viewports for immediate mobile practice
    this.virtualOpen = typeof window !== 'undefined' && (window.innerWidth <= 768 || navigator.maxTouchPoints > 0)

    this.root.className = 'training-hud'
    this.root.dataset.visible = 'false'
    this.root.lang = language
    this.root.innerHTML = `
      <aside class="exam-score-card" data-status="idle" aria-label="Exam scoreboard">
        <div class="exam-score-head">
          <div class="exam-score-pts">100<small>/100</small></div>
          <div class="exam-score-meta">
            <div class="exam-badge-row">
              <span class="exam-d-flag" hidden title="Đèn báo Tình huống khẩn cấp (ECOTEK D)">D</span>
              <span class="exam-score-badge"></span>
            </div>
            <span class="exam-score-timer">00:00 / 18:00</span>
          </div>
        </div>
        <div class="exam-score-event"></div>
        <div class="exam-score-actions">
          <button type="button" class="exam-action-btn"></button>
          <button type="button" class="exam-demo-btn" aria-pressed="false"></button>
          <button type="button" class="exam-unstick-btn" aria-label="Unstick in place">↺</button>
          <button type="button" class="exam-voice-btn" aria-pressed="true"></button>
        </div>
        <ul class="exam-deductions" hidden></ul>
      </aside>

      <div class="training-top-bar">
        <div class="training-station-row">
          <select class="training-station-select" aria-label="Exam station"></select>
          <button type="button" class="training-chip mirror-dip-btn" aria-pressed="false"></button>
          <button type="button" class="training-chip traffic-toggle-btn" aria-pressed="true"></button>
          <button type="button" class="training-chip wheel-toggle-btn" aria-pressed="${this.virtualOpen}"></button>
          <button type="button" class="training-chip seat-adjust-btn" aria-pressed="false"></button>
        </div>
        <div class="seat-popover" hidden>
          <button type="button" class="seat-step-btn" data-seat="forward:1">W Tiến</button>
          <button type="button" class="seat-step-btn" data-seat="forward:-1">S Lùi</button>
          <button type="button" class="seat-step-btn" data-seat="height:1">↑ Cao</button>
          <button type="button" class="seat-step-btn" data-seat="height:-1">↓ Thấp</button>
          <span class="seat-hint"></span>
        </div>
        <div class="training-tip" hidden>
          <strong class="training-tip-title"></strong>
          <span class="training-tip-text"></span>
        </div>
        <div class="bay-helper" hidden>
          <strong class="bay-title"></strong>
          <div class="bay-metrics"></div>
        </div>
        <div class="emergency-banner" hidden>
          <span class="emergency-text"></span>
          <button type="button" class="emergency-hazard-btn"></button>
        </div>
        <div class="exam-result-banner" data-outcome="failed" role="alert" hidden>
          <div class="exam-result-copy">
            <strong class="exam-result-title"></strong>
            <span class="exam-result-reason"></span>
          </div>
          <button type="button" class="exam-result-retry"></button>
        </div>
      </div>

      <div class="training-steer-dock">
        <div class="steer-header">
          <button type="button" class="steer-mini-btn" data-lock="left"></button>
          <span class="steer-readout"></span>
          <button type="button" class="steer-mini-btn" data-straighten></button>
          <button type="button" class="steer-mini-btn" data-lock="right"></button>
          <button type="button" class="steer-mini-btn hold-steer-btn" aria-pressed="true"></button>
        </div>
        <div class="steer-bar-track" aria-hidden="true">
          <div class="steer-bar-tick" style="left:16.67%"></div>
          <div class="steer-bar-tick" style="left:33.33%"></div>
          <div class="steer-bar-center"></div>
          <div class="steer-bar-tick" style="left:66.67%"></div>
          <div class="steer-bar-tick" style="left:83.33%"></div>
          <div class="steer-bar-fill"></div>
        </div>
        <div class="steer-scale" aria-hidden="true">
          <span>1.5v</span><span>1.0</span><span>0.5</span><span>0°</span><span>0.5</span><span>1.0</span><span>1.5v</span>
        </div>
      </div>

      <div class="training-right-dock">
        <div class="gearbox-card">
          <div class="trans-row" role="group" aria-label="Transmission">
            <button type="button" class="trans-btn" data-trans="B1" aria-pressed="true">B1</button>
            <button type="button" class="trans-btn" data-trans="B2" aria-pressed="false">B2</button>
            <button type="button" class="handbrake-btn" aria-pressed="true"></button>
          </div>
          <div class="gear-row" role="group" aria-label="Gear">
            <button type="button" class="gear-btn" data-gear="P" aria-pressed="false">P</button>
            <button type="button" class="gear-btn" data-gear="R" aria-pressed="false">R</button>
            <button type="button" class="gear-btn" data-gear="N" aria-pressed="false">N</button>
            <button type="button" class="gear-btn" data-gear="D" aria-pressed="true">D</button>
          </div>
          <div class="gear-hint" aria-hidden="true">
            <span class="gear-hint-label"></span>
            <kbd>↑</kbd><kbd>↓</kbd>
          </div>
          <div class="clutch-row" hidden>
            <div class="clutch-head">
              <span class="clutch-label"></span>
              <span class="clutch-pct">0%</span>
              <button type="button" class="half-clutch-btn"></button>
            </div>
            <input type="range" class="clutch-slider" min="0" max="100" value="0" />
          </div>
        </div>
      </div>

      <div class="virtual-deck" ${this.virtualOpen ? '' : 'hidden'}>
        <div class="vwheel-wrap" aria-label="Virtual steering wheel">
          <div class="vwheel-disc">
            <svg class="vwheel-svg" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <defs>
                <linearGradient id="vwRim" x1="16" y1="10" x2="104" y2="110" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stop-color="#3a424f"/>
                  <stop offset="48%" stop-color="#1e232b"/>
                  <stop offset="100%" stop-color="#11151b"/>
                </linearGradient>
                <linearGradient id="vwSilver" x1="20" y1="54" x2="100" y2="92" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stop-color="#cfd6df"/>
                  <stop offset="50%" stop-color="#7c8797"/>
                  <stop offset="100%" stop-color="#48515e"/>
                </linearGradient>
                <radialGradient id="vwHorn" cx="50%" cy="38%" r="60%">
                  <stop offset="0%" stop-color="#333b48"/>
                  <stop offset="100%" stop-color="#14181f"/>
                </radialGradient>
              </defs>
              <!-- Outer leather rim -->
              <circle cx="60" cy="60" r="51" stroke="url(#vwRim)" stroke-width="12"/>
              <circle cx="60" cy="60" r="56.5" stroke="rgba(255,255,255,0.16)" stroke-width="1"/>
              <circle cx="60" cy="60" r="45.2" stroke="rgba(0,0,0,0.55)" stroke-width="1.2"/>
              <!-- Ergonomic 10-and-2 thumb grip bolsters -->
              <path d="M18 42 C21 34 26 28 32 23" stroke="#2d3440" stroke-width="13.5" stroke-linecap="round"/>
              <path d="M102 42 C99 34 94 28 88 23" stroke="#2d3440" stroke-width="13.5" stroke-linecap="round"/>
              <!-- Top 12-o'clock amber-gold center sightline band -->
              <rect x="56.5" y="3.2" width="7" height="12.5" rx="2" fill="#f5c451" stroke="#14181f" stroke-width="1"/>
              <!-- Left & Right sculpted Toyota-style spokes -->
              <path d="M13 55 L43 56 L42 68 L14 66 Z" fill="#1e242d" stroke="#3c4554" stroke-width="1"/>
              <path d="M107 55 L77 56 L78 68 L106 66 Z" fill="#1e242d" stroke="#3c4554" stroke-width="1"/>
              <!-- Subtle multifunction button pods on horizontal spokes -->
              <rect x="23" y="57.5" width="13" height="7" rx="2.5" fill="#12161d" stroke="rgba(255,255,255,0.18)" stroke-width="0.9"/>
              <rect x="84" y="57.5" width="13" height="7" rx="2.5" fill="#12161d" stroke="rgba(255,255,255,0.18)" stroke-width="0.9"/>
              <circle cx="27" cy="61" r="1.1" fill="#8b97a8"/><circle cx="32" cy="61" r="1.1" fill="#8b97a8"/>
              <circle cx="88" cy="61" r="1.1" fill="#8b97a8"/><circle cx="93" cy="61" r="1.1" fill="#8b97a8"/>
              <!-- Bottom 6-o'clock split silver V-spoke -->
              <path d="M47 72 L53 106 L67 106 L73 72 Z" fill="url(#vwSilver)"/>
              <path d="M55.5 78 L58 104 L62 104 L64.5 78 Z" fill="#161b23"/>
              <!-- Central sculpted horn & airbag pad -->
              <path d="M41 53 C41 44 49 41 60 41 C71 41 79 44 79 53 L76 70 C74 77 68 80 60 80 C52 80 46 77 44 70 Z" fill="url(#vwHorn)" stroke="rgba(223,211,188,0.42)" stroke-width="1.4"/>
              <!-- Brushed metallic central oval emblem -->
              <ellipse cx="60" cy="59.5" rx="8.5" ry="5.6" stroke="#dfd3bc" stroke-width="1.35" fill="rgba(255,255,255,0.04)"/>
              <ellipse cx="60" cy="59.5" rx="2.3" ry="5.2" stroke="#dfd3bc" stroke-width="1.1"/>
              <ellipse cx="60" cy="57.4" rx="5.5" ry="1.8" stroke="#dfd3bc" stroke-width="1.05"/>
            </svg>
          </div>
        </div>
        <div class="vpedals">
          <button type="button" class="vpedal vpedal-brake"></button>
          <button type="button" class="vpedal vpedal-gas"></button>
        </div>
      </div>
    `
    container.append(this.root)

    this.stationSelect = this.root.querySelector('.training-station-select')!
    this.tipBanner = this.root.querySelector('.training-tip')!
    this.tipText = this.root.querySelector('.training-tip-text')!
    this.bayBox = this.root.querySelector('.bay-helper')!
    this.bayTitle = this.root.querySelector('.bay-title')!
    this.bayMetrics = this.root.querySelector('.bay-metrics')!
    this.steerLabel = this.root.querySelector('.steer-readout')!
    this.steerFill = this.root.querySelector('.steer-bar-fill')!
    this.holdBtn = this.root.querySelector('.hold-steer-btn')!
    this.mirrorBtn = this.root.querySelector('.mirror-dip-btn')!
    this.seatBtn = this.root.querySelector('.seat-adjust-btn')!
    this.seatPopover = this.root.querySelector('.seat-popover')!
    this.seatHintEl = this.root.querySelector('.seat-hint')!
    this.wheelToggleBtn = this.root.querySelector('.wheel-toggle-btn')!
    this.handbrakeBtn = this.root.querySelector('.handbrake-btn')!
    this.b1Btn = this.root.querySelector('[data-trans="B1"]')!
    this.b2Btn = this.root.querySelector('[data-trans="B2"]')!
    this.clutchRow = this.root.querySelector('.clutch-row')!
    this.clutchSlider = this.root.querySelector('.clutch-slider')!
    this.clutchPct = this.root.querySelector('.clutch-pct')!
    this.halfClutchBtn = this.root.querySelector('.half-clutch-btn')!
    this.virtualDeck = this.root.querySelector('.virtual-deck')!
    this.wheelDisc = this.root.querySelector('.vwheel-disc')!
    this.gasBtn = this.root.querySelector('.vpedal-gas')!
    this.brakeBtn = this.root.querySelector('.vpedal-brake')!
    this.scoreCard = this.root.querySelector('.exam-score-card')!
    this.scorePts = this.root.querySelector('.exam-score-pts')!
    this.scoreBadge = this.root.querySelector('.exam-score-badge')!
    this.scoreDFlag = this.root.querySelector('.exam-d-flag')!
    this.scoreTimer = this.root.querySelector('.exam-score-timer')!
    this.scoreEvent = this.root.querySelector('.exam-score-event')!
    this.examStartBtn = this.root.querySelector('.exam-action-btn')!
    this.demoBtn = this.root.querySelector('.exam-demo-btn')!
    this.unstickBtn = this.root.querySelector('.exam-unstick-btn')!
    this.voiceBtn = this.root.querySelector('.exam-voice-btn')!
    this.trafficBtn = this.root.querySelector('.traffic-toggle-btn')!
    this.emergencyBanner = this.root.querySelector('.emergency-banner')!
    this.emergencyText = this.root.querySelector('.emergency-text')!
    this.emergencyBtn = this.root.querySelector('.emergency-hazard-btn')!
    this.resultBanner = this.root.querySelector('.exam-result-banner')!
    this.resultTitle = this.root.querySelector('.exam-result-title')!
    this.resultReason = this.root.querySelector('.exam-result-reason')!
    this.resultRetryBtn = this.root.querySelector('.exam-result-retry')!
    this.deductionList = this.root.querySelector('.exam-deductions')!

    this.examStartBtn.onclick = () => {
      this.activeStation = 'start'
      this.stationSelect.value = 'start'
      this.showTip()
      this.actions.startExam()
    }
    this.resultRetryBtn.onclick = () => {
      this.activeStation = 'start'
      this.stationSelect.value = 'start'
      this.showTip()
      this.actions.startExam()
    }
    this.demoBtn.onclick = () => this.actions.toggleDemo()
    this.unstickBtn.onclick = () => this.actions.unstickInPlace()
    this.emergencyBtn.onclick = () => this.actions.toggleHazards()
    this.voiceBtn.onclick = () => {
      this.voiceMuted = this.actions.toggleExamVoice()
      this.refreshVoiceLabel()
    }
    this.trafficBtn.onclick = () => {
      this.trafficEnabled = this.actions.toggleTrafficCars()
      this.trafficBtn.setAttribute('aria-pressed', String(this.trafficEnabled))
    }

    for (const g of ['P', 'R', 'N', 'D'] as const) {
      const btn = this.root.querySelector<HTMLButtonElement>(`[data-gear="${g}"]`)!
      btn.onclick = () => this.actions.setGear(g)
      this.gearButtons.set(g, btn)
    }

    this.stationSelect.onchange = () => {
      const id = this.stationSelect.value as ExamStationId
      this.activeStation = id
      this.refreshTip()
      this.actions.selectStation(id)
    }
    this.mirrorBtn.onclick = () => this.actions.toggleMirrorDip()
    this.seatBtn.onclick = () => {
      const open = this.actions.toggleSeatAdjust()
      this.setSeatAdjustOpen(open)
    }
    this.root.querySelectorAll<HTMLButtonElement>('.seat-step-btn').forEach(btn => {
      btn.onclick = () => {
        const [axis, dir] = (btn.dataset.seat ?? '').split(':')
        if ((axis === 'forward' || axis === 'height') && (dir === '1' || dir === '-1')) {
          this.actions.adjustSeat(axis, Number(dir) as -1 | 1)
        }
      }
    })
    this.wheelToggleBtn.onclick = () => {
      this.virtualOpen = !this.virtualOpen
      this.virtualDeck.hidden = !this.virtualOpen
      this.wheelToggleBtn.setAttribute('aria-pressed', String(this.virtualOpen))
    }
    this.root.querySelector<HTMLButtonElement>('[data-lock="left"]')!.onclick = () => this.actions.fullLock('left')
    this.root.querySelector<HTMLButtonElement>('[data-lock="right"]')!.onclick = () => this.actions.fullLock('right')
    this.root.querySelector<HTMLButtonElement>('[data-straighten]')!.onclick = () => this.actions.straightenWheel()
    this.holdBtn.onclick = () => {
      const next = this.holdBtn.getAttribute('aria-pressed') !== 'true'
      this.actions.setHoldSteering(next)
    }
    this.b1Btn.onclick = () => { this.actions.setTransmission('B1'); this.actions.setClutch(undefined) }
    this.b2Btn.onclick = () => this.actions.setTransmission('B2')
    this.handbrakeBtn.onclick = () => this.actions.toggleHandbrake()

    this.clutchSlider.oninput = () => {
      const v = Number(this.clutchSlider.value) / 100
      this.actions.setClutch(v)
    }
    this.halfClutchBtn.onclick = () => {
      const current = Number(this.clutchSlider.value)
      const next = Math.abs(current - 52) < 6 ? 0 : 52
      this.clutchSlider.value = String(next)
      this.actions.setClutch(next === 0 ? undefined : next / 100)
    }

    this.bindVirtualWheel()
    this.bindVirtualPedals()
    this.setLanguage(language)
  }

  private bindVirtualWheel() {
    const wrap = this.root.querySelector<HTMLElement>('.vwheel-wrap')!
    const getAngle = (e: PointerEvent) => {
      const rect = wrap.getBoundingClientRect()
      return Math.atan2(e.clientY - (rect.top + rect.height / 2), e.clientX - (rect.left + rect.width / 2))
    }
    wrap.addEventListener('pointerdown', e => {
      e.preventDefault()
      wrap.setPointerCapture(e.pointerId)
      this.draggingWheel = true
      this.wheelPointerId = e.pointerId
      this.wheelLastAngle = getAngle(e)
    })
    wrap.addEventListener('pointermove', e => {
      if (!this.draggingWheel || e.pointerId !== this.wheelPointerId) return
      const angle = getAngle(e)
      let delta = angle - this.wheelLastAngle
      while (delta > Math.PI) delta -= Math.PI * 2
      while (delta < -Math.PI) delta += Math.PI * 2
      this.wheelLastAngle = angle
      // Turning clockwise (positive screen angle) turns wheel RIGHT (negative steeringInput)
      this.wheelValue = Math.max(-1, Math.min(1, this.wheelValue - delta / (3 * Math.PI)))
      this.actions.setSteeringDirect(this.wheelValue)
    })
    const release = (e: PointerEvent) => {
      if (e.pointerId !== this.wheelPointerId) return
      this.draggingWheel = false
      this.wheelPointerId = -1
    }
    wrap.addEventListener('pointerup', release)
    wrap.addEventListener('pointercancel', release)
  }

  private bindVirtualPedals() {
    const sync = () => this.actions.setVirtualPedals(this.gasPressed ? 0.65 : 0, this.brakePressed ? 0.85 : 0)
    const hook = (btn: HTMLButtonElement, kind: 'gas' | 'brake') => {
      const set = (down: boolean) => {
        if (kind === 'gas') this.gasPressed = down
        else this.brakePressed = down
        btn.setAttribute('aria-pressed', String(down))
        sync()
      }
      btn.addEventListener('pointerdown', e => { e.preventDefault(); btn.setPointerCapture(e.pointerId); set(true) })
      btn.addEventListener('pointerup', () => set(false))
      btn.addEventListener('pointercancel', () => set(false))
      btn.addEventListener('lostpointercapture', () => set(false))
    }
    hook(this.gasBtn, 'gas')
    hook(this.brakeBtn, 'brake')
  }

  setSeatAdjustOpen(open: boolean) {
    this.seatBtn.setAttribute('aria-pressed', String(open))
    this.seatPopover.hidden = !open
  }

  setVisible(visible: boolean) {
    const wasVisible = this.hudVisible
    this.hudVisible = visible
    this.root.dataset.visible = String(visible)
    if (visible && !wasVisible) {
      this.showTip()
    } else if (!visible) {
      this.clearTipTimers()
      this.tipBanner.hidden = true
    }
  }

  setLanguage(language: Language) {
    this.language = language
    const t = labels[language]
    this.root.lang = language
    this.stationSelect.innerHTML = examStations.map(s =>
      `<option value="${s.id}">${language === 'vi' ? s.nameVi : s.nameEn}</option>`,
    ).join('')
    this.stationSelect.value = this.activeStation
    this.stationSelect.setAttribute('aria-label', t.station)
    this.mirrorBtn.textContent = t.mirrorDip
    this.seatBtn.textContent = t.seatAdjust
    this.seatHintEl.textContent = t.seatHint
    this.trafficBtn.textContent = t.trafficCars
    this.trafficBtn.setAttribute('aria-pressed', String(this.trafficEnabled))
    this.unstickBtn.title = t.unstickTitle
    this.unstickBtn.setAttribute('aria-label', t.unstickTitle)
    this.wheelToggleBtn.textContent = t.virtualWheel
    this.root.querySelector<HTMLElement>('[data-lock="left"]')!.textContent = `⟲ ${t.lockLeft}`
    this.root.querySelector<HTMLElement>('[data-lock="right"]')!.textContent = `${t.lockRight} ⟳`
    this.root.querySelector<HTMLElement>('[data-straighten]')!.textContent = `${t.straighten} (F)`
    this.holdBtn.textContent = t.holdSteer
    this.handbrakeBtn.textContent = `${t.handbrake} (Space)`
    this.root.querySelector<HTMLElement>('.gear-hint-label')!.textContent = t.gearHint
    this.root.querySelector<HTMLElement>('.clutch-label')!.textContent = t.clutch
    this.halfClutchBtn.textContent = t.halfClutch
    this.brakeBtn.textContent = t.pedalBrake
    this.gasBtn.textContent = t.pedalGas
    this.root.querySelector<HTMLElement>('.training-tip-title')!.textContent = t.tipTitle
    this.refreshVoiceLabel()
    this.lastDeductionCount = -1
    this.syncTipText()
  }

  private refreshVoiceLabel() {
    const t = labels[this.language]
    this.voiceBtn.textContent = this.voiceMuted ? `🔇` : `🔊`
    this.voiceBtn.title = this.voiceMuted ? t.voiceOff : t.voiceOn
    this.voiceBtn.setAttribute('aria-label', this.voiceMuted ? t.voiceOff : t.voiceOn)
    this.voiceBtn.setAttribute('aria-pressed', String(!this.voiceMuted))
  }

  private clearTipTimers() {
    if (this.tipFadeTimer) { window.clearTimeout(this.tipFadeTimer); this.tipFadeTimer = 0 }
    if (this.tipHideTimer) { window.clearTimeout(this.tipHideTimer); this.tipHideTimer = 0 }
  }

  private syncTipText() {
    const st = examStations.find(s => s.id === this.activeStation) ?? examStations[0]!
    this.tipText.textContent = this.language === 'vi' ? st.tipVi : st.tipEn
  }

  private showTip(holdMs = 4200, fadeMs = 950) {
    this.syncTipText()
    this.clearTipTimers()
    if (!this.hudVisible) {
      this.tipBanner.hidden = true
      return
    }
    this.tipBanner.hidden = false
    this.tipBanner.dataset.state = 'visible'
    this.tipFadeTimer = window.setTimeout(() => {
      this.tipBanner.dataset.state = 'fading'
      this.tipFadeTimer = 0
    }, holdMs)
    this.tipHideTimer = window.setTimeout(() => {
      this.tipBanner.hidden = true
      this.tipBanner.dataset.state = ''
      this.tipHideTimer = 0
    }, holdMs + fadeMs)
  }

  private refreshTip() {
    this.showTip()
  }

  private formatClock(sec: number) {
    const clamped = Math.max(0, Math.floor(sec))
    const mm = String(Math.floor(clamped / 60)).padStart(2, '0')
    const ss = String(clamped % 60).padStart(2, '0')
    return `${mm}:${ss}`
  }

  update(state: CarState, mirrorDip: boolean, bay?: BayHelperReading, exam?: ExamSnapshot, demoActive = false) {
    const t = labels[this.language]
    if (!this.draggingWheel) this.wheelValue = state.steering

    // Live 100-Point Vietnam Exam Scoreboard
    if (exam) {
      this.scoreCard.dataset.status = demoActive && exam.status === 'running' ? 'demo' : exam.status
      const ptsHtml = `${exam.score}<small>/100</small>`
      if (this.scorePts.innerHTML !== ptsHtml) this.scorePts.innerHTML = ptsHtml
      const badgeText =
        exam.waitingForTraffic && exam.status === 'running' ? t.statusWaiting :
        demoActive && exam.status === 'running' ? t.statusDemo :
        exam.status === 'running' ? t.statusRunning :
        exam.status === 'passed' ? t.statusPassed :
        exam.status === 'failed' ? t.statusFailed :
        t.statusIdle
      if (this.scoreBadge.textContent !== badgeText) this.scoreBadge.textContent = badgeText

      // Live Emergency Hazard Alert Banner ("Tình huống nguy hiểm!")
      const emPhase = exam.emergencyPhase
      if (exam.status === 'running' && (emPhase === 'alarm' || emPhase === 'holding' || emPhase === 'cleared')) {
        this.emergencyBanner.hidden = false
        this.emergencyBanner.dataset.phase = emPhase
        const sec = exam.emergencyCountdown.toFixed(1)
        const msg =
          emPhase === 'alarm' ? `${t.emAlarm} (${sec}s)` :
          emPhase === 'holding' ? `${t.emHold} (${sec}s)` :
          `${t.emClear} (${sec}s)`
        if (this.emergencyText.textContent !== msg) this.emergencyText.textContent = msg
        const btnLabel = state.hazardLights ? t.emBtnOff : t.emBtnOn
        if (this.emergencyBtn.textContent !== btnLabel) this.emergencyBtn.textContent = btnLabel
      } else {
        this.emergencyBanner.hidden = true
      }
      const timerText = exam.status === 'running'
        ? `${this.formatClock(exam.elapsedSec)} · ${this.language === 'vi' ? 'Bài' : 'St'} ${this.formatClock(exam.stationElapsedSec)}`
        : `${this.formatClock(exam.elapsedSec)} / ${this.formatClock(exam.maxSec)}`
      if (this.scoreTimer.textContent !== timerText) this.scoreTimer.textContent = timerText
      const emActive = exam.status === 'running' && (exam.emergencyPhase === 'alarm' || exam.emergencyPhase === 'holding')
      this.scoreDFlag.hidden = !emActive

      // Crystal-clear Game Over / Pass banner showing the EXACT failure cause (never leaves player guessing!)
      if (exam.status === 'failed' || exam.status === 'passed') {
        if (this.resultBanner.hidden) this.resultBanner.hidden = false
        if (this.resultBanner.dataset.outcome !== exam.status) this.resultBanner.dataset.outcome = exam.status
        const title = exam.status === 'failed'
          ? (this.language === 'vi' ? `THI TRƯỢT · GAME OVER (${exam.score}/100)` : `EXAM FAILED · GAME OVER (${exam.score}/100)`)
          : (this.language === 'vi' ? `CHÚC MỪNG THI ĐẠT · ${exam.score}/100` : `EXAM PASSED · ${exam.score}/100`)
        const reason = exam.status === 'failed'
          ? (this.language === 'vi'
            ? `Nguyên nhân: ${exam.failReasonVi || exam.lastEventVi}`
            : `Reason: ${exam.failReasonEn || exam.lastEventEn}`)
          : (this.language === 'vi' ? exam.lastEventVi : exam.lastEventEn)
        if (this.resultTitle.textContent !== title) this.resultTitle.textContent = title
        if (this.resultReason.textContent !== reason) this.resultReason.textContent = reason
        if (this.resultRetryBtn.textContent !== t.examRetry) this.resultRetryBtn.textContent = t.examRetry
      } else if (!this.resultBanner.hidden) {
        this.resultBanner.hidden = true
      }
      const eventText = this.language === 'vi' ? exam.lastEventVi : exam.lastEventEn
      if (this.scoreEvent.textContent !== eventText) this.scoreEvent.textContent = eventText
      const btnText = exam.status === 'idle' ? t.examStart : t.examRetry
      if (this.examStartBtn.textContent !== btnText) this.examStartBtn.textContent = btnText
      const demoText = demoActive ? t.demoStop : (exam.status === 'running' ? t.demoResume : t.demoStart)
      if (this.demoBtn.textContent !== demoText) this.demoBtn.textContent = demoText
      this.demoBtn.setAttribute('aria-pressed', String(demoActive))

      if (exam.status === 'running' && exam.currentStation !== this.activeStation) {
        this.activeStation = exam.currentStation
        this.stationSelect.value = exam.currentStation
        this.refreshTip()
      }

      if (this.lastDeductionCount !== exam.deductions.length) {
        this.lastDeductionCount = exam.deductions.length
        if (exam.deductions.length === 0) {
          this.deductionList.hidden = true
          this.deductionList.innerHTML = ''
        } else {
          this.deductionList.hidden = false
          const recent = exam.deductions.slice(-3).reverse()
          this.deductionList.innerHTML = recent.map(d =>
            `<li><span>${this.language === 'vi' ? d.reasonVi : d.reasonEn}</span><strong>-${d.points}</strong></li>`,
          ).join('')
        }
      }
    }

    // Live PHANH / GA bold visual highlight + analog pressure fill (dirty-checked for zero idle DOM thrash!)
    const gasLevel = Math.max(this.gasPressed ? 1 : 0, state.driveDemand)
    const brakeLevel = Math.max(this.brakePressed ? 1 : 0, state.brake)
    const gasPct = Math.round(gasLevel * 100)
    const brakePct = Math.round(brakeLevel * 100)
    if (gasPct !== this.lastGasPct) {
      this.lastGasPct = gasPct
      this.gasBtn.setAttribute('aria-pressed', String(gasLevel > 0.05))
      this.gasBtn.style.setProperty('--pedal-pct', `${gasPct}%`)
    }
    if (brakePct !== this.lastBrakePct) {
      this.lastBrakePct = brakePct
      this.brakeBtn.setAttribute('aria-pressed', String(brakeLevel > 0.05))
      this.brakeBtn.style.setProperty('--pedal-pct', `${brakePct}%`)
    }

    // Steering bar & virtual wheel angle (±540° = ±1.5 full turns) — dirty-checked!
    const text = formatSteeringTurns(state.steering, 540, this.language)
    if (this.steerLabel.textContent !== text) this.steerLabel.textContent = text
    const pct = (Math.abs(state.steering) * 50).toFixed(1)
    const left = state.steering >= 0 ? (50 - Number(pct)).toFixed(1) : '50'
    const steerKey = `${pct}:${left}`
    if (steerKey !== this.lastSteerKey) {
      this.lastSteerKey = steerKey
      this.steerFill.style.width = `${pct}%`
      this.steerFill.style.left = `${left}%`
    }
    if (this.virtualOpen) {
      const wheelDeg = (-state.steering * 540).toFixed(1)
      if (wheelDeg !== this.lastWheelDeg) {
        this.lastWheelDeg = wheelDeg
        this.wheelDisc.style.transform = `rotate(${wheelDeg}deg)`
      }
    }

    const setPressed = (el: HTMLElement, val: boolean) => {
      const str = String(val)
      if (el.getAttribute('aria-pressed') !== str) el.setAttribute('aria-pressed', str)
    }
    setPressed(this.holdBtn, state.steeringHoldMode)
    setPressed(this.mirrorBtn, mirrorDip)
    setPressed(this.handbrakeBtn, state.handbrake)
    setPressed(this.b1Btn, state.transmission === 'B1')
    setPressed(this.b2Btn, state.transmission === 'B2')
    const hideClutch = state.transmission !== 'B2'
    if (this.clutchRow.hidden !== hideClutch) this.clutchRow.hidden = hideClutch
    if (state.transmission === 'B2') {
      const cp = Math.round(state.clutch * 100)
      if (this.clutchPct.textContent !== `${cp}%`) this.clutchPct.textContent = `${cp}%`
      if (document.activeElement !== this.clutchSlider) this.clutchSlider.value = String(cp)
    }

    for (const [g, btn] of this.gearButtons) {
      setPressed(btn, state.gear === g)
    }

    // Live Bay Alignment Helper when near Bài 7 (Ghép dọc) or Bài 10 (Ghép ngang)
    if (bay) {
      if (this.bayBox.hidden) this.bayBox.hidden = false
      const okStr = String(bay.fullyInside)
      if (this.bayBox.dataset.ok !== okStr) this.bayBox.dataset.ok = okStr
      const bayTitle = bay.fullyInside
        ? `${bay.kind === 'vertical' ? t.bayVertical : t.bayParallel} · ${t.bayOk}`
        : (bay.kind === 'vertical' ? t.bayVertical : t.bayParallel)
      if (bayTitle !== this.lastBayTitle) {
        this.lastBayTitle = bayTitle
        this.bayTitle.textContent = bayTitle
      }
      const fmt = (label: string, cm: number) =>
        `<span class="bay-pill ${cm < 0 ? 'is-over' : cm < 20 ? 'is-tight' : ''}">${label}: ${cm} cm</span>`
      const bayHtml = `${fmt(t.bayLeft, bay.leftCm)}${fmt(t.bayRight, bay.rightCm)}${fmt(t.bayBack, bay.backCm)}<span class="bay-pill">${t.bayAngle}: ${bay.angleErrorDeg}°</span>`
      if (bayHtml !== this.lastBayHtml) {
        this.lastBayHtml = bayHtml
        this.bayMetrics.innerHTML = bayHtml
      }
    } else if (!this.bayBox.hidden) {
      this.bayBox.hidden = true
      this.lastBayHtml = ''
      this.lastBayTitle = ''
    }
  }

  dispose() {
    this.clearTipTimers()
    this.root.remove()
  }
}
