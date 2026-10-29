import type { DoorAssembly } from '../car/DoorAssembly'
import type { DoorController } from '../car/DoorController'
import type { CarState } from '../car/CarState'

export class DoorCalibration {
  private element = document.createElement('details')
  constructor(panel: HTMLElement, assembly: DoorAssembly, controller: DoorController, state: CarState) {
    this.element.className = 'cockpit-calibration'
    const summary = document.createElement('summary'); summary.textContent = 'Gullwing hinge calibration · model-root coordinates'
    this.element.append(summary)
    const addNumber = (text: string, value: number, step: string, change: (value: number) => void) => {
      const label = document.createElement('label'); label.textContent = text
      const input = document.createElement('input'); input.type = 'number'; input.step = step; input.value = String(value)
      input.oninput = () => { const value = input.valueAsNumber; if (Number.isFinite(value)) change(value) }
      label.append(input); this.element.append(label)
    }
    addNumber('Max angle', controller.options.maxAngle, '1', v => { if (v >= 0 && v <= 100) controller.options.maxAngle = v })
    for (const door of assembly.doors) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = `Toggle ${door.side} door`; button.onclick = () => state.toggleDoor(door.side); this.element.append(button)
      for (const type of ['pivot', 'axis'] as const) for (const axis of ['x', 'y', 'z'] as const) addNumber(`${door.side} ${type} ${axis}`, +door.fit[type][axis].toFixed(5), '0.001', v => { if (Math.abs(v) < 5 && (type !== 'axis' || Math.abs(v) <= 1)) { const previous = door.fit[type][axis]; door.fit[type][axis] = v; if (door.fit.axis.lengthSq() < 0.01) door.fit[type][axis] = previous } })
    }
    const note = document.createElement('p'); note.textContent = 'Session-only calibration; adjusting a hinge preserves the exact closed placement.'; this.element.append(note); panel.append(this.element)
  }
  dispose() { this.element.remove() }
}
