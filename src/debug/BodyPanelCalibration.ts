import type { BodyPanelAssembly } from '../car/BodyPanelAssembly'
import type { BodyPanelController } from '../car/BodyPanelController'
import type { VehicleActions } from '../car/VehicleActions'
export class BodyPanelCalibration {
  private element = document.createElement('details')
  constructor(panel: HTMLElement, assembly: BodyPanelAssembly, controller: BodyPanelController, actions: VehicleActions) {
    this.element.className = 'cockpit-calibration'; const title = document.createElement('summary'); title.textContent = 'Hood / trunk hinge calibration'; this.element.append(title)
    const number = (text: string, value: number, action: (v: number) => void) => { const label = document.createElement('label'); label.textContent = text; const input = document.createElement('input'); input.type = 'number'; input.step = '0.001'; input.value = value.toFixed(5); input.oninput = () => { if (Number.isFinite(input.valueAsNumber)) action(input.valueAsNumber) }; label.append(input); this.element.append(label) }
    for (const p of assembly.panels) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = `Toggle ${p.id}`; button.onclick = p.id === 'hood' ? actions.toggleHood : actions.toggleTrunk; this.element.append(button)
      number(`${p.id} max degrees`, p.id === 'hood' ? controller.options.hoodAngle : controller.options.trunkAngle, v => { if (v >= 0 && v <= 100) controller.options[p.id === 'hood' ? 'hoodAngle' : 'trunkAngle'] = v })
      for (const field of ['pivot', 'axis'] as const) for (const axis of ['x', 'y', 'z'] as const) number(`${p.id} ${field} ${axis}`, p.fit[field][axis], v => { if (Math.abs(v) < 5) { const previous = p.fit[field][axis]; p.fit[field][axis] = v; if (p.fit.axis.lengthSq() < 0.01) p.fit[field][axis] = previous } })
    }
    panel.append(this.element)
  }
  dispose() { this.element.remove() }
}
