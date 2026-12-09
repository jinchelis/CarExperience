import type { Vector3 } from 'three'
import type { AutoCruise } from '../car/AutoCruise'
import { cruiseItineraries, cruiseItineraryNames, type CruisePreference } from '../world/CruiseRoutes'
import type { CarState, HeadlightMode, WiperControl } from '../car/CarState'
import { radioTracks, type RadioTrack } from '../core/CabinRadio'

const recoveryCopy = {
  en: { button: 'Recover Car', nearby: 'Recovered nearby', safeSpawn: 'Recovered at safe spawn' },
  vi: { button: 'Khôi phục xe', nearby: 'Đã đưa xe về đường gần đó', safeSpawn: 'Đã đưa xe về điểm xuất phát an toàn' },
}

const cruiseCopy = {
  en: { off: 'AUTO CRUISE OFF', on: 'AUTO CRUISE ON', obstacle: 'AUTO CRUISE PAUSED — OBSTACLE',
    wildlife: 'AUTO CRUISE — YIELDING TO WILDLIFE',
    lost: 'AUTO CRUISE PAUSED — LOST ROUTE', engine: 'Start the engine with E', recover: 'Use Recover Car or T', toggle: 'Toggle Auto Cruise', route: 'Cruise route', next: 'Next lap', scenic: 'Scenic rotation' },
  vi: { off: 'TỰ LÁI TẮT', on: 'TỰ LÁI BẬT', obstacle: 'TỰ LÁI TẠM DỪNG — CÓ VẬT CẢN',
    wildlife: 'TỰ LÁI — NHƯỜNG ĐƯỜNG CHO ĐỘNG VẬT',
    lost: 'TỰ LÁI TẠM DỪNG — MẤT TUYẾN', engine: 'Nhấn E để khởi động', recover: 'Dùng Khôi phục xe hoặc nhấn T', toggle: 'Bật hoặc tắt tự lái', route: 'Tuyến tự lái', next: 'Vòng kế tiếp', scenic: 'Đổi tuyến mỗi vòng' },
}

const environmentCopy = {
  en: { options: 'Options', night: 'Night mode', lights: 'Headlights', rain: 'Rain', wipers: 'Wipers', music: 'Music', track: 'Track', musicUnavailable: 'Music unavailable', auto: 'Auto', on: 'On', off: 'Off', low: 'Low', high: 'High' },
  vi: { options: 'Tùy chỉnh', night: 'Chế độ đêm', lights: 'Đèn pha', rain: 'Mưa', wipers: 'Gạt mưa', music: 'Nhạc nền', track: 'Bài nhạc', musicUnavailable: 'Nhạc nền không phát được', auto: 'Tự động', on: 'Bật', off: 'Tắt', low: 'Chậm', high: 'Nhanh' },
}

interface OverlayActions {
  recover(): void
  cruise(): void
  route(preference: CruisePreference): void
  night(): void
  headlights(mode: HeadlightMode): void
  rain(): void
  wipers(mode: WiperControl): void
  music(): void
  track(track: RadioTrack): void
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
  private cruiseToggle: HTMLButtonElement
  private routeControls: HTMLElement
  private routeStatus: HTMLElement
  private drivingOptions: HTMLDetailsElement
  private nightButton: HTMLButtonElement
  private headlightsSelect: HTMLSelectElement
  private automaticOption: HTMLOptionElement
  private rainButton: HTMLButtonElement
  private wipersSelect: HTMLSelectElement
  private musicButton: HTMLButtonElement
  private trackSelect: HTMLSelectElement
  private environmentText: typeof environmentCopy.en
  private recoveryTime = 0
  private elapsed = 0
  private frames = 0
  private details = 'Model: not loaded'
  constructor(container: HTMLElement, actions: OverlayActions) {
    const language = [document.documentElement.lang, navigator.language].some(tag => /^vi(?:-|$)/i.test(tag)) ? 'vi' : 'en'
    this.recoveryText = recoveryCopy[language]
    this.cruiseText = cruiseCopy[language]
    this.environmentText = environmentCopy[language]
    container.insertAdjacentHTML('beforeend', `
      <header><span>SUBURB / 001</span><h1>Mercedes-Benz <strong>SLS AMG</strong></h1><p>2010 · Miniature journey</p><p class="vehicle-hints">W throttle · S brake/reverse · A/D steer · T recover here · L lights · Q/R signals · H hazards · X wipers · Z/V doors · B hood · N trunk</p>
        <button type="button" class="recover-car" aria-keyshortcuts="T" lang="${language}" hidden>${this.recoveryText.button}</button>
        <span class="cruise-hud" lang="${language}" hidden><button class="cruise-toggle" type="button" aria-label="${this.cruiseText.toggle}" aria-keyshortcuts="P" aria-pressed="false">P</button> <span class="cruise-status" role="status"></span> <span class="cruise-speed"></span></span>
        <div class="route-controls" lang="${language}" hidden>
          <label>${this.cruiseText.route}
            <select class="cruise-route">
              <option value="scenic">${this.cruiseText.scenic}</option>
              ${cruiseItineraries.map(({ id }) => `<option value="${id}">${cruiseItineraryNames[id]}</option>`).join('')}
            </select>
          </label>
          <span class="cruise-route-status" role="status"></span>
        </div>
        <details class="driving-options" lang="${language}" hidden>
          <summary>${this.environmentText.options}</summary>
          <div class="environment-controls">
            <button class="night-toggle" type="button" aria-pressed="false">${this.environmentText.night}</button>
            <label>${this.environmentText.lights}
              <select class="headlights-mode">
                <option value="AUTO">${this.environmentText.auto}</option>
                <option value="ON">${this.environmentText.on}</option>
                <option value="OFF">${this.environmentText.off}</option>
              </select>
            </label>
            <button class="rain-toggle" type="button" aria-pressed="false">${this.environmentText.rain}</button>
            <label>${this.environmentText.wipers}
              <select class="wipers-mode">
                <option value="AUTO">${this.environmentText.auto}</option>
                <option value="OFF">${this.environmentText.off}</option>
                <option value="LOW">${this.environmentText.low}</option>
                <option value="HIGH">${this.environmentText.high}</option>
              </select>
            </label>
            <div class="radio-controls">
              <button class="music-toggle" type="button" aria-pressed="false">${this.environmentText.music}</button>
              <select class="radio-track" aria-label="${this.environmentText.track}">
                ${radioTracks.map(track => `<option value="${track.id}">${track.title}</option>`).join('')}
              </select>
            </div>
          </div>
        </details>
      </header>
      <div class="loading" role="status" aria-live="polite">Loading SLS AMG…</div>
      <pre class="debug" aria-label="Development statistics"></pre>
      <div class="recovery-status" role="status" aria-live="polite" lang="${language}"></div>
      <footer>C &mdash; Cockpit / Miniature <span>&middot;</span> E &mdash; Engine<br><a class="audio-credit" href="${import.meta.env.BASE_URL}audio/sls/ATTRIBUTION.md" target="_blank" rel="noopener">Engine recording: Edvvc · CC BY-SA 3.0 · edited</a><br><a class="audio-credit" href="${import.meta.env.BASE_URL}audio/radio/ATTRIBUTION.md" target="_blank" rel="noopener">Music · Kevin MacLeod · CC BY 4.0</a></footer>`)
    this.status = container.querySelector('.loading')!
    this.debug = container.querySelector('.debug')!
    this.recovery = container.querySelector('.recovery-status')!
    this.recoverButton = container.querySelector('.recover-car')!
    this.recoverButton.onclick = actions.recover
    this.drivingOptions = container.querySelector('.driving-options')!
    this.nightButton = container.querySelector('.night-toggle')!
    this.nightButton.onclick = actions.night
    this.headlightsSelect = container.querySelector('.headlights-mode')!
    this.automaticOption = this.headlightsSelect.options[0]!
    this.headlightsSelect.onchange = () => actions.headlights(this.headlightsSelect.value as HeadlightMode)
    this.rainButton = container.querySelector('.rain-toggle')!
    this.rainButton.onclick = actions.rain
    this.wipersSelect = container.querySelector('.wipers-mode')!
    this.wipersSelect.onchange = () => actions.wipers(this.wipersSelect.value as WiperControl)
    this.musicButton = container.querySelector('.music-toggle')!
    this.musicButton.onclick = actions.music
    this.trackSelect = container.querySelector('.radio-track')!
    this.trackSelect.onchange = () => actions.track(this.trackSelect.value as RadioTrack)
    this.cruiseHud = container.querySelector('.cruise-hud')!
    this.cruiseStatus = container.querySelector('.cruise-status')!
    this.cruiseSpeed = container.querySelector('.cruise-speed')!
    this.cruiseToggle = container.querySelector('.cruise-toggle')!
    this.cruiseToggle.onclick = actions.cruise
    this.routeControls = container.querySelector('.route-controls')!
    this.routeStatus = container.querySelector('.cruise-route-status')!
    const route = container.querySelector<HTMLSelectElement>('.cruise-route')!
    route.onchange = () => actions.route(route.value as CruisePreference)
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
    this.routeControls.hidden = false
    this.drivingOptions.hidden = false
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
  cruise({ mode, hint, targetSpeed, yieldingToWildlife, circuitId, pendingRoute }: AutoCruise, speed: number) {
    const status = this.cruiseText[yieldingToWildlife ? 'wildlife' : mode] + (hint ? ` · ${this.cruiseText[hint]}` : '')
    const speeds = mode === 'off' ? '' : ` · ${Math.round(Math.abs(speed) * 3.6)} / ${Math.round(targetSpeed * 3.6)} km/h`
    if (this.cruiseStatus.textContent !== status) {
      this.cruiseStatus.textContent = status
      this.cruiseHud.dataset.mode = mode
      this.cruiseToggle.setAttribute('aria-pressed', String(mode === 'on' || mode === 'obstacle'))
    }
    if (this.cruiseSpeed.textContent !== speeds) this.cruiseSpeed.textContent = speeds
    const route = pendingRoute ? this.cruiseText.next + ' ' + cruiseItineraryNames[pendingRoute] : circuitId ? cruiseItineraryNames[circuitId] : ''
    if (this.routeStatus.textContent !== route) this.routeStatus.textContent = route
  }
  environment(night: boolean, rain: boolean, state: CarState) {
    if (this.nightButton.getAttribute('aria-pressed') !== String(night)) this.nightButton.setAttribute('aria-pressed', String(night))
    if (this.rainButton.getAttribute('aria-pressed') !== String(rain)) this.rainButton.setAttribute('aria-pressed', String(rain))
    if (this.headlightsSelect.value !== state.headlightMode) this.headlightsSelect.value = state.headlightMode
    if (this.wipersSelect.value !== state.wiperControl) this.wipersSelect.value = state.wiperControl
    const text = this.environmentText
    const autoLabel = state.headlightMode === 'AUTO' ? `${text.auto} · ${state.headlights ? text.on : text.off}` : text.auto
    if (this.automaticOption.textContent !== autoLabel) this.automaticOption.textContent = autoLabel
  }
  music(playing: boolean, unavailable: boolean, track: RadioTrack) {
    if (this.trackSelect.value !== track) this.trackSelect.value = track
    const pressed = String(playing)
    if (this.musicButton.getAttribute('aria-pressed') !== pressed) this.musicButton.setAttribute('aria-pressed', pressed)
    const label = unavailable ? this.environmentText.musicUnavailable : this.environmentText.music
    if (this.musicButton.textContent !== label) this.musicButton.textContent = label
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
