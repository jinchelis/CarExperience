import type { CarState, GearPosition, TransmissionMode } from '../car/CarState'
import { formatSteeringTurns } from '../car/TrainingSteering'
import { examStations, type BayHelperReading, type ExamStationId } from '../world/ExamCourseData'
import type { Language } from './i18n'

export interface TrainingPanelActions {
  selectStation(id: ExamStationId): void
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
  quickLook(preset: 'front' | 'left-bpillar' | 'right-mirror'): void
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
    virtualWheel: 'Vô lăng ảo',
    mirrorDip: 'Cụp gương lùi',
    lookBPillar: 'Cột B (Z)',
    lookRightMirror: 'Gương phải (V)',
    clutch: 'Chân côn (B2)',
    halfClutch: 'Nửa côn',
    pedalBrake: 'PHANH',
    pedalGas: 'GA',
    switchScenic: 'Đổi sang Phố Nhật SLS',
    bayVertical: 'Căn chuồng dọc',
    bayParallel: 'Căn chuồng ngang',
    bayOk: 'GỌN TRONG CHUỒNG',
    bayLeft: 'Trái',
    bayRight: 'Phải',
    bayBack: 'Sau',
    bayAngle: 'Lệch',
    tipTitle: 'Điểm canh',
    b1Hint: 'B1 · Tự bò ~4.5 km/h',
    b2Hint: 'B2 · Đỡ côn + Phanh tay',
  },
  en: {
    station: 'Exam Station',
    handbrake: 'Handbrake',
    holdSteer: 'Hold Steer',
    straighten: 'Straighten',
    lockLeft: 'Full Left',
    lockRight: 'Full Right',
    virtualWheel: 'Virtual Wheel',
    mirrorDip: 'Dip Mirrors',
    lookBPillar: 'B-Pillar (Z)',
    lookRightMirror: 'Right Mirror (V)',
    clutch: 'Clutch (B2)',
    halfClutch: 'Half-Clutch',
    pedalBrake: 'BRAKE',
    pedalGas: 'GAS',
    switchScenic: 'Switch to Sakura SLS',
    bayVertical: 'Vertical Bay Helper',
    bayParallel: 'Parallel Bay Helper',
    bayOk: 'CLEAR INSIDE BAY',
    bayLeft: 'L',
    bayRight: 'R',
    bayBack: 'Rear',
    bayAngle: 'Angle',
    tipTitle: 'Sightline Tip',
    b1Hint: 'B1 · Auto Creep ~4.5 km/h',
    b2Hint: 'B2 · Half-Clutch & Hill Hold',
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
  private readonly actions: TrainingPanelActions

  private language: Language
  private activeStation: ExamStationId = 'start'
  private virtualOpen = false
  private draggingWheel = false
  private wheelPointerId = -1
  private wheelLastAngle = 0
  private wheelValue = 0
  private gasPressed = false
  private brakePressed = false

  constructor(container: HTMLElement, language: Language, actions: TrainingPanelActions) {
    this.language = language
    this.actions = actions
    // Auto-open virtual wheel & pedals on touch/narrow viewports for immediate mobile practice
    this.virtualOpen = typeof window !== 'undefined' && (window.innerWidth <= 768 || navigator.maxTouchPoints > 0)

    this.root.className = 'training-hud'
    this.root.dataset.visible = 'false'
    this.root.lang = language
    this.root.innerHTML = `
      <div class="training-top-bar">
        <div class="training-station-row">
          <select class="training-station-select" aria-label="Exam station"></select>
          <button type="button" class="training-chip mirror-dip-btn" aria-pressed="false"></button>
          <button type="button" class="training-chip look-bpillar-btn"></button>
          <button type="button" class="training-chip look-right-btn"></button>
          <button type="button" class="training-chip wheel-toggle-btn" aria-pressed="${this.virtualOpen}"></button>
          <button type="button" class="training-chip switch-scenic-btn"></button>
        </div>
        <div class="training-tip">
          <strong class="training-tip-title"></strong>
          <span class="training-tip-text"></span>
        </div>
        <div class="bay-helper" hidden>
          <strong class="bay-title"></strong>
          <div class="bay-metrics"></div>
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
          <div class="steer-bar-center"></div>
          <div class="steer-bar-fill"></div>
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
            <div class="vwheel-marker"></div>
            <div class="vwheel-hub"></div>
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
    const bindGlance = (selector: string, preset: 'left-bpillar' | 'right-mirror') => {
      const btn = this.root.querySelector<HTMLButtonElement>(selector)!
      btn.addEventListener('pointerdown', () => this.actions.quickLook(preset))
      btn.addEventListener('pointerup', () => this.actions.quickLook('front'))
      btn.addEventListener('pointerleave', () => this.actions.quickLook('front'))
    }
    bindGlance('.look-bpillar-btn', 'left-bpillar')
    bindGlance('.look-right-btn', 'right-mirror')
    this.wheelToggleBtn.onclick = () => {
      this.virtualOpen = !this.virtualOpen
      this.virtualDeck.hidden = !this.virtualOpen
      this.wheelToggleBtn.setAttribute('aria-pressed', String(this.virtualOpen))
    }
    this.root.querySelector<HTMLButtonElement>('.switch-scenic-btn')!.onclick = () => this.actions.switchExperienceMode()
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

  setVisible(visible: boolean) {
    this.root.dataset.visible = String(visible)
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
    this.root.querySelector<HTMLElement>('.look-bpillar-btn')!.textContent = t.lookBPillar
    this.root.querySelector<HTMLElement>('.look-right-btn')!.textContent = t.lookRightMirror
    this.wheelToggleBtn.textContent = t.virtualWheel
    this.root.querySelector<HTMLElement>('.switch-scenic-btn')!.textContent = t.switchScenic
    this.root.querySelector<HTMLElement>('[data-lock="left"]')!.textContent = `⟲ ${t.lockLeft}`
    this.root.querySelector<HTMLElement>('[data-lock="right"]')!.textContent = `${t.lockRight} ⟳`
    this.root.querySelector<HTMLElement>('[data-straighten]')!.textContent = `${t.straighten} (F)`
    this.holdBtn.textContent = t.holdSteer
    this.handbrakeBtn.textContent = `${t.handbrake} (Space)`
    this.root.querySelector<HTMLElement>('.clutch-label')!.textContent = t.clutch
    this.halfClutchBtn.textContent = t.halfClutch
    this.brakeBtn.textContent = t.pedalBrake
    this.gasBtn.textContent = t.pedalGas
    this.root.querySelector<HTMLElement>('.training-tip-title')!.textContent = t.tipTitle
    this.refreshTip()
  }

  private refreshTip() {
    const st = examStations.find(s => s.id === this.activeStation) ?? examStations[0]!
    this.tipText.textContent = this.language === 'vi' ? st.tipVi : st.tipEn
    this.tipBanner.hidden = false
  }

  update(state: CarState, mirrorDip: boolean, bay?: BayHelperReading) {
    const t = labels[this.language]
    if (!this.draggingWheel) this.wheelValue = state.steering

    // Steering bar & virtual wheel angle (±540° = ±1.5 full turns)
    const text = formatSteeringTurns(state.steering, 540, this.language)
    if (this.steerLabel.textContent !== text) this.steerLabel.textContent = text
    const pct = Math.abs(state.steering) * 50
    this.steerFill.style.width = `${pct.toFixed(1)}%`
    this.steerFill.style.left = state.steering >= 0 ? `${(50 - pct).toFixed(1)}%` : '50%'
    this.wheelDisc.style.transform = `rotate(${(-state.steering * 540).toFixed(1)}deg)`

    this.holdBtn.setAttribute('aria-pressed', String(state.steeringHoldMode))
    this.mirrorBtn.setAttribute('aria-pressed', String(mirrorDip))
    this.handbrakeBtn.setAttribute('aria-pressed', String(state.handbrake))
    this.b1Btn.setAttribute('aria-pressed', String(state.transmission === 'B1'))
    this.b2Btn.setAttribute('aria-pressed', String(state.transmission === 'B2'))
    this.clutchRow.hidden = state.transmission !== 'B2'
    if (state.transmission === 'B2') {
      const cp = Math.round(state.clutch * 100)
      if (this.clutchPct.textContent !== `${cp}%`) this.clutchPct.textContent = `${cp}%`
      if (document.activeElement !== this.clutchSlider) this.clutchSlider.value = String(cp)
    }

    for (const [g, btn] of this.gearButtons) {
      btn.setAttribute('aria-pressed', String(state.gear === g))
    }

    // Live Bay Alignment Helper when near Bài 7 (Ghép dọc) or Bài 10 (Ghép ngang)
    if (bay) {
      this.bayBox.hidden = false
      this.bayBox.dataset.ok = String(bay.fullyInside)
      this.bayTitle.textContent = bay.fullyInside
        ? `${bay.kind === 'vertical' ? t.bayVertical : t.bayParallel} · ${t.bayOk}`
        : (bay.kind === 'vertical' ? t.bayVertical : t.bayParallel)
      const fmt = (label: string, cm: number) =>
        `<span class="bay-pill ${cm < 0 ? 'is-over' : cm < 20 ? 'is-tight' : ''}">${label}: ${cm} cm</span>`
      this.bayMetrics.innerHTML = `${fmt(t.bayLeft, bay.leftCm)}${fmt(t.bayRight, bay.rightCm)}${fmt(t.bayBack, bay.backCm)}<span class="bay-pill">${t.bayAngle}: ${bay.angleErrorDeg}°</span>`
    } else {
      this.bayBox.hidden = true
    }
  }

  dispose() {
    this.root.remove()
  }
}
