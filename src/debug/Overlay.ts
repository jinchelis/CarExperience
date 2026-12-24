import type { Vector3 } from 'three'
import type { AutoCruise } from '../car/AutoCruise'
import { cruiseItineraries, cruiseItineraryNames, type CruisePreference } from '../world/CruiseRoutes'
import type { CarState, HeadlightMode, WiperControl } from '../car/CarState'
import { radioTracks, type RadioTrack } from '../core/CabinRadio'
import type { TimeOfDay } from '../core/SceneManager'
import type { GraphicsPreset } from '../core/GraphicsSettings'
import type { WeatherCondition } from '../world/RainWeather'
import type { CameraMode, PlayerCameraMode } from '../camera/CameraManager'
import { copy, type Language } from '../ui/i18n'

export interface OverlayActions {
  recover(): void
  cruise(): void
  route(preference: CruisePreference): void
  timeOfDay(time: TimeOfDay): void
  weather(condition: WeatherCondition): void
  autoWeather(active: boolean): void
  headlights(mode: HeadlightMode): void
  wipers(mode: WiperControl): void
  music(): void
  track(track: RadioTrack): void
  camera(mode: PlayerCameraMode): void
  engine(): void
  door(side: 'left' | 'right'): void
  hood(): void
  trunk(): void
  signal(side: 'left' | 'right'): void
  hazards(): void
  language(lang: Language): void
  replayIntro(): void
  switchMode(): void
  toggleHandbrake(): void
  toggleMirrorDip(): void
  setGraphicsPreset(preset: GraphicsPreset): void
}

export type HelpInputDevice = 'keyboard' | 'xbox' | 'wheel'

type PopoverId = 'atmosphere' | 'radio' | 'vehicle' | 'settings' | 'help'

const icons = {
  sun: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/></svg>`,
  dusk: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v3M5.6 8.6l2.1 2.1M18.4 8.6l-2.1 2.1M3 16h18M7 16a5 5 0 0 1 10 0M6 20h12"/></svg>`,
  moon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.6 6.6 0 0 0 10.5 10.5z"/></svg>`,
  music: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>`,
  car: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M3 14.5l2-5.5A2.5 2.5 0 0 1 7.3 7.5h9.4A2.5 2.5 0 0 1 19 9l2 5.5"/><path d="M2.5 14.5h19v3a1 1 0 0 1-1 1h-1a1.5 1.5 0 0 1-3 0H7.5a1.5 1.5 0 0 1-3 0h-1a1 1 0 0 1-1-1v-3z"/><circle cx="6.5" cy="14.5" r=".7" fill="currentColor"/><circle cx="17.5" cy="14.5" r=".7" fill="currentColor"/></svg>`,
  help: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.4 9.5a2.7 2.7 0 0 1 5.1 1c0 1.8-2.5 2.1-2.5 3.6"/><circle cx="12" cy="17.3" r=".7" fill="currentColor"/></svg>`,
  recover: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3.5V8h4.5"/></svg>`,
  power: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 3.5v7.5"/><path d="M7.3 6.6a7.5 7.5 0 1 0 9.4 0"/></svg>`,
  headlights: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M13 6h2a6 6 0 0 1 0 12h-2a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/><path d="M3 9l5 1M3 12h5M3 15l5-1"/></svg>`,
  wipers: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15a10 10 0 0 1 16 0l-2.6 3.2a6.4 6.4 0 0 0-10.8 0z"/><path d="M12 17l4.2-7.5"/></svg>`,
  hazard: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4.5L20 18.5H4L12 4.5z"/><path d="M12 9.5L15.8 16H8.2L12 9.5z"/></svg>`,
  arrowLeft: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>`,
  arrowRight: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>`,
  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  exit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 17l-5-5 5-5"/><path d="M5 12h10"/><path d="M15 5h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-3"/></svg>`,
  settings: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
}

/**
 * Unified premium automotive HUD designed for wide-open 3D scene framing:
 * - Top-left: compact brand & route selector
 * - Top-center: single contextual navigation / Auto Cruise pill + interaction toast
 * - Top-right: sleek circular icon bar with floating popovers (Atmosphere, Radio, Vehicle, Help)
 * - Bottom-left: compact digital speedometer, RPM bar, ignition, tell-tale lamps & camera selector
 */
export class Overlay {
  private readonly hudRoot: HTMLElement
  private readonly helpBackdrop: HTMLElement
  private readonly helpModal: HTMLElement
  private readonly helpDeviceSelect: HTMLSelectElement
  private readonly debug: HTMLElement
  private readonly toastEl: HTMLElement

  // Top-left
  private readonly routeSelect: HTMLSelectElement
  private readonly routeNextEl: HTMLElement

  // Top-center
  private readonly navPill: HTMLButtonElement
  private readonly navDot: HTMLElement
  private readonly navText: HTMLElement
  private readonly navMetric: HTMLElement

  // Top-right action buttons & popovers
  private readonly iconButtons: Record<PopoverId, HTMLButtonElement>
  private readonly popovers: Record<Exclude<PopoverId, 'help'>, HTMLElement>
  private readonly rainDot: HTMLElement
  private readonly vehicleDot: HTMLElement
  private readonly gfxButtons = new Map<GraphicsPreset, HTMLButtonElement>()
  private readonly gfxGpuEl: HTMLElement
  private readonly autoGfxBanner: HTMLElement
  private autoGfxTimer = 0
  private openPopover: PopoverId | null = null

  // Atmosphere controls
  private readonly timeButtons = new Map<TimeOfDay, HTMLButtonElement>()
  private readonly weatherButtons = new Map<WeatherCondition, HTMLButtonElement>()
  private readonly autoWeatherButton: HTMLButtonElement
  private readonly headlightButtons = new Map<HeadlightMode, HTMLButtonElement>()
  private readonly wiperButtons = new Map<WiperControl, HTMLButtonElement>()

  // Radio controls
  private readonly musicButton: HTMLButtonElement
  private readonly trackButtons = new Map<RadioTrack, HTMLButtonElement>()

  // Vehicle popover buttons
  private readonly vehButtons: Record<'engine' | 'leftDoor' | 'rightDoor' | 'hood' | 'trunk' | 'leftSignal' | 'rightSignal' | 'hazards', HTMLButtonElement>

  // Top-left Exam License Class dropdown (ready for future vehicle classes: C, D/E, A1/A2)
  private readonly examClassWrap: HTMLElement
  private readonly examClassBtn: HTMLButtonElement
  private readonly examClassMenu: HTMLElement
  private examClassOpen = false

  // Bottom-left automotive cluster
  private readonly speedValue: HTMLElement
  private readonly gearBadge: HTMLElement
  private readonly hudDLamp: HTMLElement
  private readonly rpmFill: HTMLElement
  private readonly rpmText: HTMLElement
  private readonly engineBtn: HTMLButtonElement
  private readonly cruiseBtn: HTMLButtonElement
  private readonly recoverBtn: HTMLButtonElement
  private readonly camChaseBtn: HTMLButtonElement
  private readonly camMiniatureBtn: HTMLButtonElement
  private readonly camCockpitBtn: HTMLButtonElement
  private readonly lampLeft: HTMLElement
  private readonly lampRight: HTMLElement
  private readonly lampHazard: HTMLElement
  private readonly lampLights: HTMLElement
  private readonly lampWipers: HTMLElement

  private language: Language
  private readonly actions: OverlayActions
  private toastTimer = 0
  private elapsed = 0
  private frames = 0
  private details = 'Model: not loaded'
  private lastIconTime: TimeOfDay = 'day'
  private lastUpcoming = ''
  private lastDistance = ''

  // Track previous state for subtle interaction feedback toasts
  private snapshotReady = false
  private prevState = {
    ignition: 'OFF',
    headlightMode: 'AUTO' as HeadlightMode,
    wiperControl: 'AUTO' as WiperControl,
    hazards: false,
    leftDoor: false,
    rightDoor: false,
    hood: false,
    trunk: false,
    camera: 'miniature' as CameraMode,
    autoWeather: false,
  }

  constructor(container: HTMLElement, language: Language, actions: OverlayActions) {
    this.language = language
    this.actions = actions

    container.insertAdjacentHTML('beforeend', `
      <div class="hud" data-visible="false" lang="${language}">
        <button type="button" class="corner-exit-sun" aria-label="Thoát về màn hình chính" title="Thoát về màn hình chính">
          <span class="corner-exit-icon">${icons.exit}</span>
        </button>

        <div class="hud-top-left">
          <div class="brand-chip">
            <span class="brand-mark">SLS <strong>AMG</strong></span>
            <span class="chip-divider" aria-hidden="true"></span>
            <label class="route-select-wrap">
              <span class="sr-only" data-i18n="routeLabel"></span>
              <select class="cruise-route" aria-label="Cruise route">
                <option value="scenic" data-i18n="routeScenic"></option>
                ${cruiseItineraries.map(({ id }) => `<option value="${id}">${cruiseItineraryNames[id]}</option>`).join('')}
              </select>
            </label>
          </div>
          <div class="exam-class-wrap">
            <button type="button" class="exam-class-btn" aria-haspopup="listbox" aria-expanded="false">
              <span class="exam-class-label" data-x-vi="Hạng B" data-x-en="Class B">Hạng B</span>
              <span class="exam-class-chev" aria-hidden="true">▾</span>
            </button>
            <div class="exam-class-menu" role="listbox" aria-label="Chọn hạng xe" hidden>
              <button type="button" class="exam-class-item is-active" role="option" aria-selected="true" data-class="B1B2">
                <span class="exam-class-item-name" data-x-vi="Hạng B (Tự động / Số sàn)" data-x-en="Class B (Auto / Manual)">Hạng B (Tự động / Số sàn)</span>
                <span class="exam-class-item-tag" data-x-vi="Đang chọn ✓" data-x-en="Active ✓">Đang chọn ✓</span>
              </button>
              <button type="button" class="exam-class-item is-soon" role="option" aria-selected="false" disabled data-class="C">
                <span class="exam-class-item-name" data-x-vi="Hạng C (Xe tải)" data-x-en="Class C (Truck)">Hạng C (Xe tải)</span>
                <span class="exam-class-item-tag" data-x-vi="Sắp mở" data-x-en="Soon">Sắp mở</span>
              </button>
              <button type="button" class="exam-class-item is-soon" role="option" aria-selected="false" disabled data-class="DE">
                <span class="exam-class-item-name" data-x-vi="Hạng D / E (Xe khách)" data-x-en="Class D / E (Bus)">Hạng D / E (Xe khách)</span>
                <span class="exam-class-item-tag" data-x-vi="Sắp mở" data-x-en="Soon">Sắp mở</span>
              </button>
              <button type="button" class="exam-class-item is-soon" role="option" aria-selected="false" disabled data-class="A">
                <span class="exam-class-item-name" data-x-vi="Hạng A1 / A2 (Mô tô)" data-x-en="Class A1 / A2 (Moto)">Hạng A1 / A2 (Mô tô)</span>
                <span class="exam-class-item-tag" data-x-vi="Sắp mở" data-x-en="Soon">Sắp mở</span>
              </button>
            </div>
          </div>
          <span class="route-next-badge" hidden></span>
          <div class="hud-toast" role="status" aria-live="polite"></div>
        </div>

        <div class="hud-top-center">
          <button type="button" class="nav-pill" data-mode="off" aria-pressed="false" aria-keyshortcuts="P">
            <span class="nav-dot" aria-hidden="true"></span>
            <span class="nav-text" role="status"></span>
            <span class="nav-metric"></span>
          </button>
        </div>

        <div class="hud-top-right">
          <div class="icon-bar" role="toolbar" aria-label="Quick controls">
            <button type="button" class="icon-btn" data-popover="atmosphere" aria-expanded="false">
              <span class="icon-slot">${icons.sun}</span>
              <span class="icon-indicator rain-dot" hidden></span>
            </button>
            <button type="button" class="icon-btn" data-popover="radio" aria-expanded="false" aria-pressed="false">
              <span class="icon-slot">${icons.music}</span>
            </button>
            <button type="button" class="icon-btn" data-popover="vehicle" aria-expanded="false">
              <span class="icon-slot">${icons.car}</span>
              <span class="icon-indicator vehicle-dot" hidden></span>
            </button>
            <button type="button" class="icon-btn" data-popover="settings" aria-expanded="false">
              <span class="icon-slot">${icons.settings}</span>
            </button>
            <button type="button" class="icon-btn" data-popover="help" aria-expanded="false">
              <span class="icon-slot">${icons.help}</span>
            </button>
          </div>

          <section class="hud-popover" data-panel="atmosphere" hidden>
            <header class="popover-head"><h2 data-i18n="atmosphereTitle"></h2></header>
            <div class="popover-group">
              <span class="popover-label" data-i18n="timeLabel"></span>
              <div class="seg-group" role="group">
                <button type="button" class="seg-btn" data-time="day" aria-pressed="true" data-i18n="timeDay"></button>
                <button type="button" class="seg-btn" data-time="dusk" aria-pressed="false" data-i18n="timeDusk"></button>
                <button type="button" class="seg-btn" data-time="night" aria-pressed="false" data-i18n="timeNight"></button>
              </div>
            </div>
            <div class="popover-group">
              <span class="popover-label" data-i18n="weatherLabel"></span>
              <div class="seg-group" role="group">
                <button type="button" class="seg-btn" data-weather="sunny" aria-pressed="true" data-i18n="weatherSunny"></button>
                <button type="button" class="seg-btn" data-weather="cloudy" aria-pressed="false" data-i18n="weatherCloudy"></button>
                <button type="button" class="seg-btn" data-weather="rain" aria-pressed="false" data-i18n="weatherRain"></button>
              </div>
            </div>
            <div class="popover-row">
              <div>
                <span class="popover-label-inline" data-i18n="autoWeather"></span>
                <p class="popover-note" data-i18n="autoWeatherNote"></p>
              </div>
              <button type="button" class="switch-btn" data-action="auto-weather" aria-pressed="false"><span class="switch-knob"></span></button>
            </div>
            <div class="popover-group">
              <span class="popover-label" data-i18n="headlights"></span>
              <div class="seg-group" role="group">
                <button type="button" class="seg-btn" data-lights="AUTO" aria-pressed="true"></button>
                <button type="button" class="seg-btn" data-lights="ON" aria-pressed="false" data-i18n="on"></button>
                <button type="button" class="seg-btn" data-lights="OFF" aria-pressed="false" data-i18n="off"></button>
              </div>
            </div>
            <div class="popover-group">
              <span class="popover-label" data-i18n="wipers"></span>
              <div class="seg-group" role="group">
                <button type="button" class="seg-btn" data-wipers="AUTO" aria-pressed="true" data-i18n="auto"></button>
                <button type="button" class="seg-btn" data-wipers="OFF" aria-pressed="false" data-i18n="off"></button>
                <button type="button" class="seg-btn" data-wipers="LOW" aria-pressed="false" data-i18n="low"></button>
                <button type="button" class="seg-btn" data-wipers="HIGH" aria-pressed="false" data-i18n="high"></button>
              </div>
            </div>
          </section>

          <section class="hud-popover" data-panel="radio" hidden>
            <header class="popover-head">
              <h2 data-i18n="radioTitle"></h2>
              <button type="button" class="pill-action music-toggle" aria-pressed="false"></button>
            </header>
            <div class="track-list" role="group">
              ${radioTracks.map(track => `<button type="button" class="track-btn" data-track="${track.id}" aria-pressed="false"><span>${track.title}</span><span class="track-eq" aria-hidden="true"></span></button>`).join('')}
            </div>
            <p class="popover-note" data-i18n="radioNote"></p>
          </section>

          <section class="hud-popover" data-panel="vehicle" hidden>
            <header class="popover-head"><h2 data-i18n="vehicleTitle"></h2></header>
            <div class="vehicle-grid">
              <button type="button" class="veh-chip" data-veh="engine" aria-pressed="false"><span data-i18n="engine"></span><kbd>E</kbd></button>
              <button type="button" class="veh-chip" data-veh="hazards" aria-pressed="false"><span data-i18n="hazards"></span><kbd>H</kbd></button>
              <button type="button" class="veh-chip" data-veh="leftSignal" aria-pressed="false"><span data-i18n="leftSignal"></span><kbd>Q</kbd></button>
              <button type="button" class="veh-chip" data-veh="rightSignal" aria-pressed="false"><span data-i18n="rightSignal"></span><kbd>R</kbd></button>
              <button type="button" class="veh-chip exam-only-chip" data-veh-exam="lights" aria-pressed="false"><span data-i18n="headlights"></span><kbd>L</kbd></button>
              <button type="button" class="veh-chip exam-only-chip" data-veh-exam="handbrake" aria-pressed="false"><span class="exam-hb-label">Phanh tay</span><kbd>Space</kbd></button>
              <button type="button" class="veh-chip exam-only-chip" data-veh-exam="mirrorDip" aria-pressed="false"><span class="exam-mirror-label">Cụp gương</span></button>
              <button type="button" class="veh-chip scenic-only-chip" data-veh="leftDoor" aria-pressed="false"><span data-i18n="leftDoor"></span><kbd>Z</kbd></button>
              <button type="button" class="veh-chip scenic-only-chip" data-veh="rightDoor" aria-pressed="false"><span data-i18n="rightDoor"></span><kbd>V</kbd></button>
              <button type="button" class="veh-chip scenic-only-chip" data-veh="hood" aria-pressed="false"><span data-i18n="hood"></span><kbd>B</kbd></button>
              <button type="button" class="veh-chip scenic-only-chip" data-veh="trunk" aria-pressed="false"><span data-i18n="trunk"></span><kbd>N</kbd></button>
            </div>
            <button type="button" class="veh-recover-btn" data-action="veh-recover"><span class="btn-icon">${icons.recover}</span><span data-i18n="recover"></span><kbd>T</kbd></button>
            <details class="veh-xbox-dd">
              <summary class="veh-xbox-summary">
                <span class="veh-xbox-title">Tay cầm Xbox (Machenike G5)</span>
                <span class="veh-xbox-chev" aria-hidden="true">▾</span>
              </summary>
              <div class="veh-xbox-body">
                <div class="veh-xbox-row"><kbd class="kbd-xbox">LS ◀▶</kbd><span data-x-vi="Vần lái Vios (±1.5 vòng)" data-x-en="Vios ±1.5-turn steering">Vần lái Vios (±1.5 vòng)</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">R3</kbd><span data-x-vi="Trả thẳng lái (0°)" data-x-en="Straighten wheel (0°)">Trả thẳng lái (0°)</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">LT</kbd><kbd class="kbd-xbox">RT</kbd><span data-x-vi="Phanh (Trái) / Ga (Phải)" data-x-en="Brake (L) / Gas (R)">Phanh (Trái) / Ga (Phải)</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">↑↓</kbd><kbd class="kbd-xbox">Y·X</kbd><span data-x-vi="Số P / R / N / D" data-x-en="Shift P / R / N / D">Số P / R / N / D</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">B</kbd><span data-x-vi="Phanh tay" data-x-en="Handbrake">Phanh tay</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">LB</kbd><kbd class="kbd-xbox">RB</kbd><span data-x-vi="Xi-nhan Trái / Phải" data-x-en="Left / Right signal">Xi-nhan Trái / Phải</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">Menu</kbd><span data-x-vi="Đèn khẩn cấp (Hazard)" data-x-en="Hazard lights">Đèn khẩn cấp (Hazard)</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">◀▶</kbd><span data-x-vi="Liếc 90° Cột B / Gương P" data-x-en="90° B-Pillar / Right mirror">Liếc 90° Cột B / Gương P</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">L3</kbd><span data-x-vi="Nút chờ (chưa gán)" data-x-en="Reserved (unassigned)">Nút chờ (chưa gán)</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">RS↓</kbd><kbd class="kbd-xbox">A</kbd><span data-x-vi="Rà côn (Số sàn)" data-x-en="Manual clutch">Rà côn (Số sàn)</span></div>
                <div class="veh-xbox-row"><kbd class="kbd-xbox">View</kbd><span data-x-vi="Đổi góc camera" data-x-en="Switch camera">Đổi góc camera</span></div>
              </div>
            </details>
          </section>
        </div>

        <div class="hud-bottom-left">
          <div class="cluster-actions">
            <div class="cam-switcher" role="group" aria-label="Camera mode">
              <button type="button" class="cam-btn" data-cam="chase" aria-pressed="false" data-i18n="cameraChase"></button>
              <button type="button" class="cam-btn" data-cam="cockpit" aria-pressed="false" data-i18n="cameraCockpit"></button>
              <button type="button" class="cam-btn" data-cam="miniature" aria-pressed="true" data-i18n="cameraMiniature"></button>
            </div>
            <button type="button" class="quick-pill cruise-toggle" aria-pressed="false" aria-keyshortcuts="P">
              <kbd>P</kbd><span data-i18n="cruiseOn"></span>
            </button>
            <button type="button" class="quick-icon recover-car" aria-keyshortcuts="T">
              ${icons.recover}
            </button>
          </div>

          <div class="instrument-cluster">
            <button type="button" class="ignition-btn" data-state="OFF" aria-pressed="false" aria-keyshortcuts="E">
              ${icons.power}
            </button>
            <div class="speed-readout">
              <div class="speed-row">
                <span class="speed-value">0</span>
                <span class="speed-unit">km/h</span>
                <span class="hud-d-lamp" hidden title="Đèn D báo Tình huống khẩn cấp (Hazard H)">D</span>
                <span class="gear-badge">OFF</span>
              </div>
              <div class="rpm-bar" aria-hidden="true"><div class="rpm-fill"></div></div>
              <div class="cluster-subrow">
                <span class="rpm-text">0 RPM</span>
                <div class="telltales" aria-hidden="true">
                  <span class="lamp lamp-left">${icons.arrowLeft}</span>
                  <span class="lamp lamp-hazard">${icons.hazard}</span>
                  <span class="lamp lamp-right">${icons.arrowRight}</span>
                  <span class="lamp lamp-lights">${icons.headlights}</span>
                  <span class="lamp lamp-wipers">${icons.wipers}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <pre class="debug" aria-label="Development statistics"></pre>
      </div>

      <section class="hud-popover settings-popover" data-panel="settings" hidden>
        <header class="popover-head">
          <h2 class="gfx-title" data-x-vi="Cài đặt đồ họa" data-x-en="Graphics Settings">Cài đặt đồ họa</h2>
          <button type="button" class="icon-btn settings-close" aria-label="Close">${icons.close}</button>
        </header>
        <div class="gfx-preset-list" role="radiogroup" aria-label="Graphics quality preset">
          <button type="button" class="gfx-preset-btn" data-gfx="default" aria-pressed="true">
            <strong data-x-vi="Mặc định (Cao)" data-x-en="Default (High)">Mặc định (Cao)</strong>
            <span data-x-vi="Bóng đổ thực · Độ phân giải cao · Khử răng cưa · Gương nét" data-x-en="Real-time shadows · High res · Antialias · Crisp mirrors">Bóng đổ thực · Độ phân giải cao · Khử răng cưa · Gương nét</span>
          </button>
          <button type="button" class="gfx-preset-btn" data-gfx="low" aria-pressed="false">
            <strong data-x-vi="Thấp (Máy tầm trung)" data-x-en="Low (Mid/Laptop)">Thấp (Máy tầm trung)</strong>
            <span data-x-vi="Tắt bóng đổ · Giảm phân giải · Giữ gương nhìn bánh sau" data-x-en="Shadows off · Lower res · Mirrors kept readable">Tắt bóng đổ · Giảm phân giải · Giữ gương nhìn bánh sau</span>
          </button>
          <button type="button" class="gfx-preset-btn" data-gfx="ultra-low" aria-pressed="false">
            <strong data-x-vi="Cực thấp (Máy trường lái / iGPU)" data-x-en="Ultra-Low (School PC / iGPU)">Cực thấp (Máy trường lái / iGPU)</strong>
            <span data-x-vi="Tắt bóng &amp; răng cưa · Ẩn cây cối · 32 FPS mượt · Vẫn giữ gương" data-x-en="No shadows/AA · Hide trees · Smooth 32 FPS · Mirrors kept">Tắt bóng &amp; răng cưa · Ẩn cây cối · 32 FPS mượt · Vẫn giữ gương</span>
          </button>
        </div>
        <p class="gfx-gpu-info"></p>
        <p class="popover-note gfx-reload-note" data-x-vi="Lưu tự động · Chuyển chế độ khử răng cưa sẽ tải lại nhẹ trang." data-x-en="Saved automatically · Toggling antialias reloads the page briefly.">Lưu tự động · Chuyển chế độ khử răng cưa sẽ tải lại nhẹ trang.</p>
      </section>

      <div class="graphics-auto-banner" role="status" aria-live="polite" hidden>
        <span class="graphics-auto-text">Đã tự động tối ưu đồ họa cho thiết bị của bạn (Có thể chỉnh lại trong Cài đặt)</span>
        <button type="button" class="graphics-auto-open" data-x-vi="Cài đặt" data-x-en="Settings">Cài đặt</button>
        <button type="button" class="graphics-auto-close" aria-label="Đóng">×</button>
      </div>

      <div class="help-backdrop" hidden>
        <section class="help-modal" data-device="keyboard" role="dialog" aria-modal="true" aria-labelledby="help-modal-title">
          <header class="help-header">
            <div>
              <span class="help-eyebrow">MERCEDES-BENZ SLS AMG</span>
              <h2 id="help-modal-title" data-i18n="helpTitle"></h2>
            </div>
            <div class="help-header-actions">
              <label class="help-device-wrap">
                <span class="sr-only">Input device</span>
                <select class="help-device-select" aria-label="Thiết bị điều khiển">
                  <option value="keyboard">Bàn phím &amp; Chuột</option>
                  <option value="xbox">Tay cầm Xbox (Machenike G5)</option>
                  <option value="wheel">Vô lăng &amp; Bàn đạp USB</option>
                </select>
              </label>
              <button type="button" class="icon-btn help-close">${icons.close}</button>
            </div>
          </header>
          <div class="help-grid" data-device-panel="keyboard">
            <div class="help-col">
              <h3 data-i18n="helpDriving"></h3>
              <ul>
                <li><kbd>W</kbd><span data-i18n="helpThrottle"></span></li>
                <li><kbd>S</kbd><span data-i18n="helpBrake"></span></li>
                <li><kbd>A</kbd><kbd>D</kbd><span data-i18n="helpSteer"></span></li>
                <li class="exam-only-row"><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd><kbd>4</kbd><span class="help-gears-txt" data-x-vi="Số P / R / N / D (hoặc ↑ / ↓)" data-x-en="P / R / N / D gears (or ↑ / ↓)">Số P / R / N / D (hoặc ↑ / ↓)</span></li>
                <li class="exam-only-row"><kbd>Space</kbd><span class="help-hb-txt" data-x-vi="Phanh tay (Đề-pa)" data-x-en="Handbrake (Hill start)">Phanh tay (Đề-pa)</span></li>
                <li class="exam-only-row"><kbd>F</kbd><span class="help-str-txt" data-x-vi="Trả thẳng lái" data-x-en="Straighten wheel">Trả thẳng lái</span></li>
                <li class="exam-only-row"><kbd>Shift</kbd><kbd>A/D</kbd><span class="help-lock-txt" data-x-vi="Đánh hết lái 1.5 vòng" data-x-en="Full 1.5-turn lock">Đánh hết lái 1.5 vòng</span></li>
                <li class="scenic-only-row"><kbd>P</kbd><span data-i18n="helpCruise"></span></li>
                <li><kbd>T</kbd><span data-i18n="helpRecover"></span></li>
              </ul>
            </div>
            <div class="help-col">
              <h3 data-i18n="helpVehicle"></h3>
              <ul>
                <li><kbd>E</kbd><span data-i18n="helpIgnition"></span></li>
                <li><kbd>L</kbd><span data-i18n="helpLights"></span></li>
                <li><kbd>Q</kbd><kbd>R</kbd><span data-i18n="helpSignals"></span></li>
                <li><kbd>H</kbd><span data-i18n="helpHazards"></span></li>
                <li class="exam-only-row"><kbd>Z</kbd><kbd>V</kbd><span class="help-look-txt" data-x-vi="Giữ liếc 90° Cột B / Gương phải" data-x-en="Hold 90° B-Pillar / Right mirror">Giữ liếc 90° Cột B / Gương phải</span></li>
                <li class="scenic-only-row"><kbd>X</kbd><span data-i18n="helpWipers"></span></li>
                <li class="scenic-only-row"><kbd>Z</kbd><kbd>V</kbd><span data-i18n="helpDoors"></span></li>
                <li class="scenic-only-row"><kbd>B</kbd><kbd>N</kbd><span data-i18n="helpHoodTrunk"></span></li>
              </ul>
            </div>
            <div class="help-col">
              <h3 data-i18n="helpCamera"></h3>
              <ul>
                <li><kbd>C</kbd><span data-i18n="helpCamSwitch"></span></li>
                <li><kbd>Drag</kbd><span data-i18n="helpCamOrbit"></span></li>
                <li><kbd>Wheel</kbd><span data-i18n="helpCamZoom"></span></li>
                <li><kbd>Esc</kbd><span data-i18n="helpCamEsc"></span></li>
              </ul>
            </div>
          </div>

          <div class="help-grid" data-device-panel="xbox" hidden>
            <div class="help-col">
              <h3 data-x-vi="Lái xe &amp; Hộp số (XInput)" data-x-en="Driving &amp; Gears (XInput)">Lái xe &amp; Hộp số (XInput)</h3>
              <ul>
                <li><kbd class="kbd-xbox">LS ◀▶</kbd><span data-x-vi="Vần vô lăng Vios (±1.5 vòng / tổng 3 vòng)" data-x-en="Toyota Vios ±1.5-turn (3 turns total)">Vần vô lăng Vios (±1.5 vòng / tổng 3 vòng)</span></li>
                <li><kbd class="kbd-xbox">R3</kbd><span data-x-vi="Trả thẳng lái về 0°" data-x-en="Smooth straighten to 0°">Trả thẳng lái về 0°</span></li>
                <li><kbd class="kbd-xbox">LT</kbd><span data-x-vi="Phanh analog — Cò Trái (0–100%)" data-x-en="Analog brake — Left Trigger (0–100%)">Phanh analog — Cò Trái (0–100%)</span></li>
                <li><kbd class="kbd-xbox">RT</kbd><span data-x-vi="Ga analog — Cò Phải (0–100%)" data-x-en="Analog throttle — Right Trigger (0–100%)">Ga analog — Cò Phải (0–100%)</span></li>
                <li><kbd class="kbd-xbox">D-Pad ↑</kbd><kbd class="kbd-xbox">Y</kbd><span data-x-vi="Lên số (P → R → N → D)" data-x-en="Shift up (P → R → N → D)">Lên số (P → R → N → D)</span></li>
                <li><kbd class="kbd-xbox">D-Pad ↓</kbd><kbd class="kbd-xbox">X</kbd><span data-x-vi="Xuống số (D → N → R → P)" data-x-en="Shift down (D → N → R → P)">Xuống số (D → N → R → P)</span></li>
                <li><kbd class="kbd-xbox">B</kbd><span data-x-vi="Phanh tay (Xuất phát / Đề-pa)" data-x-en="Handbrake (Start / Hill)">Phanh tay (Xuất phát / Đề-pa)</span></li>
                <li><kbd class="kbd-xbox">RS ↓</kbd><kbd class="kbd-xbox">A</kbd><span data-x-vi="Rà côn / Đạp côn (Số sàn)" data-x-en="Analog / Full clutch (Manual)">Rà côn / Đạp côn (Số sàn)</span></li>
              </ul>
            </div>
            <div class="help-col">
              <h3 data-x-vi="Tín hiệu &amp; Điểm canh" data-x-en="Signals &amp; Sightlines">Tín hiệu &amp; Điểm canh</h3>
              <ul>
                <li><kbd class="kbd-xbox">LB</kbd><span data-x-vi="Xi-nhan Trái" data-x-en="Left turn signal">Xi-nhan Trái</span></li>
                <li><kbd class="kbd-xbox">RB</kbd><span data-x-vi="Xi-nhan Phải" data-x-en="Right turn signal">Xi-nhan Phải</span></li>
                <li><kbd class="kbd-xbox">Menu</kbd><span data-x-vi="Đèn cảnh báo khẩn cấp" data-x-en="Emergency hazard lights">Đèn cảnh báo khẩn cấp</span></li>
                <li><kbd class="kbd-xbox">D-Pad ◀</kbd><span data-x-vi="Giữ liếc 90° Cột B trái" data-x-en="Hold 90° Left B-Pillar">Giữ liếc 90° Cột B trái</span></li>
                <li><kbd class="kbd-xbox">D-Pad ▶</kbd><span data-x-vi="Giữ liếc Gương phải" data-x-en="Hold Right Mirror glance">Giữ liếc Gương phải</span></li>
                <li><kbd class="kbd-xbox">L3</kbd><span data-x-vi="Nút chờ (gương đã chỉnh nhìn bánh sau sẵn)" data-x-en="Reserved (mirrors pre-aimed at rear tires)">Nút chờ (gương đã chỉnh nhìn bánh sau sẵn)</span></li>
              </ul>
            </div>
            <div class="help-col">
              <h3 data-x-vi="Camera &amp; Machenike G5" data-x-en="Camera &amp; Machenike G5">Camera &amp; Machenike G5</h3>
              <ul>
                <li><kbd class="kbd-xbox">View</kbd><span data-x-vi="Đổi góc Sau xe / Khoang lái / Toàn cảnh" data-x-en="Switch Follow / Cockpit / Overview">Đổi góc Sau xe / Khoang lái / Toàn cảnh</span></li>
                <li><kbd class="kbd-xbox">PC / XInput</kbd><span data-x-vi="Gạt G5 sang chế độ Xbox/PC là tự nhận" data-x-en="Switch G5 to PC/XInput for plug-and-play">Gạt G5 sang chế độ Xbox/PC là tự nhận</span></li>
                <li><kbd class="kbd-xbox">Auto</kbd><span data-x-vi="Động cần/cò ga tự thoát Mô Phỏng" data-x-en="Stick/trigger overrides Auto-Demo">Động cần/cò ga tự thoát Mô Phỏng</span></li>
              </ul>
            </div>
          </div>

          <div class="help-grid" data-device-panel="wheel" hidden>
            <div class="help-col">
              <h3 data-x-vi="Vô lăng &amp; 3 Bàn đạp USB" data-x-en="Wheel &amp; 3-Pedal Rig">Vô lăng &amp; 3 Bàn đạp USB</h3>
              <ul>
                <li><kbd>Wheel</kbd><span data-x-vi="Đánh lái tuyến tính 1:1 (deadzone 0.006)" data-x-en="1:1 linear steering (0.006 deadzone)">Đánh lái tuyến tính 1:1 (deadzone 0.006)</span></li>
                <li><kbd>Gas</kbd><span data-x-vi="Bàn đạp Ga analog (tự căn mốc nghỉ)" data-x-en="Analog Gas pedal (auto resting baseline)">Bàn đạp Ga analog (tự căn mốc nghỉ)</span></li>
                <li><kbd>Brake</kbd><span data-x-vi="Bàn đạp Phanh analog" data-x-en="Analog Brake pedal">Bàn đạp Phanh analog</span></li>
                <li><kbd>Clutch</kbd><span data-x-vi="Bàn đạp Côn (Số sàn)" data-x-en="Analog Clutch pedal (Manual)">Bàn đạp Côn (Số sàn)</span></li>
              </ul>
            </div>
            <div class="help-col">
              <h3 data-x-vi="Lẫy &amp; Tín hiệu" data-x-en="Paddles &amp; Signals">Lẫy &amp; Tín hiệu</h3>
              <ul>
                <li><kbd>LB / RB</kbd><span data-x-vi="Xi-nhan Trái / Phải" data-x-en="Left / Right signals">Xi-nhan Trái / Phải</span></li>
                <li><kbd>D-Pad ↑↓</kbd><span data-x-vi="Chuyển số P ↔ R ↔ N ↔ D" data-x-en="Shift gears P ↔ R ↔ N ↔ D">Chuyển số P ↔ R ↔ N ↔ D</span></li>
                <li><kbd>B</kbd><span data-x-vi="Phanh tay" data-x-en="Handbrake">Phanh tay</span></li>
                <li><kbd>Menu</kbd><span data-x-vi="Đèn khẩn cấp (Hazard)" data-x-en="Hazard lights">Đèn khẩn cấp (Hazard)</span></li>
              </ul>
            </div>
            <div class="help-col">
              <h3 data-x-vi="Tương thích" data-x-en="Supported Hardware">Tương thích</h3>
              <ul>
                <li><kbd>Logitech</kbd><span data-x-vi="G29 / G920 / G923 / G27 / G25" data-x-en="G29 / G920 / G923 / G27 / G25">G29 / G920 / G923 / G27 / G25</span></li>
                <li><kbd>Others</kbd><span data-x-vi="Thrustmaster, PXN, Moza, Fanatec, Hori" data-x-en="Thrustmaster, PXN, Moza, Fanatec, Hori">Thrustmaster, PXN, Moza, Fanatec, Hori</span></li>
                <li><kbd>D-Pad ◀▶</kbd><span data-x-vi="Liếc 90° Cột B / Gương phải" data-x-en="90° B-Pillar / Right mirror">Liếc 90° Cột B / Gương phải</span></li>
              </ul>
            </div>
          </div>
          <footer class="help-footer">
            <div class="help-credits">
              <a href="${import.meta.env.BASE_URL}audio/sls/ATTRIBUTION.md" target="_blank" rel="noopener" data-i18n="creditEngine"></a>
              <a href="${import.meta.env.BASE_URL}audio/radio/ATTRIBUTION.md" target="_blank" rel="noopener" data-i18n="creditMusic"></a>
              <a href="${import.meta.env.BASE_URL}models/cars/ATTRIBUTION.md" target="_blank" rel="noopener">Toyota Corolla E180: Armored Wave (CC BY 4.0)</a>
            </div>
            <div class="help-utility">
              <button type="button" class="pill-action help-mode-btn"></button>
              <button type="button" class="pill-action help-lang-btn"></button>
              <button type="button" class="pill-action help-replay-btn" data-i18n="replayIntro"></button>
            </div>
          </footer>
        </section>
      </div>
    `)

    this.hudRoot = container.querySelector('.hud')!
    this.hudRoot.querySelector<HTMLButtonElement>('.corner-exit-sun')!.onclick = () => {
      this.closePopovers()
      this.actions.replayIntro()
    }
    this.helpBackdrop = container.querySelector('.help-backdrop')!
    this.helpModal = container.querySelector('.help-modal')!
    this.helpDeviceSelect = container.querySelector('.help-device-select')!
    this.debug = container.querySelector('.debug')!
    this.toastEl = container.querySelector('.hud-toast')!
    this.helpDeviceSelect.onchange = () => this.setHelpDevice(this.helpDeviceSelect.value as HelpInputDevice)

    this.routeSelect = container.querySelector('.cruise-route')!
    this.routeNextEl = container.querySelector('.route-next-badge')!
    this.routeSelect.onchange = () => this.actions.route(this.routeSelect.value as CruisePreference)

    this.navPill = container.querySelector('.nav-pill')!
    this.navDot = container.querySelector('.nav-dot')!
    this.navText = container.querySelector('.nav-text')!
    this.navMetric = container.querySelector('.nav-metric')!
    this.navPill.onclick = () => this.actions.cruise()

    this.iconButtons = {
      atmosphere: container.querySelector('[data-popover="atmosphere"]')!,
      radio: container.querySelector('[data-popover="radio"]')!,
      vehicle: container.querySelector('[data-popover="vehicle"]')!,
      settings: container.querySelector('[data-popover="settings"]')!,
      help: container.querySelector('[data-popover="help"]')!,
    }
    this.popovers = {
      atmosphere: container.querySelector('[data-panel="atmosphere"]')!,
      radio: container.querySelector('[data-panel="radio"]')!,
      vehicle: container.querySelector('[data-panel="vehicle"]')!,
      settings: container.querySelector('[data-panel="settings"]')!,
    }
    this.rainDot = container.querySelector('.rain-dot')!
    this.vehicleDot = container.querySelector('.vehicle-dot')!
    this.gfxGpuEl = container.querySelector('.gfx-gpu-info')!
    this.autoGfxBanner = container.querySelector('.graphics-auto-banner')!

    for (const id of ['atmosphere', 'radio', 'vehicle', 'settings', 'help'] as const) {
      this.iconButtons[id].onclick = event => {
        event.stopPropagation()
        this.togglePopover(id)
      }
    }

    container.querySelector<HTMLButtonElement>('.settings-close')!.onclick = () => this.closePopovers()
    for (const preset of ['default', 'low', 'ultra-low'] as const) {
      const btn = container.querySelector<HTMLButtonElement>(`[data-gfx="${preset}"]`)!
      btn.onclick = () => this.actions.setGraphicsPreset(preset)
      this.gfxButtons.set(preset, btn)
    }
    container.querySelector<HTMLButtonElement>('.graphics-auto-open')!.onclick = event => {
      event.stopPropagation()
      this.autoGfxBanner.hidden = true
      this.autoGfxTimer = 0
      this.openSettings()
    }
    container.querySelector<HTMLButtonElement>('.graphics-auto-close')!.onclick = () => {
      this.autoGfxBanner.hidden = true
      this.autoGfxTimer = 0
    }

    for (const time of ['day', 'dusk', 'night'] as const) {
      const btn = container.querySelector<HTMLButtonElement>(`[data-panel="atmosphere"] [data-time="${time}"]`)!
      btn.onclick = () => this.actions.timeOfDay(time)
      this.timeButtons.set(time, btn)
    }
    for (const weather of ['sunny', 'cloudy', 'rain'] as const) {
      const btn = container.querySelector<HTMLButtonElement>(`[data-weather="${weather}"]`)!
      btn.onclick = () => this.actions.weather(weather)
      this.weatherButtons.set(weather, btn)
    }
    this.autoWeatherButton = container.querySelector('[data-action="auto-weather"]')!
    this.autoWeatherButton.onclick = () => {
      const next = this.autoWeatherButton.getAttribute('aria-pressed') !== 'true'
      this.autoWeatherButton.setAttribute('aria-pressed', String(next))
      this.actions.autoWeather(next)
    }
    for (const mode of ['AUTO', 'ON', 'OFF'] as const) {
      const btn = container.querySelector<HTMLButtonElement>(`[data-lights="${mode}"]`)!
      btn.onclick = () => this.actions.headlights(mode)
      this.headlightButtons.set(mode, btn)
    }
    for (const mode of ['AUTO', 'OFF', 'LOW', 'HIGH'] as const) {
      const btn = container.querySelector<HTMLButtonElement>(`[data-wipers="${mode}"]`)!
      btn.onclick = () => this.actions.wipers(mode)
      this.wiperButtons.set(mode, btn)
    }

    this.musicButton = container.querySelector('.music-toggle')!
    this.musicButton.onclick = () => this.actions.music()
    for (const track of radioTracks) {
      const btn = container.querySelector<HTMLButtonElement>(`[data-track="${track.id}"]`)!
      btn.onclick = () => this.actions.track(track.id)
      this.trackButtons.set(track.id, btn)
    }

    this.vehButtons = {
      engine: container.querySelector('[data-veh="engine"]')!,
      hazards: container.querySelector('[data-veh="hazards"]')!,
      leftSignal: container.querySelector('[data-veh="leftSignal"]')!,
      rightSignal: container.querySelector('[data-veh="rightSignal"]')!,
      leftDoor: container.querySelector('[data-veh="leftDoor"]')!,
      rightDoor: container.querySelector('[data-veh="rightDoor"]')!,
      hood: container.querySelector('[data-veh="hood"]')!,
      trunk: container.querySelector('[data-veh="trunk"]')!,
    }
    this.vehButtons.engine.onclick = () => this.actions.engine()
    this.vehButtons.hazards.onclick = () => this.actions.hazards()
    this.vehButtons.leftSignal.onclick = () => this.actions.signal('left')
    this.vehButtons.rightSignal.onclick = () => this.actions.signal('right')
    this.vehButtons.leftDoor.onclick = () => this.actions.door('left')
    this.vehButtons.rightDoor.onclick = () => this.actions.door('right')
    this.vehButtons.hood.onclick = () => this.actions.hood()
    this.vehButtons.trunk.onclick = () => this.actions.trunk()
    container.querySelector<HTMLButtonElement>('[data-veh-exam="lights"]')!.onclick = () => this.actions.headlights(this.prevState.headlightMode === 'ON' ? 'OFF' : 'ON')
    container.querySelector<HTMLButtonElement>('[data-veh-exam="handbrake"]')!.onclick = () => this.actions.toggleHandbrake()
    container.querySelector<HTMLButtonElement>('[data-veh-exam="mirrorDip"]')!.onclick = () => this.actions.toggleMirrorDip()
    container.querySelector<HTMLButtonElement>('[data-action="veh-recover"]')!.onclick = () => {
      this.actions.recover()
      this.closePopovers()
    }

    this.examClassWrap = container.querySelector('.exam-class-wrap')!
    this.examClassBtn = container.querySelector('.exam-class-btn')!
    this.examClassMenu = container.querySelector('.exam-class-menu')!
    this.examClassBtn.onclick = () => this.setExamClassOpen(!this.examClassOpen)
    this.examClassMenu.querySelectorAll<HTMLButtonElement>('.exam-class-item:not(:disabled)').forEach(item => {
      item.onclick = () => this.setExamClassOpen(false)
    })

    this.speedValue = container.querySelector('.speed-value')!
    this.gearBadge = container.querySelector('.gear-badge')!
    this.hudDLamp = container.querySelector('.hud-d-lamp')!
    this.rpmFill = container.querySelector('.rpm-fill')!
    this.rpmText = container.querySelector('.rpm-text')!
    this.engineBtn = container.querySelector('.ignition-btn')!
    this.cruiseBtn = container.querySelector('.cruise-toggle')!
    this.recoverBtn = container.querySelector('.recover-car')!
    this.camChaseBtn = container.querySelector('[data-cam="chase"]')!
    this.camMiniatureBtn = container.querySelector('[data-cam="miniature"]')!
    this.camCockpitBtn = container.querySelector('[data-cam="cockpit"]')!
    this.lampLeft = container.querySelector('.lamp-left')!
    this.lampRight = container.querySelector('.lamp-right')!
    this.lampHazard = container.querySelector('.lamp-hazard')!
    this.lampLights = container.querySelector('.lamp-lights')!
    this.lampWipers = container.querySelector('.lamp-wipers')!

    this.engineBtn.onclick = () => this.actions.engine()
    this.cruiseBtn.onclick = () => this.actions.cruise()
    this.recoverBtn.onclick = () => this.actions.recover()
    this.camChaseBtn.onclick = () => this.actions.camera('chase')
    this.camMiniatureBtn.onclick = () => this.actions.camera('miniature')
    this.camCockpitBtn.onclick = () => this.actions.camera('cockpit')

    this.helpBackdrop.querySelector<HTMLButtonElement>('.help-close')!.onclick = () => this.closePopovers()
    this.helpBackdrop.onclick = event => {
      if (event.target === this.helpBackdrop) this.closePopovers()
    }
    this.helpBackdrop.querySelector<HTMLButtonElement>('.help-lang-btn')!.onclick = () => {
      this.actions.language(this.language === 'en' ? 'vi' : 'en')
    }
    this.helpBackdrop.querySelector<HTMLButtonElement>('.help-mode-btn')!.onclick = () => {
      this.closePopovers()
      this.actions.switchMode()
    }
    this.helpBackdrop.querySelector<HTMLButtonElement>('.help-replay-btn')!.onclick = () => {
      this.closePopovers()
      this.actions.replayIntro()
    }

    window.addEventListener('pointerdown', this.onOutsidePointerDown)
    window.addEventListener('keydown', this.onKeyDown)

    this.setLanguage(language)
    this.debug.textContent = this.details
  }

  private setExamClassOpen(open: boolean) {
    this.examClassOpen = open
    this.examClassMenu.hidden = !open
    this.examClassBtn.setAttribute('aria-expanded', String(open))
  }

  private onOutsidePointerDown = (event: PointerEvent) => {
    const target = event.target as Node | null
    if (!target) return
    if (this.examClassOpen && !this.examClassWrap.contains(target)) {
      this.setExamClassOpen(false)
    }
    if (!this.openPopover || this.openPopover === 'help') return
    if (this.openPopover === 'settings') {
      if (this.popovers.settings.contains(target) || this.iconButtons.settings.contains(target)) return
      this.closePopovers()
      return
    }
    const rightContainer = this.hudRoot.querySelector('.hud-top-right')
    if (rightContainer && !rightContainer.contains(target)) this.closePopovers()
  }

  private onKeyDown = (event: KeyboardEvent) => {
    if (event.code === 'Escape') {
      if (this.examClassOpen) this.setExamClassOpen(false)
      if (this.openPopover) this.closePopovers()
    }
  }

  togglePopover(id: PopoverId) {
    if (this.openPopover === id) this.closePopovers()
    else {
      this.closePopovers()
      this.openPopover = id
      this.iconButtons[id].setAttribute('aria-expanded', 'true')
      if (id === 'help') this.helpBackdrop.hidden = false
      else this.popovers[id].hidden = false
    }
  }

  openHelp(device?: HelpInputDevice) {
    this.closePopovers()
    if (device) this.setHelpDevice(device)
    this.openPopover = 'help'
    this.iconButtons.help.setAttribute('aria-expanded', 'true')
    this.helpBackdrop.hidden = false
  }

  openSettings() {
    if (this.openPopover === 'settings') {
      this.closePopovers()
      return
    }
    this.closePopovers()
    this.openPopover = 'settings'
    this.iconButtons.settings.setAttribute('aria-expanded', 'true')
    this.popovers.settings.hidden = false
  }

  setGraphicsState(preset: GraphicsPreset, gpuLabel: string) {
    for (const [key, btn] of this.gfxButtons) {
      btn.setAttribute('aria-pressed', String(key === preset))
    }
    const shortGpu = gpuLabel.length > 52 ? `${gpuLabel.slice(0, 49)}…` : gpuLabel
    this.gfxGpuEl.textContent = `GPU: ${shortGpu}`
  }

  showAutoGraphicsBanner() {
    const textEl = this.autoGfxBanner.querySelector<HTMLElement>('.graphics-auto-text')
    if (textEl) {
      textEl.textContent = this.language === 'vi'
        ? 'Đã tự động tối ưu đồ họa cho thiết bị của bạn (Có thể chỉnh lại trong Cài đặt)'
        : 'Graphics auto-optimized for your device (adjustable in Settings)'
    }
    this.autoGfxBanner.hidden = false
    this.autoGfxTimer = 9.0
  }

  setHelpDevice(device: HelpInputDevice) {
    this.helpModal.dataset.device = device
    if (this.helpDeviceSelect.value !== device) this.helpDeviceSelect.value = device
    for (const panel of this.helpModal.querySelectorAll<HTMLElement>('[data-device-panel]')) {
      panel.hidden = panel.dataset.devicePanel !== device
    }
  }

  closePopovers() {
    if (!this.openPopover) return
    this.iconButtons[this.openPopover].setAttribute('aria-expanded', 'false')
    for (const panel of Object.values(this.popovers)) panel.hidden = true
    this.helpBackdrop.hidden = true
    this.openPopover = null
  }

  setExperienceMode(mode: 'exam' | 'scenic') {
    this.hudRoot.dataset.expMode = mode
    this.helpBackdrop.dataset.expMode = mode
    const brand = this.hudRoot.querySelector<HTMLElement>('.brand-mark')
    if (brand) brand.innerHTML = mode === 'exam' ? 'COROLLA <strong>HẠNG B</strong>' : 'SLS <strong>AMG</strong>'
    const eyebrow = this.helpBackdrop.querySelector<HTMLElement>('.help-eyebrow')
    if (eyebrow) eyebrow.textContent = mode === 'exam' ? 'TOYOTA COROLLA E180 · HẠNG B' : 'MERCEDES-BENZ SLS AMG'
    const modeBtn = this.helpBackdrop.querySelector<HTMLElement>('.help-mode-btn')
    if (modeBtn) {
      modeBtn.textContent = mode === 'exam'
        ? (this.language === 'vi' ? 'Sang Phố Nhật SLS' : 'Switch to Sakura SLS')
        : (this.language === 'vi' ? 'Sang Sân Sát Hạch VN' : 'Switch to VN Exam Grounds')
    }
  }

  setHudVisible(visible: boolean) {
    this.hudRoot.dataset.visible = String(visible)
    if (!visible && this.examClassOpen) this.setExamClassOpen(false)
    if (!visible && this.openPopover && this.openPopover !== 'help' && this.openPopover !== 'settings') this.closePopovers()
  }

  setLanguage(language: Language) {
    this.language = language
    const t = copy[language]
    this.hudRoot.lang = language
    this.helpBackdrop.lang = language
    for (const el of [...this.hudRoot.querySelectorAll<HTMLElement>('[data-i18n]'), ...this.helpBackdrop.querySelectorAll<HTMLElement>('[data-i18n]')]) {
      const key = el.dataset.i18n as keyof typeof t
      if (key in t) el.textContent = t[key]
    }
    this.iconButtons.atmosphere.title = this.iconButtons.atmosphere.ariaLabel = t.atmosphereTitle
    this.iconButtons.radio.title = this.iconButtons.radio.ariaLabel = t.radioTitle
    this.iconButtons.vehicle.title = this.iconButtons.vehicle.ariaLabel = t.vehicleTitle
    this.iconButtons.settings.title = this.iconButtons.settings.ariaLabel = language === 'vi' ? 'Cài đặt đồ họa' : 'Graphics Settings'
    this.iconButtons.help.title = this.iconButtons.help.ariaLabel = t.helpTitle
    this.recoverBtn.title = this.recoverBtn.ariaLabel = `${t.recover} (T)`
    this.cruiseBtn.title = this.cruiseBtn.ariaLabel = `${t.cruiseToggle} (P)`
    this.engineBtn.title = this.engineBtn.ariaLabel = `${t.engine} (E)`
    this.routeSelect.setAttribute('aria-label', t.routeLabel)
    this.helpBackdrop.querySelector<HTMLElement>('.help-lang-btn')!.textContent = language === 'en' ? 'Tiếng Việt (VI)' : 'English (EN)'
    const exitSun = this.hudRoot.querySelector<HTMLButtonElement>('.corner-exit-sun')
    if (exitSun) {
      const label = language === 'vi' ? 'Thoát về màn hình chính' : 'Exit to menu'
      exitSun.title = exitSun.ariaLabel = label
    }
    const vi = language === 'vi'
    const opts = this.helpDeviceSelect.options
    if (opts.length >= 3) {
      opts[0].textContent = vi ? 'Bàn phím & Chuột' : 'Keyboard & Mouse'
      opts[1].textContent = vi ? 'Tay cầm Xbox (Machenike G5)' : 'Xbox Gamepad (Machenike G5)'
      opts[2].textContent = vi ? 'Vô lăng & Bàn đạp USB' : 'Racing Wheel & Pedals'
    }
    const vehXboxTitle = this.hudRoot.querySelector<HTMLElement>('.veh-xbox-title')
    if (vehXboxTitle) vehXboxTitle.textContent = vi ? 'Tay cầm Xbox (Machenike G5)' : 'Xbox Gamepad (Machenike G5)'
    for (const el of [
      ...this.hudRoot.querySelectorAll<HTMLElement>('[data-x-vi]'),
      ...this.helpBackdrop.querySelectorAll<HTMLElement>('[data-x-vi]'),
      ...this.popovers.settings.querySelectorAll<HTMLElement>('[data-x-vi]'),
      ...this.autoGfxBanner.querySelectorAll<HTMLElement>('[data-x-vi]'),
    ]) {
      const txt = vi ? el.dataset.xVi : el.dataset.xEn
      if (txt) el.textContent = txt
    }
  }

  showToast(message: string) {
    this.toastEl.textContent = message
    this.toastEl.dataset.active = 'true'
    this.toastTimer = 2.4
  }

  ready(size: Vector3, nodes: number, meshes: number) {
    this.details = `Model: loaded\nX / Y / Z: ${size.toArray().map(n => n.toFixed(3)).join(' / ')} units\nNodes: ${nodes} · Meshes: ${meshes}`
    this.debug.textContent = this.details
  }

  recovered(nearby: boolean) {
    const t = copy[this.language]
    this.showToast(nearby ? t.recoveredNearby : t.recoveredSafe)
  }

  setUpcoming(instruction: string, distance: string) {
    this.lastUpcoming = instruction
    this.lastDistance = distance
  }

  cruise({ mode, hint, targetSpeed, yieldingToWildlife, circuitId, pendingRoute }: AutoCruise, speed: number) {
    const t = copy[this.language]
    const active = mode !== 'off'
    const stateKey = yieldingToWildlife ? 'wildlife' : mode
    if (this.navPill.dataset.mode !== stateKey) {
      this.navPill.dataset.mode = stateKey
      this.navPill.setAttribute('aria-pressed', String(mode === 'on' || mode === 'obstacle'))
      this.cruiseBtn.setAttribute('aria-pressed', String(mode === 'on' || mode === 'obstacle'))
      this.cruiseBtn.dataset.mode = stateKey
    }

    let label: string
    let metric: string
    if (active) {
      const base = yieldingToWildlife ? t.cruiseWildlife : mode === 'on' ? t.cruiseOn : mode === 'obstacle' ? t.cruiseObstacle : t.cruiseLost
      const hintLabel = hint === 'engine' ? ` · ${t.cruiseHintEngine}` : hint === 'recover' ? ` · ${t.cruiseHintRecover}` : ''
      label = base + hintLabel
      metric = `${Math.round(Math.abs(speed) * 3.6)} / ${Math.round(targetSpeed * 3.6)} km/h`
    } else {
      label = this.lastUpcoming || (circuitId ? cruiseItineraryNames[circuitId] : t.cruiseOff)
      metric = this.lastDistance
    }
    if (this.navText.textContent !== label) this.navText.textContent = label
    if (this.navMetric.textContent !== metric) this.navMetric.textContent = metric
    this.navDot.dataset.active = String(active)

    if (pendingRoute) {
      const nextText = `${t.routeNext} ${cruiseItineraryNames[pendingRoute]}`
      if (this.routeNextEl.textContent !== nextText) this.routeNextEl.textContent = nextText
      this.routeNextEl.hidden = false
    } else {
      this.routeNextEl.hidden = true
    }
  }

  environment(time: TimeOfDay, weather: WeatherCondition, autoWeather: boolean, state: CarState) {
    const t = copy[this.language]
    if (this.lastIconTime !== time) {
      this.lastIconTime = time
      this.iconButtons.atmosphere.querySelector('.icon-slot')!.innerHTML = time === 'night' ? icons.moon : time === 'dusk' ? icons.dusk : icons.sun
    }
    this.rainDot.hidden = weather !== 'rain'
    for (const [key, btn] of this.timeButtons) {
      const pressed = String(key === time)
      if (btn.getAttribute('aria-pressed') !== pressed) btn.setAttribute('aria-pressed', pressed)
    }
    for (const [key, btn] of this.weatherButtons) {
      const pressed = String(key === weather)
      if (btn.getAttribute('aria-pressed') !== pressed) btn.setAttribute('aria-pressed', pressed)
    }
    const autoPressed = String(autoWeather)
    if (this.autoWeatherButton.getAttribute('aria-pressed') !== autoPressed) this.autoWeatherButton.setAttribute('aria-pressed', autoPressed)

    for (const [mode, btn] of this.headlightButtons) {
      const pressed = String(state.headlightMode === mode)
      if (btn.getAttribute('aria-pressed') !== pressed) btn.setAttribute('aria-pressed', pressed)
    }
    const autoLabel = state.headlightMode === 'AUTO' ? `${t.auto} · ${state.headlights ? t.on : t.off}` : t.auto
    const autoLightBtn = this.headlightButtons.get('AUTO')!
    if (autoLightBtn.textContent !== autoLabel) autoLightBtn.textContent = autoLabel

    for (const [mode, btn] of this.wiperButtons) {
      const pressed = String(state.wiperControl === mode)
      if (btn.getAttribute('aria-pressed') !== pressed) btn.setAttribute('aria-pressed', pressed)
    }
  }

  vehicle(state: CarState, cameraMode: CameraMode, autoWeather: boolean) {
    const t = copy[this.language]
    const kmh = Math.round(Math.abs(state.speed) * 3.6)
    const speedStr = String(kmh)
    if (this.speedValue.textContent !== speedStr) this.speedValue.textContent = speedStr

    const gear = !state.engineRunning
      ? (state.ignition === 'STARTING' ? '…' : 'OFF')
      : state.trainingMode
        ? state.gear
        : (kmh < 1 ? 'P' : state.direction === 'REVERSE' ? 'R' : 'D')
    if (this.gearBadge.textContent !== gear) this.gearBadge.textContent = gear
    this.gearBadge.dataset.state = state.ignition

    const rpmRatio = Math.min(1, Math.max(0, state.rpm / state.options.maxRpm))
    this.rpmFill.style.transform = `scaleX(${rpmRatio.toFixed(3)})`
    this.rpmFill.dataset.redline = String(state.rpm > 5400)
    const rpmStr = `${Math.round(state.rpm)} RPM`
    if (this.rpmText.textContent !== rpmStr) this.rpmText.textContent = rpmStr

    if (this.engineBtn.dataset.state !== state.ignition) {
      this.engineBtn.dataset.state = state.ignition
      this.engineBtn.setAttribute('aria-pressed', String(state.engineRunning || state.ignition === 'STARTING'))
    }

    // Tell-tale lamps
    const leftBlink = (state.leftIndicator || state.hazardLights) && state.blinkOn
    const rightBlink = (state.rightIndicator || state.hazardLights) && state.blinkOn
    this.lampLeft.dataset.on = String(leftBlink)
    this.lampRight.dataset.on = String(rightBlink)
    this.lampHazard.dataset.on = String(state.hazardLights && state.blinkOn)
    this.lampLights.dataset.on = String(state.headlights)
    this.lampLights.dataset.auto = String(state.headlightMode === 'AUTO')
    this.lampWipers.dataset.on = String(state.wiperMode !== 'OFF')
    this.lampWipers.dataset.auto = String(state.wiperControl === 'AUTO')

    // Camera selector
    this.hudRoot.dataset.camera = cameraMode
    this.camChaseBtn.setAttribute('aria-pressed', String(cameraMode === 'chase'))
    this.camMiniatureBtn.setAttribute('aria-pressed', String(cameraMode === 'miniature' || cameraMode === 'orbit'))
    this.camCockpitBtn.setAttribute('aria-pressed', String(cameraMode === 'cockpit'))

    // Vehicle popover chips
    this.vehButtons.engine.setAttribute('aria-pressed', String(state.engineRunning || state.ignition === 'STARTING'))
    this.vehButtons.hazards.setAttribute('aria-pressed', String(state.hazardLights))
    this.vehButtons.leftSignal.setAttribute('aria-pressed', String(state.leftIndicator))
    this.vehButtons.rightSignal.setAttribute('aria-pressed', String(state.rightIndicator))
    this.vehButtons.leftDoor.setAttribute('aria-pressed', String(state.leftDoor.targetOpen))
    this.vehButtons.rightDoor.setAttribute('aria-pressed', String(state.rightDoor.targetOpen))
    this.vehButtons.hood.setAttribute('aria-pressed', String(state.hood.targetOpen))
    this.vehButtons.trunk.setAttribute('aria-pressed', String(state.trunk.targetOpen))
    const exLights = this.hudRoot.querySelector<HTMLElement>('[data-veh-exam="lights"]')
    const exHb = this.hudRoot.querySelector<HTMLElement>('[data-veh-exam="handbrake"]')
    if (exLights) exLights.setAttribute('aria-pressed', String(state.headlights))
    if (exHb) exHb.setAttribute('aria-pressed', String(state.handbrake))
    const engineOn = state.engineRunning || state.ignition === 'STARTING'
    const warningOn = state.trainingMode
      ? (state.hazardLights || state.handbrake)
      : (state.leftDoor.targetOpen || state.rightDoor.targetOpen || state.hood.targetOpen || state.trunk.targetOpen || state.hazardLights)
    this.vehicleDot.hidden = !(engineOn || warningOn)
    this.vehicleDot.dataset.state = warningOn ? 'warn' : engineOn ? 'engine' : 'off'

    // Interaction feedback toasts on state transitions
    if (this.snapshotReady && this.hudRoot.dataset.visible === 'true') {
      if (state.ignition !== this.prevState.ignition) {
        if (state.ignition === 'STARTING') this.showToast(t.toastEngineStart)
        else if (state.ignition === 'STOPPING') this.showToast(t.toastEngineStop)
      }
      if (state.headlightMode !== this.prevState.headlightMode) {
        this.showToast(state.headlightMode === 'ON' ? t.toastLightsOn : state.headlightMode === 'OFF' ? t.toastLightsOff : t.toastLightsAuto)
      }
      if (state.wiperControl !== this.prevState.wiperControl) {
        const wMap = { AUTO: t.auto, OFF: t.off, LOW: t.low, HIGH: t.high }
        this.showToast(`${t.toastWipers} · ${wMap[state.wiperControl]}`)
      }
      if (state.hazardLights !== this.prevState.hazards) {
        this.showToast(state.hazardLights ? t.toastHazardsOn : t.toastHazardsOff)
      }
      if (state.leftDoor.targetOpen !== this.prevState.leftDoor) {
        this.showToast(state.leftDoor.targetOpen ? t.toastLeftDoorOpen : t.toastLeftDoorClose)
      }
      if (state.rightDoor.targetOpen !== this.prevState.rightDoor) {
        this.showToast(state.rightDoor.targetOpen ? t.toastRightDoorOpen : t.toastRightDoorClose)
      }
      if (state.hood.targetOpen !== this.prevState.hood) {
        this.showToast(state.hood.targetOpen ? t.toastHoodOpen : t.toastHoodClose)
      }
      if (state.trunk.targetOpen !== this.prevState.trunk) {
        this.showToast(state.trunk.targetOpen ? t.toastTrunkOpen : t.toastTrunkClose)
      }
      if (cameraMode !== this.prevState.camera && cameraMode !== 'orbit') {
        this.showToast(cameraMode === 'chase' ? t.toastCameraChase : cameraMode === 'cockpit' ? t.toastCameraCockpit : t.toastCameraMiniature)
      }
      if (autoWeather !== this.prevState.autoWeather) {
        this.showToast(autoWeather ? t.toastAutoWeatherOn : t.toastAutoWeatherOff)
      }
    }
    this.snapshotReady = true
    this.prevState = {
      ignition: state.ignition,
      headlightMode: state.headlightMode,
      wiperControl: state.wiperControl,
      hazards: state.hazardLights,
      leftDoor: state.leftDoor.targetOpen,
      rightDoor: state.rightDoor.targetOpen,
      hood: state.hood.targetOpen,
      trunk: state.trunk.targetOpen,
      camera: cameraMode,
      autoWeather,
    }
  }

  music(playing: boolean, unavailable: boolean, track: RadioTrack) {
    const t = copy[this.language]
    const pressed = String(playing)
    if (this.musicButton.getAttribute('aria-pressed') !== pressed) this.musicButton.setAttribute('aria-pressed', pressed)
    if (this.iconButtons.radio.getAttribute('aria-pressed') !== pressed) this.iconButtons.radio.setAttribute('aria-pressed', pressed)
    const label = unavailable ? t.musicUnavailable : playing ? t.musicPause : t.musicPlay
    if (this.musicButton.textContent !== label) this.musicButton.textContent = label
    for (const [id, btn] of this.trackButtons) {
      const active = String(id === track)
      if (btn.getAttribute('aria-pressed') !== active) btn.setAttribute('aria-pressed', active)
      btn.dataset.playing = String(playing && id === track)
    }
  }

  /** Flashes the authentic ECOTEK "D" emergency-stop lamp right inside the bottom-left speedometer cluster! */
  setEmergencyDLamp(mode: 'off' | 'warn' | 'alarm') {
    const show = mode !== 'off'
    if (this.hudDLamp.hidden === show) this.hudDLamp.hidden = !show
    if (show && this.hudDLamp.dataset.mode !== mode) {
      this.hudDLamp.dataset.mode = mode
    }
  }

  update(delta: number) {
    if (this.toastTimer > 0 && (this.toastTimer -= delta) <= 0) {
      this.toastEl.dataset.active = 'false'
    }
    if (this.autoGfxTimer > 0 && (this.autoGfxTimer -= delta) <= 0) {
      this.autoGfxBanner.hidden = true
    }
    this.elapsed += delta
    this.frames++
    if (this.elapsed >= 0.5) {
      this.debug.textContent = `${this.details}\n${Math.round(this.frames / this.elapsed)} FPS · ${(this.elapsed / this.frames * 1000).toFixed(1)} ms`
      this.elapsed = this.frames = 0
    }
  }

  dispose() {
    window.removeEventListener('pointerdown', this.onOutsidePointerDown)
    window.removeEventListener('keydown', this.onKeyDown)
    this.hudRoot.remove()
    this.popovers.settings.remove()
    this.autoGfxBanner.remove()
    this.helpBackdrop.remove()
  }
}
