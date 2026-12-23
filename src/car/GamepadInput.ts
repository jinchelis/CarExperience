import { MathUtils } from 'three'
import type { CarState } from './CarState.ts'

export type ControllerKind = 'none' | 'gamepad' | 'wheel'

export interface GamepadCallbacks {
  onConnect?: (kind: ControllerKind, name: string) => void
  onDisconnect?: () => void
  onShiftGear?: (delta: -1 | 1) => void
  onQuickLook?: (preset: 'front' | 'left-bpillar' | 'right-mirror') => void
  onSwitchCamera?: () => void
  onToggleMirrorDip?: () => void
  onManualOverride?: () => void
}

const WHEEL_ID_REGEX = /wheel|g29|g920|g923|g27|g25|driving\s?force|thrustmaster|t150|t248|t300|t500|tx\b|pxn|fanatec|moza|simagic|hori\s?rwa/i

function applyDeadzone(val: number, deadzone: number, curve: number): number {
  const abs = Math.abs(val)
  if (abs <= deadzone) return 0
  const norm = Math.min(1, (abs - deadzone) / (1 - deadzone))
  return Math.sign(val) * Math.pow(norm, curve)
}

/**
 * Zero-dependency Web Gamepad API driver supporting BOTH:
 * 1. Standard Gamepads (Xbox, PS4/PS5 DualSense, Switch Pro):
 *    - Left Stick X: smooth analog steering (progressive curve + speed-friendly damping)
 *    - R2 / RT: analog Gas (0..100%) · L2 / LT: analog Brake (0..100%)
 *    - LB / RB: Left / Right Turn Signals · D-Pad Up/Down: Shift P/R/N/D
 *    - D-Pad Left/Right: Hold 90° B-Pillar / Right Mirror glance
 *    - B / Circle: Handbrake · Start / Options: Hazards · Select / Share: Camera · L3: Dip Mirrors
 * 2. Real Steering Wheels & Pedals (Logitech G29/G920/G923, Thrustmaster, PXN, Fanatec):
 *    - 1:1 linear steering axis (`axes[0]`, 0.005 deadzone)
 *    - Auto-calibrated analog Gas / Brake / Clutch pedals (works with both trigger & DirectInput +/-1 axes,
 *      with resting-axis baseline detection so unpressed pedals NEVER stick at 100%!)
 */
export class GamepadInput {
  kind: ControllerKind = 'none'
  connectedName = ''
  /** True while the controller is actively supplying steering/pedal input this frame. */
  activeInput = false

  private readonly state: CarState
  private readonly cb: GamepadCallbacks
  private padIndex = -1
  private prevButtons: boolean[] = []
  private axisRest: number[] = []
  private axisMoved: boolean[] = []
  private smoothSteer = 0
  private lastGlance: 'front' | 'left-bpillar' | 'right-mirror' = 'front'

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
    this.cb.onConnect?.(this.kind, pad.id)
  }

  private onDisconnected = (e: GamepadEvent) => {
    if (e.gamepad.index !== this.padIndex) return
    this.padIndex = -1
    this.kind = 'none'
    this.connectedName = ''
    this.activeInput = false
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
        this.cb.onConnect?.(this.kind, p.id)
        return p
      }
    }
    return undefined
  }

  /** Reads a DirectInput pedal axis normalized to [0..1] safely using its initial resting value. */
  private readAxisPedal(pad: Gamepad, axisIdx: number): number {
    const raw = pad.axes[axisIdx]
    if (raw === undefined || !Number.isFinite(raw)) return 0
    const rest = this.axisRest[axisIdx] ?? raw
    if (!this.axisMoved[axisIdx]) {
      if (Math.abs(raw - rest) > 0.08) this.axisMoved[axisIdx] = true
      else return 0
    }
    // Most racing wheels rest at +1.0 and move toward -1.0 when pressed (some rest at -1.0 -> +1.0)
    if (rest > 0.35) return MathUtils.clamp((1 - raw) / 2, 0, 1)
    if (rest < -0.35) return MathUtils.clamp((raw + 1) / 2, 0, 1)
    return MathUtils.clamp(Math.abs(raw - rest), 0, 1)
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

    // 1. Steering: 1:1 linear for physical wheels, smooth curved analog for gamepads
    const rawSteer = pad.axes[0] ?? 0
    const steerTarget = isWheel
      ? -applyDeadzone(rawSteer, 0.006, 1.0)
      : -applyDeadzone(rawSteer, 0.09, 1.38)

    // 2. Analog Gas, Brake & Clutch
    let gas = 0
    let brake = 0
    let clutch: number | undefined

    if (isWheel) {
      // Support both XInput triggers (buttons 7/6) and DirectInput wheel pedal axes (axes 2=gas, 5 or 1=brake, 6 or 1=clutch)
      const trigGas = pad.buttons[7]?.value ?? 0
      const trigBrake = pad.buttons[6]?.value ?? 0
      const axisGas = this.readAxisPedal(pad, 2)
      const axisBrake = Math.max(this.readAxisPedal(pad, 5), pad.axes.length <= 4 ? this.readAxisPedal(pad, 1) : 0)
      const axisClutch = pad.axes.length >= 6 ? this.readAxisPedal(pad, 1) : this.readAxisPedal(pad, 3)
      gas = Math.max(trigGas, axisGas)
      brake = Math.max(trigBrake, axisBrake)
      if (s.transmission === 'B2' && axisClutch > 0.02) clutch = axisClutch
    } else {
      gas = pad.buttons[7]?.value ?? 0
      brake = pad.buttons[6]?.value ?? 0
      if (s.transmission === 'B2') {
        // Right stick down or A button acts as analog/digital clutch in B2 manual mode
        const stickClutch = Math.max(0, applyDeadzone(pad.axes[3] ?? 0, 0.12, 1.1))
        const btnClutch = pad.buttons[0]?.pressed ? 0.92 : 0
        if (stickClutch > 0.02 || btnClutch > 0) clutch = Math.max(stickClutch, btnClutch)
      }
    }

    // 3. Edge-triggered button actions
    const justPressed = (idx: number) => Boolean(pad.buttons[idx]?.pressed && !this.prevButtons[idx])
    if (justPressed(4)) s.toggleIndicator('left')      // LB / Left Paddle: Left signal
    if (justPressed(5)) s.toggleIndicator('right')     // RB / Right Paddle: Right signal
    if (justPressed(1)) s.toggleHandbrake()            // B / Circle: Handbrake
    if (justPressed(9)) s.toggleHazards()              // Start / Options: Hazards
    if (justPressed(8)) this.cb.onSwitchCamera?.()     // Select / Share: Switch Camera
    if (justPressed(10)) this.cb.onToggleMirrorDip?.() // L3: Dip Mirrors
    if (justPressed(12) || justPressed(3)) this.cb.onShiftGear?.(1)  // D-Pad Up / Y: Shift up (P->R->N->D)
    if (justPressed(13) || justPressed(2)) this.cb.onShiftGear?.(-1) // D-Pad Down / X: Shift down (D->N->R->P)

    // Hold D-Pad Left / Right for 90° B-Pillar / Right Mirror glance
    const glance: 'front' | 'left-bpillar' | 'right-mirror' =
      pad.buttons[14]?.pressed ? 'left-bpillar' :
      pad.buttons[15]?.pressed ? 'right-mirror' : 'front'
    if (glance !== this.lastGlance) {
      this.lastGlance = glance
      this.cb.onQuickLook?.(glance)
    }

    this.prevButtons = pad.buttons.map(b => b.pressed)

    // 4. Determine if controller is actively being used so it coexists cleanly with keyboard & Auto-Demo!
    const hasMotion = Math.abs(steerTarget) > 0.015 || gas > 0.04 || brake > 0.04 || (clutch !== undefined && clutch > 0.04)
    if (hasMotion) {
      this.cb.onManualOverride?.()
      this.activeInput = true
    }

    if (this.activeInput) {
      // Smooth gamepad stick slightly (wheels stay 1:1 instant!)
      this.smoothSteer = isWheel
        ? steerTarget
        : MathUtils.damp(this.smoothSteer, steerTarget, 11, dt)
      s.steeringInput = this.smoothSteer
      s.driveDemand = gas > 0.02 ? gas : 0
      s.brake = brake > 0.02 ? brake : 0
      if (clutch !== undefined) s.clutch = clutch
      if (!hasMotion && Math.abs(this.smoothSteer) < 0.01) {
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
