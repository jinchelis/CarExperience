import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import type { TimeOfDay } from '../core/SceneManager'
import { copy, type Language } from './i18n'

export type PreStartPhase = 'loading' | 'gallery' | 'flyin' | 'active'

interface PreStartCallbacks {
  onStart(): void
  onOpenControls(): void
  onLanguageChange(lang: Language): void
  onTimePreview(time: TimeOfDay): void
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

/**
 * Original architectural diorama gallery pre-start + live 3D camera fly-in
 * from the Sakura Canal bridge overlook seamlessly down to the parked SLS AMG.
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
  private readonly eyebrowEl: HTMLElement
  private readonly subtitleEl: HTMLElement
  private readonly plateEl: HTMLElement
  private readonly callbacks: PreStartCallbacks

  private language: Language
  private elapsed = 0
  private flyinTime = 0
  private readonly flyinDuration = 2.45
  private readonly reducedMotion: boolean

  // Hero overlook above Sakura Canal & Bridge looking toward the town & SLS
  private readonly galleryAnchor = new Vector3(78, 18.5, 76)
  private readonly galleryLookAt = new Vector3(45, 2.6, 46)
  private readonly flyStartPos = new Vector3()
  private readonly flyStartTarget = new Vector3()
  private readonly flyMidPos1 = new Vector3(50, 12.5, 52)
  private readonly flyMidPos2 = new Vector3(22, 13.5, 29)
  private readonly flyMidTarget = new Vector3(18, 1.4, 24)
  private readonly currentPos = new Vector3()
  private readonly currentTarget = new Vector3()

  constructor(container: HTMLElement, language: Language, callbacks: PreStartCallbacks) {
    this.language = language
    this.callbacks = callbacks
    this.reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    this.root.className = 'prestart'
    this.root.dataset.phase = 'loading'
    this.root.setAttribute('aria-label', 'Mercedes-Benz SLS AMG Experience')
    this.root.innerHTML = `
      <div class="prestart-topbar">
        <span class="prestart-plate"></span>
        <button type="button" class="prestart-lang" aria-label="Switch language"></button>
      </div>
      <div class="prestart-stage">
        <div class="prestart-frame" aria-hidden="true">
          <span class="prestart-corner tl"></span>
          <span class="prestart-corner tr"></span>
          <span class="prestart-corner bl"></span>
          <span class="prestart-corner br"></span>
          <div class="prestart-loader">
            ${slsSilhouetteSvg}
            <div class="prestart-progress-track"><div class="prestart-progress-fill"></div></div>
            <p class="prestart-status" role="status" aria-live="polite"></p>
          </div>
        </div>
      </div>
      <div class="prestart-editorial">
        <p class="prestart-eyebrow"></p>
        <h1 class="prestart-title"><span>Mercedes-Benz</span> <strong>SLS AMG</strong></h1>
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
        </div>
      </div>
      <button type="button" class="prestart-skip" hidden></button>
    `

    container.append(this.root)
    this.plateEl = this.root.querySelector('.prestart-plate')!
    this.eyebrowEl = this.root.querySelector('.prestart-eyebrow')!
    this.subtitleEl = this.root.querySelector('.prestart-subtitle')!
    this.statusText = this.root.querySelector('.prestart-status')!
    this.progressFill = this.root.querySelector('.prestart-progress-fill')!
    this.progressTrack = this.root.querySelector('.prestart-progress-track')!
    this.startButton = this.root.querySelector('.prestart-cta')!
    this.controlsButton = this.root.querySelector('.prestart-link')!
    this.langButton = this.root.querySelector('.prestart-lang')!
    this.skipButton = this.root.querySelector('.prestart-skip')!

    for (const time of ['day', 'dusk', 'night'] as const) {
      const btn = this.root.querySelector<HTMLButtonElement>(`[data-time="${time}"]`)!
      btn.onclick = () => this.callbacks.onTimePreview(time)
      this.timeButtons.set(time, btn)
    }

    this.startButton.onclick = () => this.beginFlyin()
    this.controlsButton.onclick = () => this.callbacks.onOpenControls()
    this.langButton.onclick = () => this.callbacks.onLanguageChange(this.language === 'en' ? 'vi' : 'en')
    this.skipButton.onclick = () => this.completeImmediately()

    this.setLanguage(language)
    this.camera.position.copy(this.galleryAnchor)
    this.camera.lookAt(this.galleryLookAt)

    window.addEventListener('keydown', this.onKeyDown)
  }

  get blocksDrivingInput() { return this.phase === 'loading' || this.phase === 'gallery' }
  get controlsCamera() { return this.phase === 'gallery' || this.phase === 'flyin' }

  setLanguage(language: Language) {
    this.language = language
    const t = copy[language]
    this.root.lang = language
    this.plateEl.textContent = t.plate
    this.eyebrowEl.textContent = t.eyebrow
    this.subtitleEl.textContent = t.subtitle
    this.startButton.textContent = t.startCta
    this.controlsButton.textContent = t.controlsLink
    this.langButton.textContent = language === 'en' ? 'VI' : 'EN'
    this.skipButton.textContent = t.skipFlyin
    this.timeButtons.get('day')!.textContent = t.timeDay
    this.timeButtons.get('dusk')!.textContent = t.timeDusk
    this.timeButtons.get('night')!.textContent = t.timeNight
    if (this.phase === 'loading' && !this.statusText.dataset.error) {
      this.statusText.textContent = t.loadingCar
    }
  }

  setTimeOfDay(time: TimeOfDay) {
    for (const [key, btn] of this.timeButtons) {
      btn.setAttribute('aria-pressed', String(key === time))
    }
  }

  setProgress(event: ProgressEvent) {
    if (this.phase !== 'loading') return
    const t = copy[this.language]
    if (event.lengthComputable && event.total > 0) {
      const pct = Math.min(96, Math.round(event.loaded / event.total * 100))
      this.progressFill.style.width = `${pct}%`
      this.statusText.textContent = `${t.loadingCar} ${pct}%`
    } else {
      this.progressFill.style.width = '68%'
      this.statusText.textContent = `${t.loadingCar} ${(event.loaded / 1e6).toFixed(1)} MB`
    }
  }

  setWorldStage() {
    if (this.phase !== 'loading') return
    this.progressFill.style.width = '92%'
    this.statusText.textContent = copy[this.language].loadingWorld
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

  beginFlyin() {
    if (this.phase !== 'gallery') return
    this.callbacks.onStart()
    if (this.reducedMotion) {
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
    // Allow fade-out transition before hiding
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
      // Smooth quintic ease-in-out
      const t = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2
      const inv = 1 - t
      // Cubic Bézier position from Sakura Canal Bridge -> Canal glide -> Car follow
      const p0 = this.flyStartPos
      const p1 = this.flyMidPos1
      const p2 = this.flyMidPos2
      const p3 = destinationCamera.position
      this.currentPos.set(
        inv * inv * inv * p0.x + 3 * inv * inv * t * p1.x + 3 * inv * t * t * p2.x + t * t * t * p3.x,
        inv * inv * inv * p0.y + 3 * inv * inv * t * p1.y + 3 * inv * t * t * p2.y + t * t * t * p3.y,
        inv * inv * inv * p0.z + 3 * inv * inv * t * p1.z + 3 * inv * t * t * p2.z + t * t * t * p3.z,
      )
      // Quadratic Bézier lookAt target from bridge -> street curve -> SLS AMG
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
