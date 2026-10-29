import type { CarState } from './CarState.ts'
import type { WiperAssembly } from './WiperAssembly.ts'

export class WiperController {
  readonly options = { lowPeriod: 1.65, highPeriod: 0.85, sweepDegrees: [60, 66] }
  phase = 0
  sweep = 0
  private period = this.options.lowPeriod
  private assembly: WiperAssembly
  constructor(assembly: WiperAssembly) { this.assembly = assembly }
  update(delta: number, state: CarState) {
    if (!Number.isFinite(delta) || delta < 0) return
    if (state.wiperMode !== 'OFF') {
      this.period = state.wiperMode === 'HIGH' ? this.options.highPeriod : this.options.lowPeriod
      this.phase = (this.phase + delta / this.period) % 1
    } else if (this.phase > 0) {
      this.phase = this.phase + delta / this.period >= 1 - 1e-9 ? 0 : this.phase + delta / this.period
    }
    this.sweep = (1 - Math.cos(this.phase * 2 * Math.PI)) / 2
    for (const wiper of this.assembly.wipers) wiper.group.quaternion.setFromAxisAngle(wiper.axis, -this.options.sweepDegrees[wiper.id]! * Math.PI / 180 * this.sweep)
  }
  get debugText() {
    const fmt = (v: { toArray(): number[] }) => v.toArray().map(n => n.toFixed(4)).join(', ')
    return `Wiper sweep: ${(this.sweep * 100).toFixed(0)}% · cycle ${this.phase.toFixed(2)}\nWipers: Object_45 islands 7–30; blades 12/11; fixed shafts 31/32\n${this.assembly.wipers.map(w => `Pivot ${w.id}: ${fmt(w.pivot)} · axis ${fmt(w.axis)}`).join('\n')}`
  }
}
