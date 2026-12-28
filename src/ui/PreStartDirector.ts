import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import type { TimeOfDay } from '../core/SceneManager'
import { copy, type Language } from './i18n'

export type PreStartPhase = 'loading' | 'gallery' | 'flyin' | 'active'
export type ExperienceMode = 'exam' | 'scenic'

interface PreStartCallbacks {
  onStart(): void
  onOpenControls(device?: 'keyboard' | 'xbox' | 'wheel'): void
  onOpenSettings(): void
  onOpenGuidePolicy(): void
  onLanguageChange(lang: Language): void
  onTimePreview(time: TimeOfDay): void
  onModeChange(mode: ExperienceMode): void
}

const slsSilhouetteSvg = `
<svg class="prestart-silhouette" viewBox="0 0 360 110" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path class="sls-line" d="M24 76 C22 69 27 62 40 59 L108 49 C125 46 146 31 174 27 C205 23 238 26 266 36 C284 43 299 51 317 55 C330 58 337 64 337 73 L334 79 L302 79 C300 66 290 57 276 57 C262 57 252 66 250 79 L118 79 C116 66 106 57 92 57 C78 57 68 66 66 79 L34 79 Z" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
  <path class="sls-line sls-accent" d="M138 47 C156 36 177 32 204 32 C226 32 246 36 261 45 L196 47 Z" stroke="currentColor" stroke-width="1.2" opacity=".7"/>
  <circle cx="92" cy="79" r="18" stroke="currentColor" stroke-width="1.5"/>
  <circle cx="92" cy="79" r="8" stroke="currentColor" stroke-width="1" opacity=".6"/>
  <circle cx="276" cy="79" r="18" stroke="currentColor" stroke-width="1.5"/>
  <circle cx="276" cy="79" r="8" stroke="currentColor" stroke-width="1" opacity=".6"/>
  <line x1="16" y1="97" x2="344" y2="97" stroke="currentColor" stroke-width="1" opacity=".28"/>
</svg>
`

const modeCopy = {
  en: {
    examTab: 'VN Driving Exam',
    scenicTab: 'Sakura Canal',
    examPlate: 'VIETNAM CLASS B · 11-STATION EXAM GROUNDS',
    examEyebrow: '2014 TOYOTA COROLLA E180 · B-CLASS TRAINER',
    examBrand: 'Vietnam Driving',
    examModel: 'Class B Exam',
    examSubtitle: '11 Official Sa-Hình Stations · Live Mirrors & Precision Steering',
    examCta: 'Enter Exam Grounds',
    examLoading: 'Preparing Practice Sedan & Exam Grounds…',
  },
  vi: {
    examTab: 'Sân Sát Hạch VN',
    scenicTab: 'Kênh Sakura',
    examPlate: 'SÁT HẠCH LÁI XE HẠNG B · VIỆT NAM',
    examEyebrow: 'TOYOTA COROLLA E180 · ĐIỂM CANH CHUẨN VIOS',
    examBrand: 'Sân Sát Hạch',
    examModel: 'Hạng B',
    examSubtitle: '11 Bài Sa Hình Chuẩn VN · Gương Chiếu Hậu Thật & Ghép Dọc / Ngang',
    examCta: 'Vào Sân Tập Lái',
    examLoading: 'Đang chuẩn bị xe tập lái & sân sa hình…',
  },
} as const

/**
 * Architectural gallery Pre-Start + live 3D camera fly-in for both
 * Vietnam B-Class Driving Exam Grounds and Sakura Canal SLS AMG modes.
 */
export class PreStartDirector {
  phase: PreStartPhase = 'loading'
  readonly camera = new PerspectiveCamera(38, 1, 0.2, 800)
  private readonly root = document.createElement('section')
  private readonly statusText: HTMLElement
  private readonly progressFill: HTMLElement
  private readonly progressTrack: HTMLElement
  private readonly startButton: HTMLButtonElement
  private readonly controlsButton: HTMLButtonElement
  private readonly langButton: HTMLButtonElement
  private readonly skipButton: HTMLButtonElement
  private readonly timeButtons: Map<TimeOfDay, HTMLButtonElement> = new Map()
  private readonly modeButtons: Map<ExperienceMode, HTMLButtonElement> = new Map()
  private readonly eyebrowEl: HTMLElement
  private readonly titleBrandEl: HTMLElement
  private readonly titleModelEl: HTMLElement
  private readonly subtitleEl: HTMLElement
  private readonly plateEl: HTMLElement
  private readonly callbacks: PreStartCallbacks

  private language: Language
  private mode: ExperienceMode
  private elapsed = 0
  private flyinTime = 0
  private readonly flyinDuration = 2.2
  private readonly reducedMotion: boolean
  private skipFlyin = false

  private readonly galleryAnchor = new Vector3()
  private readonly galleryLookAt = new Vector3()
  private readonly flyStartPos = new Vector3()
  private readonly flyStartTarget = new Vector3()
  private readonly flyMidPos1 = new Vector3()
  private readonly flyMidPos2 = new Vector3()
  private readonly flyMidTarget = new Vector3()
  private readonly currentPos = new Vector3()
  private readonly currentTarget = new Vector3()

  constructor(container: HTMLElement, language: Language, mode: ExperienceMode, callbacks: PreStartCallbacks) {
    this.language = language
    this.mode = mode
    this.callbacks = callbacks
    this.reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    this.configureCameraAnchors(mode)

    this.root.className = 'prestart'
    this.root.dataset.phase = 'loading'
    this.root.dataset.expMode = mode
    this.root.setAttribute('aria-label', 'Driving Experience')
    this.root.innerHTML = `
      <div class="prestart-topbar">
        <span class="prestart-plate"></span>
        <div class="prestart-top-actions">
          <div class="prestart-modes" role="group" aria-label="Experience mode">
            <button type="button" data-mode="exam" aria-pressed="${mode === 'exam'}"></button>
            <button type="button" data-mode="scenic" aria-pressed="${mode === 'scenic'}" hidden></button>
          </div>
          <button type="button" class="prestart-lang prestart-guide-btn" aria-label="Guide and policy">ℹ</button>
          <button type="button" class="prestart-lang prestart-settings" aria-label="Graphics settings">⚙</button>
          <button type="button" class="prestart-lang" aria-label="Switch language"></button>
        </div>
      </div>
      <div class="prestart-stage">
        <div class="prestart-frame">
          <span class="prestart-corner tl" aria-hidden="true"></span>
          <span class="prestart-corner tr" aria-hidden="true"></span>
          <span class="prestart-corner bl" aria-hidden="true"></span>
          <span class="prestart-corner br" aria-hidden="true"></span>
          ${mode === 'exam' ? `
            <figure class="prestart-hero-media">
              <img class="prestart-hero-photo" src="${import.meta.env.BASE_URL}images/prestart-exam-hero.jpg" alt="Toyota Vios / Corolla trainer on Vietnam B1/B2 driving exam course" decoding="async" />
              <figcaption class="prestart-hero-caption">
                <span class="prestart-hero-tag"></span>
                <span class="prestart-hero-meta"></span>
              </figcaption>
            </figure>
          ` : ''}
          <div class="prestart-loader">
            ${slsSilhouetteSvg}
            <div class="prestart-progress-track"><div class="prestart-progress-fill"></div></div>
            <p class="prestart-status" role="status" aria-live="polite"></p>
          </div>
        </div>
      </div>
      <div class="prestart-editorial">
        <p class="prestart-eyebrow"></p>
        <h1 class="prestart-title"><span class="prestart-brand"></span> <strong class="prestart-model"></strong></h1>
        <p class="prestart-subtitle"></p>
        <div class="prestart-actions">
          <button type="button" class="prestart-cta" disabled></button>
        </div>
        <div class="prestart-meta">
          <div class="prestart-moods" role="group" aria-label="Atmosphere preview">
            <button type="button" data-time="day" aria-pressed="true"></button>
            <button type="button" data-time="dusk" aria-pressed="false"></button>
            <button type="button" data-time="night" aria-pressed="false"></button>
          </div>
          <span class="prestart-dot" aria-hidden="true"></span>
          <button type="button" class="prestart-link"></button>
          <details class="prestart-xbox-dd">
            <summary class="prestart-xbox-summary">
              <span class="prestart-xbox-label"></span>
              <span class="prestart-xbox-chev" aria-hidden="true">▾</span>
            </summary>
            <div class="prestart-xbox-pop">
              <div class="prestart-xbox-head">
                <strong class="prestart-xbox-head-title"></strong>
                <button type="button" class="prestart-xbox-full"></button>
              </div>
              <div class="prestart-xbox-grid">
                <div class="veh-xbox-row"><kbd class="kbd-xbox">LS ◀▶</kbd><span data-px-vi="Vần lái Vios (±1.5 vòng)" data-px-en="Vios ±1.5-turn steer">Vần lái Vios (±1.5 vòng)</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">R3</kbd><span data-px-vi="Trả thẳng lái (0°)" data-px-en="Straighten wheel (0°)">Trả thẳng lái (0°)</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">LT / RT</kbd><span data-px-vi="Phanh (Trái) / Ga (Phải)" data-px-en="Brake (L) / Gas (R)">Phanh (Trái) / Ga (Phải)</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">↑↓ · Y/X</kbd><span data-px-vi="Số P / R / N / D" data-px-en="Shift P / R / N / D">Số P / R / N / D</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">B</kbd><span data-px-vi="Phanh tay (Đề-pa)" data-px-en="Handbrake">Phanh tay (Đề-pa)</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">LB / RB</kbd><span data-px-vi="Xi-nhan Trái / Phải" data-px-en="Left / Right signals">Xi-nhan Trái / Phải</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">Menu</kbd><span data-px-vi="Đèn khẩn cấp (Hazard)" data-px-en="Hazard lights">Đèn khẩn cấp (Hazard)</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">◀ / ▶</kbd><span data-px-vi="Liếc 90° Cột B / Gương P" data-px-en="90° B-Pillar / Right mirror">Liếc 90° Cột B / Gương P</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">A</kbd><span data-px-vi="Nửa côn 50% (Số sàn)" data-px-en="Half-Clutch 50% (Manual)">Nửa côn 50% (Số sàn)</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">L3</kbd><span data-px-vi="Đề nổ / Tắt máy (Start)" data-px-en="Engine Start / Stop">Đề nổ / Tắt máy (Start)</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">RS↓</kbd><span data-px-vi="Rà côn tuyến tính (Số sàn)" data-px-en="Analog clutch (Manual)">Rà côn tuyến tính (Số sàn)</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">View</kbd><span data-px-vi="Đổi góc camera" data-px-en="Switch camera">Đổi góc camera</span></div>
              </div>
              <p class="prestart-xbox-note"></p>
            </div>
          </details>
        </div>
      </div>
      <button type="button" class="prestart-skip" hidden></button>
    `

    container.append(this.root)
    this.plateEl = this.root.querySelector('.prestart-plate')!
    this.eyebrowEl = this.root.querySelector('.prestart-eyebrow')!
    this.titleBrandEl = this.root.querySelector('.prestart-brand')!
    this.titleModelEl = this.root.querySelector('.prestart-model')!
    this.subtitleEl = this.root.querySelector('.prestart-subtitle')!
    this.statusText = this.root.querySelector('.prestart-status')!
    this.progressFill = this.root.querySelector('.prestart-progress-fill')!
    this.progressTrack = this.root.querySelector('.prestart-progress-track')!
    this.startButton = this.root.querySelector('.prestart-cta')!
    this.controlsButton = this.root.querySelector('.prestart-link')!
    this.langButton = this.root.querySelector('.prestart-lang:not(.prestart-settings):not(.prestart-guide-btn)')!
    const guideBtn = this.root.querySelector<HTMLButtonElement>('.prestart-guide-btn')!
    guideBtn.onclick = event => {
      event.stopPropagation()
      this.callbacks.onOpenGuidePolicy()
    }
    const settingsBtn = this.root.querySelector<HTMLButtonElement>('.prestart-settings')!
    settingsBtn.onclick = event => {
      event.stopPropagation()
      this.callbacks.onOpenSettings()
    }
    this.skipButton = this.root.querySelector('.prestart-skip')!

    for (const time of ['day', 'dusk', 'night'] as const) {
      const btn = this.root.querySelector<HTMLButtonElement>(`[data-time="${time}"]`)!
      btn.onclick = () => this.callbacks.onTimePreview(time)
      this.timeButtons.set(time, btn)
    }
    for (const m of ['exam', 'scenic'] as const) {
      const btn = this.root.querySelector<HTMLButtonElement>(`[data-mode="${m}"]`)!
      btn.onclick = () => {
        if (m !== this.mode) this.callbacks.onModeChange(m)
      }
      this.modeButtons.set(m, btn)
    }

    this.startButton.onclick = () => this.beginFlyin()
    this.controlsButton.onclick = () => this.callbacks.onOpenControls('keyboard')
    const xboxFullBtn = this.root.querySelector<HTMLButtonElement>('.prestart-xbox-full')
    if (xboxFullBtn) {
      xboxFullBtn.onclick = () => {
        const dd = this.root.querySelector<HTMLDetailsElement>('.prestart-xbox-dd')
        if (dd) dd.open = false
        this.callbacks.onOpenControls('xbox')
      }
    }
    this.langButton.onclick = () => this.callbacks.onLanguageChange(this.language === 'en' ? 'vi' : 'en')
    this.skipButton.onclick = () => this.completeImmediately()

    this.setLanguage(language)
    this.camera.position.copy(this.galleryAnchor)
    this.camera.lookAt(this.galleryLookAt)

    window.addEventListener('keydown', this.onKeyDown)
  }

  private configureCameraAnchors(mode: ExperienceMode) {
    if (mode === 'exam') {
      // Elevated overlook across the authentic bottom straight (Start, Pedestrian, 10% Đề-pa ramp & 2-lane markings)
      this.galleryAnchor.set(-22, 24, 70)
      this.galleryLookAt.set(-24, 1.2, 42)
      this.flyMidPos1.set(-38, 16, 56)
      this.flyMidPos2.set(-57, 10, 46)
      this.flyMidTarget.set(-51, 1.2, 45.8)
    } else {
      // Overlook above Sakura Canal & Bridge looking toward the town & SLS
      this.galleryAnchor.set(78, 18.5, 76)
      this.galleryLookAt.set(45, 2.6, 46)
      this.flyMidPos1.set(50, 12.5, 52)
      this.flyMidPos2.set(22, 13.5, 29)
      this.flyMidTarget.set(18, 1.4, 24)
    }
  }

  get blocksDrivingInput() { return this.phase === 'loading' || this.phase === 'gallery' }
  get controlsCamera() { return this.phase === 'gallery' || this.phase === 'flyin' }

  setLanguage(language: Language) {
    this.language = language
    const t = copy[language]
    const mc = modeCopy[language]
    this.root.lang = language
    this.modeButtons.get('exam')!.textContent = mc.examTab
    this.modeButtons.get('scenic')!.textContent = mc.scenicTab

    if (this.mode === 'exam') {
      this.plateEl.textContent = mc.examPlate
      this.eyebrowEl.textContent = mc.examEyebrow
      this.titleBrandEl.textContent = mc.examBrand
      this.titleModelEl.textContent = mc.examModel
      this.subtitleEl.textContent = mc.examSubtitle
      this.startButton.textContent = mc.examCta
    } else {
      this.plateEl.textContent = t.plate
      this.eyebrowEl.textContent = t.eyebrow
      this.titleBrandEl.textContent = t.brand
      this.titleModelEl.textContent = t.model
      this.subtitleEl.textContent = t.subtitle
      this.startButton.textContent = t.startCta
    }

    this.controlsButton.textContent = t.controlsLink
    const vi = language === 'vi'
    const xbLabel = this.root.querySelector<HTMLElement>('.prestart-xbox-label')
    const xbHead = this.root.querySelector<HTMLElement>('.prestart-xbox-head-title')
    const xbFull = this.root.querySelector<HTMLElement>('.prestart-xbox-full')
    const xbNote = this.root.querySelector<HTMLElement>('.prestart-xbox-note')
    if (xbLabel) xbLabel.textContent = vi ? 'Tay cầm' : 'Gamepad'
    if (xbHead) xbHead.textContent = vi ? 'Phím Tay Cầm' : 'Gamepad Controls'
    if (xbFull) xbFull.textContent = vi ? 'Bảng đầy đủ →' : 'Full guide →'
    if (xbNote) xbNote.textContent = vi
      ? 'Hỗ trợ Tay cầm PC / XInput · cũng hỗ trợ Vô lăng + 3 bàn đạp USB'
      : 'Supports PC / XInput Gamepads · also supports USB Racing Wheels & 3-Pedal rigs'
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-px-vi]')) {
      const txt = vi ? el.dataset.pxVi : el.dataset.pxEn
      if (txt) el.textContent = txt
    }
    const guideBtn = this.root.querySelector<HTMLButtonElement>('.prestart-guide-btn')
    if (guideBtn) {
      guideBtn.textContent = language === 'vi' ? 'Hướng dẫn & Chính sách' : 'Guide & Policy'
      guideBtn.title = language === 'vi' ? 'Xem lại Hướng dẫn sử dụng & Chính sách' : 'Re-read User Guide & Policy'
    }
    const heroTag = this.root.querySelector<HTMLElement>('.prestart-hero-tag')
    const heroMeta = this.root.querySelector<HTMLElement>('.prestart-hero-meta')
    if (heroTag) heroTag.textContent = language === 'vi' ? 'SÂN SA HÌNH CHUẨN QCVN' : 'OFFICIAL QCVN COURSE'
    if (heroMeta) heroMeta.textContent = language === 'vi' ? '11 Bài Liên Hoàn · Chấm Điểm 100/100' : '11 Stations · 100-Point Scoring'
    this.langButton.textContent = language === 'en' ? 'VI' : 'EN'
    this.skipButton.textContent = t.skipFlyin
    this.timeButtons.get('day')!.textContent = t.timeDay
    this.timeButtons.get('dusk')!.textContent = t.timeDusk
    this.timeButtons.get('night')!.textContent = t.timeNight
    if (this.phase === 'loading' && !this.statusText.dataset.error) {
      this.statusText.textContent = this.mode === 'exam' ? mc.examLoading : t.loadingCar
    }
  }

  setTimeOfDay(time: TimeOfDay) {
    for (const [key, btn] of this.timeButtons) {
      btn.setAttribute('aria-pressed', String(key === time))
    }
  }

  setProgress(event: ProgressEvent) {
    if (this.phase !== 'loading') return
    const label = this.mode === 'exam' ? modeCopy[this.language].examLoading : copy[this.language].loadingCar
    if (event.lengthComputable && event.total > 0) {
      const pct = Math.min(96, Math.round(event.loaded / event.total * 100))
      this.progressFill.style.width = `${pct}%`
      this.statusText.textContent = `${label} ${pct}%`
    } else {
      this.progressFill.style.width = '68%'
      this.statusText.textContent = `${label} ${(event.loaded / 1e6).toFixed(1)} MB`
    }
  }

  setWorldStage() {
    if (this.phase !== 'loading') return
    this.progressFill.style.width = '92%'
    this.statusText.textContent = this.mode === 'exam' ? modeCopy[this.language].examLoading : copy[this.language].loadingWorld
  }

  setReady() {
    if (this.phase !== 'loading') return
    this.progressFill.style.width = '100%'
    this.phase = 'gallery'
    this.root.dataset.phase = 'gallery'
    this.startButton.disabled = false
    this.elapsed = 0
  }

  setError() {
    this.statusText.dataset.error = 'true'
    this.statusText.classList.add('is-error')
    this.statusText.textContent = copy[this.language].loadingError
    this.progressTrack.hidden = true
  }

  replay() {
    this.phase = 'gallery'
    this.root.hidden = false
    this.root.dataset.phase = 'gallery'
    this.skipButton.hidden = true
    this.startButton.disabled = false
    this.elapsed = 0
  }

  setSkipFlyin(skip: boolean) {
    this.skipFlyin = skip
  }

  beginFlyin() {
    if (this.phase !== 'gallery') return
    this.callbacks.onStart()
    if (this.reducedMotion || this.skipFlyin) {
      this.completeImmediately()
      return
    }
    this.phase = 'flyin'
    this.flyinTime = 0
    this.flyStartPos.copy(this.camera.position)
    this.flyStartTarget.copy(this.currentTarget)
    this.root.dataset.phase = 'flyin'
    this.skipButton.hidden = false
  }

  completeImmediately() {
    if (this.phase === 'active') return
    this.phase = 'active'
    this.root.dataset.phase = 'active'
    this.skipButton.hidden = true
    window.setTimeout(() => {
      if (this.phase === 'active') this.root.hidden = true
    }, 520)
  }

  resize(aspect: number) {
    this.camera.aspect = Math.max(0.01, aspect)
    this.camera.updateProjectionMatrix()
  }

  update(delta: number, destinationCamera: PerspectiveCamera, destinationTarget: Vector3) {
    const dt = Math.min(Math.max(delta, 0), 0.1)
    if (this.phase === 'gallery' || this.phase === 'loading') {
      this.elapsed += dt
      const swayX = Math.sin(this.elapsed * 0.24) * 3.4
      const swayY = Math.sin(this.elapsed * 0.18 + 0.9) * 0.65
      const swayZ = Math.cos(this.elapsed * 0.20) * 2.2
      this.currentPos.set(this.galleryAnchor.x + swayX, this.galleryAnchor.y + swayY, this.galleryAnchor.z + swayZ)
      this.currentTarget.set(this.galleryLookAt.x + swayX * 0.22, this.galleryLookAt.y, this.galleryLookAt.z + swayZ * 0.18)
      this.camera.position.copy(this.currentPos)
      this.camera.fov = 38
      this.camera.updateProjectionMatrix()
      this.camera.lookAt(this.currentTarget)
      return
    }
    if (this.phase === 'flyin') {
      this.flyinTime += dt
      const u = MathUtils.clamp(this.flyinTime / this.flyinDuration, 0, 1)
      const t = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2
      const inv = 1 - t
      const p0 = this.flyStartPos
      const p1 = this.flyMidPos1
      const p2 = this.flyMidPos2
      const p3 = destinationCamera.position
      this.currentPos.set(
        inv * inv * inv * p0.x + 3 * inv * inv * t * p1.x + 3 * inv * t * t * p2.x + t * t * t * p3.x,
        inv * inv * inv * p0.y + 3 * inv * inv * t * p1.y + 3 * inv * t * t * p2.y + t * t * t * p3.y,
        inv * inv * inv * p0.z + 3 * inv * inv * t * p1.z + 3 * inv * t * t * p2.z + t * t * t * p3.z,
      )
      const t0 = this.flyStartTarget
      const t1 = this.flyMidTarget
      const t2 = destinationTarget
      this.currentTarget.set(
        inv * inv * t0.x + 2 * inv * t * t1.x + t * t * t2.x,
        inv * inv * t0.y + 2 * inv * t * t1.y + t * t * t2.y,
        inv * inv * t0.z + 2 * inv * t * t1.z + t * t * t2.z,
      )
      this.camera.position.copy(this.currentPos)
      this.camera.fov = MathUtils.lerp(38, destinationCamera.fov, t)
      this.camera.updateProjectionMatrix()
      this.camera.lookAt(this.currentTarget)
      if (u >= 1) this.completeImmediately()
    }
  }

  private onKeyDown = (event: KeyboardEvent) => {
    if (this.phase === 'gallery') {
      if (event.code === 'Enter' || event.code === 'Space') {
        const active = document.activeElement
        if (active && active !== document.body && active !== this.startButton) return
        event.preventDefault()
        this.beginFlyin()
      }
      return
    }
    if (this.phase === 'flyin') {
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyP', 'KeyC', 'Escape', 'Space'].includes(event.code)) {
        this.completeImmediately()
      }
    }
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown)
    this.root.remove()
  }
}
