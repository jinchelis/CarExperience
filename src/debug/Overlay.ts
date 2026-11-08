import type { Vector3 } from 'three'
import type { AutoCruise } from '../car/AutoCruise'

const recoveryCopy = {
  en: { button: 'Recover Car', nearby: 'Recovered nearby', safeSpawn: 'Recovered at safe spawn' },
  vi: { button: 'Khôi phục xe', nearby: 'Đã đưa xe về đường gần đó', safeSpawn: 'Đã đưa xe về điểm xuất phát an toàn' },
}

const cruiseCopy = {
  en: { off: 'AUTO CRUISE OFF', on: 'AUTO CRUISE ON', obstacle: 'AUTO CRUISE PAUSED — OBSTACLE',
    wildlife: 'AUTO CRUISE — YIELDING TO WILDLIFE',
    lost: 'AUTO CRUISE PAUSED — LOST ROUTE', engine: 'Start the engine with E', recover: 'Use Recover Car or T' },
  vi: { off: 'TỰ LÁI TẮT', on: 'TỰ LÁI BẬT', obstacle: 'TỰ LÁI TẠM DỪNG — CÓ VẬT CẢN',
    wildlife: 'TỰ LÁI — NHƯỜNG ĐƯỜNG CHO ĐỘNG VẬT',
    lost: 'TỰ LÁI TẠM DỪNG — MẤT TUYẾN', engine: 'Nhấn E để khởi động', recover: 'Dùng Khôi phục xe hoặc nhấn T' },
}

export class Overlay {
  private status: HTMLElement
  private debug: HTMLElement
  private recovery: HTMLElement
  private recoverButton: HTMLButtonElement
  private recoveryText: typeof recoveryCopy.en
  private cruiseText: typeof cruiseCopy.en
  private cruiseHud: HTMLElement
  private cruiseStatus: HTMLElement
  private cruiseSpeed: HTMLElement
  private recoveryTime = 0
  private elapsed = 0
  private frames = 0
  private details = 'Model: not loaded'
  constructor(container: HTMLElement, recoverHere: () => void) {
    const language = [document.documentElement.lang, navigator.language].some(tag => /^vi(?:-|$)/i.test(tag)) ? 'vi' : 'en'
    this.recoveryText = recoveryCopy[language]
    this.cruiseText = cruiseCopy[language]
    container.insertAdjacentHTML('beforeend', `
      <header><span>SUBURB / 001</span><h1>Mercedes-Benz <strong>SLS AMG</strong></h1><p>2010 · Miniature journey</p><p class="vehicle-hints">W throttle · S brake/reverse · A/D steer · T recover here · L lights · Q/R signals · H hazards · X wipers · Z/V doors · B hood · N trunk</p>
        <button type="button" class="recover-car" aria-keyshortcuts="T" lang="${language}" hidden>${this.recoveryText.button}</button>
        <span class="cruise-hud" lang="${language}" hidden><kbd>P</kbd> <span class="cruise-status" role="status"></span> <span class="cruise-speed"></span></span>
      </header>
      <div class="loading" role="status" aria-live="polite">Loading SLS AMG…</div>
      <pre class="debug" aria-label="Development statistics"></pre>
      <div class="recovery-status" role="status" aria-live="polite" lang="${language}"></div>
      <footer>C &mdash; Cockpit / Miniature <span>&middot;</span> E &mdash; Engine<br><a class="audio-credit" href="${import.meta.env.BASE_URL}audio/sls/ATTRIBUTION.md" target="_blank" rel="noopener">Engine recording: Edvvc · CC BY-SA 3.0 · edited</a></footer>`)
    this.status = container.querySelector('.loading')!
    this.debug = container.querySelector('.debug')!
    this.recovery = container.querySelector('.recovery-status')!
    this.recoverButton = container.querySelector('.recover-car')!
    this.recoverButton.onclick = recoverHere
    this.cruiseHud = container.querySelector('.cruise-hud')!
    this.cruiseStatus = container.querySelector('.cruise-status')!
    this.cruiseSpeed = container.querySelector('.cruise-speed')!
    this.debug.textContent = this.details
  }
  progress(event: ProgressEvent) {
    this.status.textContent = event.lengthComputable
      ? `Loading SLS AMG… ${Math.round(event.loaded / event.total * 100)}%`
      : `Loading SLS AMG… ${(event.loaded / 1e6).toFixed(1)} MB`
  }
  ready(size: Vector3, nodes: number, meshes: number) {
    this.status.hidden = true
    this.recoverButton.hidden = false
    this.cruiseHud.hidden = false
    this.details = `Model: loaded\nX / Y / Z: ${size.toArray().map(n => n.toFixed(3)).join(' / ')} units\nNodes: ${nodes} · Meshes: ${meshes}`
    this.debug.textContent = this.details
  }
  error() {
    this.status.hidden = false
    this.status.classList.add('error')
    this.status.textContent = 'Could not load the car. Place a valid GLB at public/models/cars/2010_mercedes-benz_sls_amg.glb, then reload. See the browser console for details.'
    this.details = 'Model: not loaded (error)'
    this.debug.textContent = this.details
  }
  recovered(nearby: boolean) {
    this.recovery.textContent = nearby ? this.recoveryText.nearby : this.recoveryText.safeSpawn
    this.recoveryTime = 2.6
  }
  cruise({ mode, hint, targetSpeed, yieldingToWildlife }: AutoCruise, speed: number) {
    const status = this.cruiseText[yieldingToWildlife ? 'wildlife' : mode] + (hint ? ` · ${this.cruiseText[hint]}` : '')
    const speeds = mode === 'off' ? '' : ` · ${Math.round(Math.abs(speed) * 3.6)} / ${Math.round(targetSpeed * 3.6)} km/h`
    if (this.cruiseStatus.textContent !== status) {
      this.cruiseStatus.textContent = status
      this.cruiseHud.dataset.mode = mode
    }
    if (this.cruiseSpeed.textContent !== speeds) this.cruiseSpeed.textContent = speeds
  }
  update(delta: number) {
    if (this.recoveryTime > 0 && (this.recoveryTime -= delta) <= 0) this.recovery.textContent = ''
    this.elapsed += delta
    this.frames++
    if (this.elapsed >= 0.5) {
      this.debug.textContent = `${this.details}\n${Math.round(this.frames / this.elapsed)} FPS · ${(this.elapsed / this.frames * 1000).toFixed(1)} ms`
      this.elapsed = this.frames = 0
    }
  }
}
