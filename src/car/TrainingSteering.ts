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
  /** Wheel turn rate when holding A/D: ~1.05 norm/s (~567 deg/s, ~0.95s center to full lock). */
  readonly keyTurnRate = 1.05
  /** Faster sweep rate for 1-tap Straighten or Full Lock. */
  readonly quickSweepRate = 2.4

  /** Called every physics step (dt = 1/60). Returns normalized steeringInput [-1..1]. */
  update(dt: number, keyAxis: number, speedMs: number, holdMode: boolean): number {
    if (!holdMode) {
      this.autoTarget = undefined
      this.target = keyAxis
      return keyAxis
    }

    if (keyAxis !== 0) {
      this.autoTarget = undefined
      this.target = MathUtils.clamp(this.target + keyAxis * this.keyTurnRate * dt, -1, 1)
    } else if (this.autoTarget !== undefined) {
      const diff = this.autoTarget - this.target
      const step = this.quickSweepRate * dt
      if (Math.abs(diff) <= step) {
        this.target = this.autoTarget
        this.autoTarget = undefined
      } else {
        this.target += Math.sign(diff) * step
      }
    } else {
      // Real-world caster effect: zero self-centering when stationary or creeping (< 8 km/h = 2.22 m/s),
      // gentle progressive self-centering at normal road speed so straight driving feels natural.
      const absSpeed = Math.abs(speedMs)
      if (absSpeed > 2.22 && Math.abs(this.target) > 1e-4) {
        const casterStrength = Math.min(1, (absSpeed - 2.22) / 7) * 0.85
        this.target = MathUtils.damp(this.target, 0, casterStrength, dt)
        if (Math.abs(this.target) < 0.008) this.target = 0
      }
    }

    return this.target
  }

  /** Set steering directly from the on-screen virtual steering wheel or touch slider. */
  setDirect(value: number) {
    this.autoTarget = undefined
    this.target = MathUtils.clamp(value, -1, 1)
  }

  /** Smoothly unwind the steering wheel straight back to 0° (center). */
  straighten() {
    this.autoTarget = 0
  }

  /** Smoothly sweep to full lock (+1 = left 1.5 turns, -1 = right 1.5 turns). */
  fullLock(side: 'left' | 'right') {
    this.autoTarget = side === 'left' ? 1 : -1
  }

  reset() {
    this.target = 0
    this.autoTarget = undefined
  }
}

/** Human-readable steering turns readout (e.g., "Trái 1.5 vòng", "Thẳng lái", "Right 1.0 turn"). */
export function formatSteeringTurns(steering: number, maxDeg = 540, lang: 'en' | 'vi' = 'vi'): string {
  const deg = Math.round(steering * maxDeg)
  const turns = Math.abs(deg) / 360
  if (Math.abs(deg) < 12) return lang === 'vi' ? 'Thẳng lái' : 'Straight'
  const rounded = Math.round(turns * 4) / 4
  const formatted = rounded % 1 === 0 ? `${rounded}` : rounded.toFixed(2).replace(/0$/, '')
  if (lang === 'vi') {
    return `${deg > 0 ? 'Trái' : 'Phải'} ${formatted} vòng`
  }
  return `${deg > 0 ? 'Left' : 'Right'} ${formatted}t`
}
