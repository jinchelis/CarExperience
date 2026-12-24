import { MathUtils } from 'three'

/**
 * Precision driving-school steering controller for keyboard, mouse, and touch.
 * - Normalized range [-1, +1] maps to ±540° (1.5 steering wheel turns each direction).
 * - In hold-angle mode: releasing A/D keeps the exact steering angle while stopped or creeping (< 8 km/h),
 *   and applies gentle real-world caster self-centering only at higher speeds.
 * - Supports 1-tap Straighten (center to 0°), 1-tap Full Lock Left/Right, and direct virtual wheel input.
 */
export class TrainingSteering {
  /** Desired normalized steering position [-1 (right lock) .. +1 (left lock)]. */
  target = 0
  /** Current animated target when performing a smooth 1-tap straighten or full-lock sweep. */
  private autoTarget?: number
  /** Active full-lock latch ("Hết trái" / "Hết phải"): holds full lock with ZERO caster self-centering until toggled off, straightened, or steered opposite! */
  private lockedSide?: 'left' | 'right'
  /** Progressive hold timer so short taps make micro-adjustments while holding spins briskly like real hand-over-hand steering! */
  private holdDuration = 0
  private lastKeyAxis = 0
  /** Base & peak wheel turn rates: starts gentle (0.58 norm/s), ramps smoothly to 1.22 norm/s (~1.1s center-to-lock). */
  readonly minKeyTurnRate = 0.58
  readonly maxKeyTurnRate = 1.22
  /** Natural human hand-over-hand sweep rate for 1-tap Straighten (F) or Full Lock (~0.54s center-to-lock, ~1.08s lock-to-lock). */
  readonly quickSweepRate = 1.85

  get fullLockSide(): 'left' | 'right' | undefined {
    return this.lockedSide
  }

  /** Called every physics step (dt = 1/60). Returns normalized steeringInput [-1..1]. */
  update(dt: number, keyAxis: number, speedMs: number, holdMode: boolean): number {
    if (!holdMode) {
      this.autoTarget = undefined
      this.lockedSide = undefined
      this.holdDuration = 0
      this.target = keyAxis
      return keyAxis
    }

    if (keyAxis !== 0) {
      // Pressing opposite direction unlocks full-lock latch immediately so learner regains manual steering!
      if ((this.lockedSide === 'left' && keyAxis < 0) || (this.lockedSide === 'right' && keyAxis > 0)) {
        this.lockedSide = undefined
      }
      this.autoTarget = undefined
      if (keyAxis !== this.lastKeyAxis) this.holdDuration = 0
      this.holdDuration = Math.min(0.32, this.holdDuration + dt)
      const ramp = this.holdDuration / 0.32
      // Smooth ease-in curve: precise micro-nudges on tap, realistic brisk hand-over-hand spin on hold!
      const rate = this.minKeyTurnRate + (this.maxKeyTurnRate - this.minKeyTurnRate) * (ramp * ramp * (3 - 2 * ramp))
      // Slightly heavier steering at speed (real EPS speed-sensitive feel!)
      const speedWeight = 1 - Math.min(0.28, Math.abs(speedMs) / 22)
      this.target = MathUtils.clamp(this.target + keyAxis * rate * speedWeight * dt, -1, 1)
    } else {
      this.holdDuration = 0
      const desiredSweep = this.autoTarget ?? (this.lockedSide === 'left' ? 1 : this.lockedSide === 'right' ? -1 : undefined)
      if (desiredSweep !== undefined) {
        const diff = desiredSweep - this.target
        const step = this.quickSweepRate * dt
        if (Math.abs(diff) <= step) {
          this.target = desiredSweep
          this.autoTarget = undefined
        } else {
          this.target += Math.sign(diff) * step
        }
      } else {
        // Authentic training-car caster self-centering (ONLY when NOT latched on Full Lock Left/Right!):
        // - Dead stopped or very slow bay-parking creep (< 2.7 km/h = 0.75 m/s): holds exact wheel angle for bay alignment!
        // - Rolling out of turns (> 2.7 km/h): gentle, clearly noticeable progressive self-centering!
        const absSpeed = Math.abs(speedMs)
        if (absSpeed > 0.75 && Math.abs(this.target) > 1e-4) {
          const casterStrength = Math.min(1.55, 0.34 + ((absSpeed - 0.75) / 4.2) * 1.15)
          this.target = MathUtils.damp(this.target, 0, casterStrength, dt)
          if (Math.abs(this.target) < 0.008) this.target = 0
        }
      }
    }
    this.lastKeyAxis = keyAxis

    return this.target
  }

  /** Set steering directly from the on-screen virtual steering wheel or touch slider. */
  setDirect(value: number) {
    this.autoTarget = undefined
    this.lockedSide = undefined
    this.target = MathUtils.clamp(value, -1, 1)
  }

  /** Smoothly unwind the steering wheel straight back to 0° (center) and release any full-lock latch. */
  straighten() {
    this.lockedSide = undefined
    this.autoTarget = 0
  }

  /** Toggle full-lock latch (+1 = left 1.5 turns, -1 = right 1.5 turns): holds full lock with NO auto-return until toggled off or countered! */
  fullLock(side: 'left' | 'right') {
    if (this.lockedSide === side) {
      this.lockedSide = undefined
      this.autoTarget = undefined
      return
    }
    this.lockedSide = side
    this.autoTarget = side === 'left' ? 1 : -1
  }

  reset() {
    this.target = 0
    this.autoTarget = undefined
    this.lockedSide = undefined
  }
}

/** Human-readable Toyota Vios 3-turn lock-to-lock readout (±1.5 vòng = ±540° mỗi bên). */
export function formatSteeringTurns(steering: number, maxDeg = 540, lang: 'en' | 'vi' = 'vi'): string {
  const deg = Math.round(MathUtils.clamp(steering, -1, 1) * maxDeg)
  const absDeg = Math.abs(deg)
  if (absDeg < 10) return lang === 'vi' ? 'Thẳng lái · 0°' : 'Straight · 0°'
  const turns = absDeg / 360
  const formatted = (Math.round(turns * 20) / 20).toFixed(2).replace(/\.?0+$/, '')
  if (lang === 'vi') {
    return `${deg > 0 ? 'Trái' : 'Phải'} ${formatted} vòng · ${absDeg}°`
  }
  return `${deg > 0 ? 'Left' : 'Right'} ${formatted}t · ${absDeg}°`
}
