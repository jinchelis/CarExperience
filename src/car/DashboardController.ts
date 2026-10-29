import type { CarState } from './CarState.ts'
import type { NeedleAssembly } from './NeedleAssembly.ts'

export class DashboardController {
  readonly tachometerId = 1
  readonly speedometerId = 0
  readonly calibration: { zeroAngle: number; maxAngle: number; maxRpm: number }
  angle = 0
  private assembly: NeedleAssembly
  constructor(assembly: NeedleAssembly) {
    this.assembly = assembly
    const zeroAngle = assembly.needles[this.tachometerId]!.fit.zeroAngle
    // Printed 0 is bottom, 3 left, 6 top, 9 right: clockwise 270 degrees to 9000.
    this.calibration = { zeroAngle, maxAngle: zeroAngle - 270, maxRpm: 9000 }
  }
  update(state: CarState) {
    const c = this.calibration
    this.angle = c.zeroAngle + (c.maxAngle - c.zeroAngle) * Math.min(1, Math.max(0, state.rpm / c.maxRpm))
    for (const needle of this.assembly.needles) {
      const angle = needle.id === this.tachometerId ? this.angle : needle.fit.zeroAngle
      needle.pivot.quaternion.setFromAxisAngle(needle.fit.axis, angle * Math.PI / 180)
    }
  }
  get debugText() {
    const fit = this.assembly.needles[this.tachometerId]!.fit
    const v = (value: { toArray(): number[] }) => value.toArray().map(n => n.toFixed(6)).join(', ')
    return `Tachometer: island 1 (x1000/min UV patch) · Speedometer: island 0 (km/h)\nTach angle: ${this.angle.toFixed(2)}° · Zero: ${this.calibration.zeroAngle.toFixed(2)}° · Max: ${this.calibration.maxAngle.toFixed(2)}° at ${this.calibration.maxRpm} RPM\nPivot (Object_25 local): ${v(fit.pivot)}\nAxis (local): ${v(fit.axis)}\nPlane fit error: ${fit.planeError.toExponential(2)} units`
  }
}
