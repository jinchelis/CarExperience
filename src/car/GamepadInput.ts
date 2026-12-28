import { MathUtils } from 'three'
import type { CarState } from './CarState.ts'

export type ControllerKind = 'none' | 'gamepad' | 'wheel'
export type HapticKind = 'chime' | 'warn' | 'curb' | 'deduct' | 'emergency' | 'click'

type DualRumbleActuator = {
  playEffect?: (
    type: 'dual-rumble',
    params: { startDelay?: number; duration: number; strongMagnitude: number; weakMagnitude: number },
  ) => Promise<unknown>
}

export interface GamepadCallbacks {
  onConnect?: (kind: ControllerKind, name: string) => void
  onDisconnect?: () => void
  onShiftGear?: (delta: -1 | 1) => void
  onQuickLook?: (preset: 'front' | 'left-bpillar' | 'right-mirror') => void
  onSwitchCamera?: () => void
  onToggleMirrorDip?: () => void
  onStraighten?: () => void
  onManualOverride?: () => void
}

const WHEEL_ID_REGEX = /wheel|g29|g920|g923|g27|g25|driving\s?force|thrustmaster|t150|t248|t300|t500|tx\b|pxn|fanatec|moza|simagic|hori\s?rwa/i

/**
 * Precision dual-zone steering curve for Hall-Effect / Xbox thumbsticks (e.g. Machenike G5):
 * - Smooth micro-deadzone (0.08) eliminates drift and accidental thumb twitch
 * - Heavy cubic blend (`0.12*x + 0.88*x^3`) gives ultra-fine, calm micro-adjustments on small stick nudges
 *   while still reaching full ±540° lock smoothly at the stick rim!
 */
export function shapeGamepadStick(raw: number, deadzone = 0.08): number {
  const abs = Math.abs(raw)
  if (abs <= deadzone) return 0
  const norm = Math.min(1, (abs - deadzone) / (1 - deadzone))
  const shaped = 0.12 * norm + 0.88 * norm * norm * norm
  return Math.sign(raw) * shaped
}

function shapeTrigger(raw: number, deadzone = 0.03, power = 1.4): number {
  if (!Number.isFinite(raw) || raw <= deadzone) return 0
  const norm = Math.min(1, (raw - deadzone) / (1 - deadzone))
  return Math.pow(norm, power)
}

function applyLinearDeadzone(val: number, deadzone: number): number {
  const abs = Math.abs(val)
  if (abs <= deadzone) return 0
  return Math.sign(val) * Math.min(1, (abs - deadzone) / (1 - deadzone))
}

/**
 * Zero-dependency Web Gamepad API driver tuned for rock-solid accuracy on BOTH:
 * 1. Precision Gamepads (Machenike G5 / Xbox / PS4 / PS5 DualSense / Switch Pro):
 *    - Left Stick X: cubic-linear precision curve + micro-jitter deadband + hydraulic rate-limited
 *      adaptive smoothing (crisp turn-in, calm speed-aware centering, Bài 9 high-speed stabilization)
 *    - RT / LT: progressive analog Gas & Brake (ultra-smooth 1–4 km/h creeping & soft yellow-line stops)
 *    - RS ↓ / A: analog / full Clutch in B2 manual mode
 *    - LB / RB: Left / Right Turn Signals · D-Pad ↑↓ or Y/X: Shift P/R/N/D
 *    - Hold D-Pad ◀▶: 90° B-Pillar / Right Mirror glance · B: Handbrake · Menu: Hazards · View: Camera · L3: Dip Mirrors
 * 2. Real Steering Wheels & 3-Pedal Rigs (Logitech G29/G920/G923, Thrustmaster, PXN, Fanatec, Moza):
 *    - 1:1 linear steering (`axes[0]`, 0.006 deadzone) with resting-baseline calibrated Gas/Brake/Clutch pedals.
 */
export class GamepadInput {
  kind: ControllerKind = 'none'
  connectedName = ''
  /** True while the controller owns steering/pedal inputs this tick. */
  activeInput = false

  private readonly state: CarState
  private readonly cb: GamepadCallbacks
  private padIndex = -1
  private prevButtons: boolean[] = []
  private axisRest: number[] = []
  private axisMoved: boolean[] = []
  private filteredStick = 0
  private smoothSteer = 0
  private autoCenter = false
  private halfClutchLatch = false
  private clutchOwned = false
  private lastGlance: 'front' | 'left-bpillar' | 'right-mirror' = 'front'
  private lastWarnRumbleMs = -1000
  private lastCurbRumbleMs = -1000

  get ownsClutch(): boolean {
    return this.clutchOwned
  }

  constructor(state: CarState, callbacks: GamepadCallbacks = {}) {
    this.state = state
    this.cb = callbacks
    if (typeof window !== 'undefined') {
      window.addEventListener('gamepadconnected', this.onConnected)
      window.addEventListener('gamepaddisconnected', this.onDisconnected)
    }
  }

  private detectKind(pad: Gamepad): ControllerKind {
    if (WHEEL_ID_REGEX.test(pad.id)) return 'wheel'
    return 'gamepad'
  }

  private onConnected = (e: GamepadEvent) => {
    const pad = e.gamepad
    this.padIndex = pad.index
    this.kind = this.detectKind(pad)
    this.connectedName = pad.id
    this.prevButtons = pad.buttons.map(b => b.pressed)
    this.axisRest = [...pad.axes]
    this.axisMoved = pad.axes.map(() => false)
    this.filteredStick = 0
    this.cb.onConnect?.(this.kind, pad.id)
  }

  private onDisconnected = (e: GamepadEvent) => {
    if (e.gamepad.index !== this.padIndex) return
    this.padIndex = -1
    this.kind = 'none'
    this.connectedName = ''
    this.activeInput = false
    this.filteredStick = 0
    this.prevButtons = []
    this.axisRest = []
    this.axisMoved = []
    if (this.lastGlance !== 'front') {
      this.lastGlance = 'front'
      this.cb.onQuickLook?.('front')
    }
    this.cb.onDisconnect?.()
  }

  private getActivePad(): Gamepad | undefined {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return undefined
    const pads = navigator.getGamepads()
    if (!pads) return undefined
    if (this.padIndex >= 0 && pads[this.padIndex]) return pads[this.padIndex]!
    for (const p of pads) {
      if (p && p.connected) {
        this.padIndex = p.index
        this.kind = this.detectKind(p)
        this.connectedName = p.id
        this.prevButtons = p.buttons.map(b => b.pressed)
        this.axisRest = [...p.axes]
        this.axisMoved = p.axes.map(() => false)
        this.filteredStick = 0
        this.cb.onConnect?.(this.kind, p.id)
        return p
      }
    }
    return undefined
  }

  /** Reads a DirectInput pedal axis normalized to [0..1] safely using its initial resting baseline. */
  private readAxisPedal(pad: Gamepad, axisIdx: number): number {
    const raw = pad.axes[axisIdx]
    if (raw === undefined || !Number.isFinite(raw)) return 0
    const rest = this.axisRest[axisIdx] ?? raw
    if (!this.axisMoved[axisIdx]) {
      if (Math.abs(raw - rest) > 0.08) this.axisMoved[axisIdx] = true
      else return 0
    }
    if (rest > 0.35) return MathUtils.clamp((1 - raw) / 2, 0, 1)
    if (rest < -0.35) return MathUtils.clamp((raw + 1) / 2, 0, 1)
    return MathUtils.clamp(Math.abs(raw - rest), 0, 1)
  }

  /**
   * Triggers tactile dual-rumble haptic feedback on supported controllers (Machenike G5 / Xbox / DualSense):
   * - `chime`: pleasant double-tap pulse on "Bính boong!" station/bay acceptance
   * - `warn`: gentle progressive pulse when approaching (< 12cm) inner bay lines or black sensor pipes ("ống hơi")
   * - `curb`: firm tire-thump rumble when touching/crossing a sensor pipe or bay line (< 0cm)
   * - `deduct`: strong alert pulse on exam point deduction ("Tút!")
   * - `emergency`: urgent double-pulse for Emergency Hazard alarm
   * - `click`: subtle mechanical tap when shifting gears or toggling handbrake
   */
  rumble(kind: HapticKind, intensity = 1) {
    const pad = this.getActivePad() as (Gamepad & { vibrationActuator?: DualRumbleActuator }) | undefined
    const actuator = pad?.vibrationActuator
    if (!actuator?.playEffect) return

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const scale = MathUtils.clamp(intensity, 0.15, 1)

    if (kind === 'warn') {
      if (now - this.lastWarnRumbleMs < 340) return
      this.lastWarnRumbleMs = now
      void actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: 85,
        strongMagnitude: 0.10 + 0.18 * scale,
        weakMagnitude: 0.22 + 0.35 * scale,
      }).catch(() => {})
      return
    }

    if (kind === 'curb') {
      if (now - this.lastCurbRumbleMs < 240) return
      this.lastCurbRumbleMs = now
      void actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: 155,
        strongMagnitude: 0.55 + 0.25 * scale,
        weakMagnitude: 0.35 + 0.25 * scale,
      }).catch(() => {})
      return
    }

    if (kind === 'click') {
      void actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: 42,
        strongMagnitude: 0.08,
        weakMagnitude: 0.24,
      }).catch(() => {})
      return
    }

    if (kind === 'chime') {
      // Pleasant two-beat "Bính — Boong!" haptic chime
      void actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: 95,
        strongMagnitude: 0.14,
        weakMagnitude: 0.48,
      }).catch(() => {})
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          void actuator.playEffect?.('dual-rumble', {
            startDelay: 0,
            duration: 120,
            strongMagnitude: 0.18,
            weakMagnitude: 0.58,
          }).catch(() => {})
        }, 145)
      }
      return
    }

    if (kind === 'deduct') {
      void actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: 230,
        strongMagnitude: 0.72,
        weakMagnitude: 0.36,
      }).catch(() => {})
      return
    }

    if (kind === 'emergency') {
      void actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: 170,
        strongMagnitude: 0.85,
        weakMagnitude: 0.65,
      }).catch(() => {})
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          void actuator.playEffect?.('dual-rumble', {
            startDelay: 0,
            duration: 190,
            strongMagnitude: 0.90,
            weakMagnitude: 0.70,
          }).catch(() => {})
        }, 230)
      }
    }
  }

  /** Polled every physics tick (dt = 1/60). Returns true when controller owns steering/pedals this tick. */
  poll(dt: number, blocked = false): boolean {
    const pad = this.getActivePad()
    if (!pad || blocked) {
      this.activeInput = false
      return false
    }

    const isWheel = this.kind === 'wheel'
    const s = this.state
    const speedKmh = Math.abs(s.speed) * 3.6

    // 1. Steering input shaping
    const rawSteer = pad.axes[0] ?? 0
    let steerTarget: number
    if (isWheel) {
      steerTarget = -applyLinearDeadzone(rawSteer, 0.006)
    } else {
      const shaped = -shapeGamepadStick(rawSteer, 0.08)
      // Gentle speed-sensitive stabilization above 15 km/h (Bài 9 speed-change straight) while keeping 100% full lock <= 15 km/h
      const speedAuthority = speedKmh <= 15 ? 1 : MathUtils.clamp(1 - (speedKmh - 15) / 55, 0.72, 1)
      const desired = shaped * speedAuthority
      // Stage 1: micro-tremor deadband suppresses tiny thumb jitter when holding steady angles in bends/bays
      if (Math.abs(desired - this.filteredStick) > 0.008 || desired === 0) {
        this.filteredStick = MathUtils.damp(this.filteredStick, desired, 24, dt)
        if (desired === 0 && Math.abs(this.filteredStick) < 0.005) this.filteredStick = 0
      }
      steerTarget = this.filteredStick
    }

    // 2. Edge-triggered button actions (run BEFORE pedal/clutch calculation so A half-clutch & L3 Start react on the exact same tick, even mid-turn!)
    const justPressed = (idx: number) => Boolean(pad.buttons[idx]?.pressed && !this.prevButtons[idx])
    if (justPressed(4)) s.toggleIndicator('left')      // LB / Left Paddle: Left signal
    if (justPressed(5)) s.toggleIndicator('right')     // RB / Right Paddle: Right signal
    if (justPressed(1)) { s.toggleHandbrake(); this.rumble('click') } // B / Circle: Handbrake
    if (justPressed(9)) s.toggleHazards()              // Menu / Start: Hazards
    if (justPressed(8)) this.cb.onSwitchCamera?.()     // View / Select: Switch Camera
    // A (button 0): Toggle 50% Half-Clutch ("Nửa côn") in manual Hạng B mode — works seamlessly even while steering/braking!
    if (justPressed(0) && s.transmission === 'B2') {
      this.halfClutchLatch = !this.halfClutchLatch
      this.clutchOwned = true
      if (this.halfClutchLatch && s.clutch < 0.35) s.clutch = 0.35
      this.rumble('click')
    }
    // L3 (button 10, nhấn analog trái): Start / Stop Engine (Đề nổ / Tắt máy)!
    if (justPressed(10)) {
      s.toggleEngine()
      this.rumble('click')
    }
    if (justPressed(11)) {                             // R3: Fast Smooth Straighten back to 0° (Toyota Vios center)
      this.autoCenter = true
      this.cb.onStraighten?.()
    }
    if (justPressed(12) || justPressed(3)) { this.cb.onShiftGear?.(1); this.rumble('click') }  // D-Pad Up / Y: Shift up (P->R->N->D / R->N->1->2)
    if (justPressed(13) || justPressed(2)) { this.cb.onShiftGear?.(-1); this.rumble('click') } // D-Pad Down / X: Shift down

    // Hold D-Pad Left / Right for 90° B-Pillar / Right Mirror glance
    const glance: 'front' | 'left-bpillar' | 'right-mirror' =
      pad.buttons[14]?.pressed ? 'left-bpillar' :
      pad.buttons[15]?.pressed ? 'right-mirror' : 'front'
    if (glance !== this.lastGlance) {
      this.lastGlance = glance
      this.cb.onQuickLook?.(glance)
    }

    this.prevButtons = pad.buttons.map(b => b.pressed)

    // 3. Progressive Analog Gas, Brake & Clutch (independent of steering so A half-clutch ALWAYS engages & releases smoothly!)
    let gas = 0
    let brake = 0
    let clutch: number | undefined

    if (isWheel) {
      const trigGas = shapeTrigger(pad.buttons[7]?.value ?? 0, 0.02, 1.15)
      const trigBrake = shapeTrigger(pad.buttons[6]?.value ?? 0, 0.02, 1.15)
      const axisGas = this.readAxisPedal(pad, 2)
      const axisBrake = Math.max(this.readAxisPedal(pad, 5), pad.axes.length <= 4 ? this.readAxisPedal(pad, 1) : 0)
      const axisClutch = pad.axes.length >= 6 ? this.readAxisPedal(pad, 1) : this.readAxisPedal(pad, 3)
      gas = Math.max(trigGas, axisGas)
      brake = Math.max(trigBrake, axisBrake)
      if (s.transmission === 'B2' && (axisClutch > 0.02 || this.clutchOwned)) {
        this.clutchOwned = axisClutch > 0.02 || s.clutch > 0.002
        clutch = axisClutch
      }
    } else {
      // Progressive trigger curves make 1–4 km/h creeping & smooth yellow-line stops effortless on Machenike G5 / Xbox!
      gas = shapeTrigger(pad.buttons[7]?.value ?? 0, 0.03, 1.45)
      brake = shapeTrigger(pad.buttons[6]?.value ?? 0, 0.03, 1.35)
      if (s.transmission === 'B2') {
        const stickClutch = shapeTrigger(Math.max(0, pad.axes[3] ?? 0), 0.10, 1.2)
        if (stickClutch > 0.02 || this.halfClutchLatch) this.clutchOwned = true
        if (this.clutchOwned) {
          clutch = Math.max(stickClutch, this.halfClutchLatch ? 0.50 : 0)
        }
      } else {
        this.halfClutchLatch = false
        this.clutchOwned = false
      }
    }

    // Always advance gamepad-owned clutch smoothly (even if steering/gas/brake are active OR completely idle!)
    if (clutch !== undefined) {
      const rate = clutch >= 0.85 ? 1.8 : 0.42
      const diff = clutch - s.clutch
      s.clutch = Math.abs(diff) <= rate * dt ? clutch : s.clutch + Math.sign(diff) * rate * dt
      if (!this.halfClutchLatch && clutch <= 0.002 && s.clutch <= 0.002) {
        s.clutch = 0
        this.clutchOwned = false
      }
    }

    // 4. Smooth zero-jump ownership takeover & authentic Toyota Vios ±1.5-turn (3 turns lock-to-lock = ±540°) steering!
    const holdViosTurns = !isWheel && s.trainingMode && s.steeringHoldMode
    const hasStick = Math.abs(steerTarget) > 0.01
    const absSpeed = Math.abs(s.speed)
    const rollingCaster = holdViosTurns && absSpeed > 0.28 && Math.abs(this.smoothSteer) > 0.004
    const hasMotion = hasStick || gas > 0.02 || brake > 0.02 || (clutch !== undefined && clutch > 0.02) || this.autoCenter || rollingCaster
    if (hasMotion) {
      if (!this.activeInput) {
        // Seed from current wheel angle so taking over from keyboard or Auto-Demo NEVER snaps!
        this.smoothSteer = s.steeringInput
      }
      if (hasStick || gas > 0.02 || brake > 0.02) this.cb.onManualOverride?.()
      this.activeInput = true
    }

    if (this.activeInput) {
      if (isWheel) {
        this.autoCenter = false
        this.smoothSteer = steerTarget
      } else if (holdViosTurns) {
        // Toyota Vios 3-turn lock-to-lock (±1.5 turns = ±540°) real caster steering:
        // - Pushing Left Stick spins the Vios wheel smoothly at proportional hand-over-hand speed.
        // - Releasing Left Stick while ROLLING (> 1 km/h) automatically unwinds smoothly back to 0° (no need to press F/R3!)
        //   — calm & progressive while creeping (3.5 km/h), brisker at road speed (10–15 km/h), gentler in Reverse.
        // - Releasing Left Stick while STOPPED (0 km/h) holds the parked wheel angle just like a real car!
        // - Pressing R3 / F gives instant fast straighten (2.4 norm/s) whenever you want faster unwind!
        if (hasStick) {
          this.autoCenter = false
          const speedWeight = 1 - Math.min(0.28, absSpeed / 22)
          const spinRate = 1.02 * speedWeight
          this.smoothSteer = MathUtils.clamp(this.smoothSteer + steerTarget * spinRate * dt, -1, 1)
        } else if (this.autoCenter) {
          const step = 2.40 * dt
          if (Math.abs(this.smoothSteer) <= step) {
            this.smoothSteer = 0
            this.autoCenter = false
          } else {
            this.smoothSteer -= Math.sign(this.smoothSteer) * step
          }
        } else if (absSpeed > 0.28 && Math.abs(this.smoothSteer) > 1e-4) {
          // Real progressive caster return whenever tires are rolling — smooth & effortless!
          const isReverse = s.gear === 'R'
          const casterStrength = isReverse
            ? MathUtils.clamp(0.45 + (speedKmh / 10) * 0.55, 0.45, 1.0)
            : MathUtils.clamp(0.85 + (speedKmh / 12) * 1.65, 0.85, 2.8)
          const maxReturnRate = isReverse ? 0.55 : MathUtils.clamp(0.62 + speedKmh * 0.08, 0.62, 1.85)
          const damped = MathUtils.damp(this.smoothSteer, 0, casterStrength, dt)
          const step = MathUtils.clamp(damped - this.smoothSteer, -maxReturnRate * dt, maxReturnRate * dt)
          this.smoothSteer += step
          if (Math.abs(this.smoothSteer) < 0.006) this.smoothSteer = 0
        }
      } else {
        // Direct analog stick-to-wheel mode (±540° = ±1.5 turns) when "Giữ góc lái" is OFF
        this.autoCenter = false
        const returning = Math.abs(steerTarget) < Math.abs(this.smoothSteer) && Math.sign(steerTarget || this.smoothSteer) === Math.sign(this.smoothSteer)
        const maxRate = returning
          ? (speedKmh < 6 ? 1.35 : 1.75)
          : 2.15
        const diff = steerTarget - this.smoothSteer
        const dampStep = MathUtils.damp(this.smoothSteer, steerTarget, returning ? 9.5 : 13.5, dt) - this.smoothSteer
        const clampedStep = MathUtils.clamp(dampStep, -maxRate * dt, maxRate * dt)
        this.smoothSteer = MathUtils.clamp(this.smoothSteer + clampedStep, -1, 1)
        if (Math.abs(diff) < 0.002) this.smoothSteer = steerTarget
      }

      s.steeringInput = this.smoothSteer
      s.driveDemand = gas > 0.015 ? gas : 0
      s.brake = brake > 0.015 ? brake : 0
      const stillUnwinding = holdViosTurns && absSpeed > 0.28 && Math.abs(this.smoothSteer) > 0.004
      if (!hasMotion && !stillUnwinding && (holdViosTurns || Math.abs(this.smoothSteer) < 0.004)) {
        if (!holdViosTurns) {
          this.smoothSteer = 0
          s.steeringInput = 0
        }
        this.activeInput = false
      }
    }

    return this.activeInput
  }

  dispose() {
    if (typeof window !== 'undefined') {
      window.removeEventListener('gamepadconnected', this.onConnected)
      window.removeEventListener('gamepaddisconnected', this.onDisconnected)
    }
  }
}
