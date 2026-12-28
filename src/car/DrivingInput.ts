import type { CarState, GearPosition, IndicatorSide } from './CarState.ts'
import type { AutoCruise } from './AutoCruise.ts'
import { isEditingTarget } from './InputGuards.ts'
import { TrainingSteering } from './TrainingSteering.ts'

const b1GearOrder: readonly GearPosition[] = ['P', 'R', 'N', 'D']
const b2GearOrder: readonly GearPosition[] = ['R', 'N', '1', '2']

/**
 * Mechanical steering-column turn-signal cancel cam (105°–120° threshold on ±540° lock-to-lock):
 * - Turning >= 105° (`0.195`) in the active signal direction arms the cam; returning below 45° (`0.083`) auto-cancels!
 * - Turning >= 110° (`0.204`) in the OPPOSITE direction (or rolling with the wheel still un-straightened in the opposite direction)
 *   auto-cancels immediately, just like real B1/B2 exam vehicles!
 */
export class IndicatorAutoCancel {
  private trackedSide?: IndicatorSide
  private armed = false
  private readonly armNorm = 105 / 540       // ~105° in signal direction
  private readonly releaseNorm = 45 / 540    // ~45° return toward straight
  private readonly oppositeNorm = 110 / 540  // ~110° counter-turn auto-cancel

  update(state: CarState) {
    const side = state.manualIndicatorSide
    if (!side) {
      this.trackedSide = undefined
      this.armed = false
      return
    }
    if (side !== this.trackedSide) {
      this.trackedSide = side
      this.armed = false
    }
    // Positive steering = left (+1), negative steering = right (-1)
    const dirSign = side === 'left' ? 1 : -1
    const signedSteer = state.steering * dirSign

    // 1. Turned past ~105° in signal direction -> arm mechanical return cam
    if (signedSteer >= this.armNorm) {
      this.armed = true
    } else if (this.armed && signedSteer <= this.releaseNorm) {
      // Returned toward straight after turning >= 105° -> click stalk OFF!
      state.clearManualIndicator()
      this.trackedSide = undefined
      this.armed = false
      return
    }

    // 2. Opposite-direction steering >= 110° (or rolling while wheel was never straightened past ~100° opposite) -> click stalk OFF!
    if (signedSteer <= -this.oppositeNorm || (Math.abs(state.speed) > 0.25 && signedSteer <= -(100 / 540))) {
      state.clearManualIndicator()
      this.trackedSide = undefined
      this.armed = false
    }
  }

  reset() {
    this.trackedSide = undefined
    this.armed = false
  }
}

export class DrivingInput {
  private state: CarState
  private keys = new Set<string>()
  private recover?: () => void
  private readonly cruise?: Pick<AutoCruise, 'toggle' | 'stop'>
  readonly trainingSteering = new TrainingSteering()
  readonly indicatorCancel = new IndicatorAutoCancel()
  private virtualThrottle = 0
  private virtualBrake = 0
  private virtualClutch?: number
  onQuickLook?: (preset: 'front' | 'left-bpillar' | 'right-mirror') => void
  /** When true, W/S and ArrowUp/Down adjust the cockpit seat instead of driving/shifting! */
  seatAdjustMode = false
  onSeatAdjust?: (axis: 'forward' | 'height', delta: -1 | 1) => void
  onExitSeatAdjust?: () => void
  onShiftBlocked?: () => void

  constructor(state: CarState, recover?: () => void, cruise?: Pick<AutoCruise, 'toggle' | 'stop'>) {
    this.state = state
    this.recover = recover
    this.cruise = cruise
    window.addEventListener('keydown', this.down)
    window.addEventListener('keyup', this.up)
    window.addEventListener('blur', this.clear)
    document.addEventListener('visibilitychange', this.clear)
  }

  /** Called every fixed physics tick in training mode to advance hold-angle steering smoothly. */
  stepTraining = (dt: number, skipClutch = false) => {
    const s = this.state
    if (!s.trainingMode) return
    const keyAxis = Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft')) - Number(this.keys.has('KeyD') || this.keys.has('ArrowRight'))
    s.steeringInput = this.trainingSteering.update(dt, keyAxis, s.speed, s.steeringHoldMode)
    // In manual (Hạng B) mode: ShiftLeft = full clutch (95%), Ctrl = smooth slow-ramp 50% half-clutch ("kéo từ từ lên")!
    if (s.transmission === 'B2' && !skipClutch) {
      const target = this.keys.has('ShiftLeft')
        ? 0.95
        : (this.virtualClutch ?? 0)
      // Slow, smooth foot-feather ramp (~0.42/s, slower than W/S pedals) for Ctrl/Nửa côn; brisker press for Shift full-clutch
      const rate = this.keys.has('ShiftLeft') ? 1.65 : 0.42
      const diff = target - s.clutch
      if (Math.abs(diff) <= rate * dt) s.clutch = target
      else s.clutch += Math.sign(diff) * rate * dt
    }
  }

  setVirtualPedals(throttle: number, brake: number) {
    this.virtualThrottle = Math.max(0, Math.min(1, throttle))
    this.virtualBrake = Math.max(0, Math.min(1, brake))
    this.apply()
  }

  setVirtualClutch(value?: number) {
    this.virtualClutch = value
    if (value !== undefined) this.state.clutch = Math.max(0, Math.min(1, value))
  }

  straightenWheel() {
    this.trainingSteering.straighten()
  }

  fullLock(side: 'left' | 'right') {
    this.trainingSteering.fullLock(side)
  }

  setSteeringDirect(value: number) {
    this.trainingSteering.setDirect(value)
    this.state.steeringInput = this.trainingSteering.target
  }

  /**
   * User-initiated gear change:
   * In manual Hạng B (B2) mode, requires clutch depressed (>= 35%, e.g. pressing Ctrl / Nửa côn or slider) before shifting!
   */
  requestGear(next: GearPosition): boolean {
    if (next === this.state.gear) return true
    if (this.state.trainingMode && this.state.transmission === 'B2') {
      const clutchPressed = this.state.clutch >= 0.35 || (this.virtualClutch ?? 0) >= 0.35
      if (!clutchPressed) {
        this.onShiftBlocked?.()
        return false
      }
    }
    this.state.setGear(next)
    return true
  }

  shiftGear(delta: -1 | 1) {
    const order = this.state.transmission === 'B2' ? b2GearOrder : b1GearOrder
    const idx = order.indexOf(this.state.gear)
    const safeIdx = idx >= 0 ? idx : order.length - 1
    const next = order[Math.max(0, Math.min(order.length - 1, safeIdx + delta))]!
    this.requestGear(next)
  }

  toggleHalfClutch() {
    const isHalf = this.virtualClutch !== undefined && Math.abs(this.virtualClutch - 0.50) < 0.06
    this.virtualClutch = isHalf ? undefined : 0.50
    // Jump immediately past pedal free-play (0% -> 35%) so Ctrl feels responsive, then glide smoothly 35% -> 50%!
    if (!isHalf && this.state.clutch < 0.35) {
      this.state.clutch = 0.35
    }
  }

  private down = (e: KeyboardEvent) => {
    if (isEditingTarget(e.target) || e.metaKey || e.altKey) return
    // Ctrl (Left or Right) toggles 50% Half-Clutch ("Nửa côn") in manual Hạng B mode (works cleanly with mouse/touchpad!)
    if (this.state.trainingMode && this.state.transmission === 'B2' && (e.code === 'ControlLeft' || e.code === 'ControlRight')) {
      if (!e.repeat) this.toggleHalfClutch()
      return
    }
    // Allow holding Ctrl + ArrowUp/Down or 1/2 to shift gears cleanly in manual Hạng B mode!
    const manualShiftCombo = e.ctrlKey && this.state.trainingMode && this.state.transmission === 'B2'
      && (e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'Digit1' || e.code === 'Digit2')
    if (e.ctrlKey && !manualShiftCombo) return
    if (this.seatAdjustMode) {
      if (e.code === 'Escape') {
        e.preventDefault()
        this.onExitSeatAdjust?.()
        return
      }
      if (e.code === 'KeyW') { e.preventDefault(); this.onSeatAdjust?.('forward', 1); return }
      if (e.code === 'KeyS') { e.preventDefault(); this.onSeatAdjust?.('forward', -1); return }
      if (e.code === 'ArrowUp') { e.preventDefault(); this.onSeatAdjust?.('height', 1); return }
      if (e.code === 'ArrowDown') { e.preventDefault(); this.onSeatAdjust?.('height', -1); return }
    }
    if (e.code === 'KeyT' && this.recover) {
      e.preventDefault()
      if (!e.repeat) this.recoverHere()
      return
    }
    if (e.code === 'KeyP' && this.cruise) {
      e.preventDefault()
      if (!e.repeat) this.toggleCruise()
      return
    }
    // Training-mode shortcuts:
    // ArrowUp/Down (or on-screen P/R/N/D buttons) = shift P/R/N/D, Space = handbrake,
    // F = straighten wheel, Shift+A/D = full lock, Z/V = hold to glance at Left B-pillar / Right mirror
    if (this.state.trainingMode) {
      if (e.code === 'KeyZ' || e.code === 'KeyV') {
        e.preventDefault()
        if (!e.repeat) this.onQuickLook?.(e.code === 'KeyZ' ? 'left-bpillar' : 'right-mirror')
        return
      }
      if (e.code === 'Space') {
        e.preventDefault()
        if (!e.repeat) this.state.toggleHandbrake()
        return
      }
      if (e.code === 'KeyF') {
        e.preventDefault()
        if (!e.repeat) this.straightenWheel()
        return
      }
      if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        e.preventDefault()
        if (!e.repeat) this.shiftGear(e.code === 'ArrowUp' ? 1 : -1)
        return
      }
      if (this.state.transmission === 'B2' && !e.repeat && (e.code === 'Digit1' || e.code === 'Digit2')) {
        e.preventDefault()
        this.requestGear(e.code === 'Digit1' ? '1' : '2')
        return
      }
      if (e.shiftKey && !e.repeat && (e.code === 'KeyA' || e.code === 'ArrowLeft')) {
        e.preventDefault()
        this.fullLock('left')
        return
      }
      if (e.shiftKey && !e.repeat && (e.code === 'KeyD' || e.code === 'ArrowRight')) {
        e.preventDefault()
        this.fullLock('right')
        return
      }
      if (e.code === 'ShiftLeft' || e.code === 'ControlLeft') {
        this.keys.add(e.code)
        return
      }
    }

    if (!['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'].includes(e.code)) return
    e.preventDefault()
    if (e.repeat && !this.keys.has(e.code)) return
    this.cruise?.stop()
    if (!this.state.trainingMode && !e.repeat && !this.keys.has(e.code) && Math.abs(this.state.speed) < .35) {
      if (e.code === 'KeyS') this.state.direction = 'REVERSE'
      if (e.code === 'KeyW') this.state.direction = 'FORWARD'
    }
    this.keys.add(e.code)
    this.apply()
  }

  toggleCruise() {
    if (!this.keys.size) this.cruise?.toggle()
  }

  recoverHere() {
    this.cruise?.stop()
    this.clear()
    this.trainingSteering.reset()
    this.recover?.()
  }

  private up = (e: KeyboardEvent) => {
    if (this.state.trainingMode && (e.code === 'KeyZ' || e.code === 'KeyV')) {
      this.onQuickLook?.('front')
      return
    }
    if (this.keys.delete(e.code)) this.apply()
  }

  private apply() {
    const s = this.state
    const w = this.keys.has('KeyW')
    const back = this.keys.has('KeyS')
    if (s.trainingMode) {
      // In training mode, W is always gas pedal and S is always brake pedal (gear P/R/N/D chooses direction!).
      s.driveDemand = Math.max(Number(w && !back), this.virtualThrottle)
      s.brake = Math.max(Number(back), this.virtualBrake)
      if (!s.steeringHoldMode) {
        s.steeringInput = Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft')) - Number(this.keys.has('KeyD') || this.keys.has('ArrowRight'))
      }
    } else {
      s.steeringInput = Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft')) - Number(this.keys.has('KeyD') || this.keys.has('ArrowRight'))
      s.driveDemand = s.direction === 'FORWARD' ? Number(w && !back) : Number(back && !w)
      s.brake = s.direction === 'FORWARD' ? Number(back) : Number(w)
    }
  }

  private clear = () => {
    this.keys.clear()
    this.virtualThrottle = 0
    this.virtualBrake = 0
    this.apply()
  }

  dispose() {
    window.removeEventListener('keydown', this.down)
    window.removeEventListener('keyup', this.up)
    window.removeEventListener('blur', this.clear)
    document.removeEventListener('visibilitychange', this.clear)
    this.clear()
  }
}
