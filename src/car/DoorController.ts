import type { DoorAssembly } from './DoorAssembly.ts'
import type { CarState } from './CarState.ts'

export class DoorController {
  readonly options = { maxAngle: 78, response: 6 }
  private velocity = { left: 0, right: 0 }
  private assembly: DoorAssembly
  constructor(assembly: DoorAssembly) { this.assembly = assembly }
  update(delta: number, state: CarState) {
    if (!Number.isFinite(delta) || delta < 0) return
    for (const door of this.assembly.doors) {
      const value = door.side === 'left' ? state.leftDoor : state.rightDoor
      const target = value.targetOpen ? 1 : 0
      // Exact critically damped step: position and velocity stay continuous on reversal.
      const omega = this.options.response, offset = value.openness - target
      const c = this.velocity[door.side] + omega * offset, decay = Math.exp(-omega * delta)
      value.openness = target + (offset + c * delta) * decay
      this.velocity[door.side] = (this.velocity[door.side] - omega * c * delta) * decay
      if (value.openness < 0 || value.openness > 1) { value.openness = Math.max(0, Math.min(1, value.openness)); this.velocity[door.side] = 0 }
      if (Math.abs(value.openness - target) < 0.0001 && Math.abs(this.velocity[door.side]) < 0.0005) { value.openness = target; this.velocity[door.side] = 0 }
      door.pivot.position.copy(door.fit.pivot); door.restFrame.position.copy(door.fit.pivot).negate()
      door.pivot.quaternion.setFromAxisAngle(door.fit.axis.clone().normalize(), (door.side === 'left' ? 1 : -1) * this.options.maxAngle * Math.PI / 180 * value.openness)
    }
  }
  get debugText() {
    const v = (p: { toArray(): number[] }) => p.toArray().map(n => n.toFixed(5)).join(', ')
    return `Gullwing maximum: ${this.options.maxAngle.toFixed(1)}°\n${this.assembly.doors.map(d => `${d.side} hinge: ${v(d.fit.pivot)} · axis: ${v(d.fit.axis)}`).join('\n')}`
  }
}
