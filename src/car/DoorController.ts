import { advancePanel } from './PanelMotion.ts'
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
      this.velocity[door.side] = advancePanel(value, this.velocity[door.side], this.options.response, delta)
      door.pivot.position.copy(door.fit.pivot); door.restFrame.position.copy(door.fit.pivot).negate()
      door.pivot.quaternion.setFromAxisAngle(door.fit.axis.clone().normalize(), (door.side === 'left' ? 1 : -1) * this.options.maxAngle * Math.PI / 180 * value.openness)
    }
  }
  get debugText() {
    const v = (p: { toArray(): number[] }) => p.toArray().map(n => n.toFixed(5)).join(', ')
    return `Gullwing maximum: ${this.options.maxAngle.toFixed(1)}°\n${this.assembly.doors.map(d => `${d.side} hinge: ${v(d.fit.pivot)} · axis: ${v(d.fit.axis)}`).join('\n')}`
  }
}
