import type { CarState } from '../car/CarState'

export class VehicleDiagnostics {
  private element = document.createElement('details')
  constructor(panel: HTMLElement, state: CarState) {
    this.element.className = 'cockpit-calibration'
    const summary = document.createElement('summary'); summary.textContent = 'Brake / reverse lamp tests (stationary)'
    this.element.append(summary)
    for (const [key, text] of [['brakeLights', 'Brake lamps'], ['reverseLights', 'Reverse lamps']] as const) {
      const label = document.createElement('label'); label.textContent = text
      const input = document.createElement('input'); input.type = 'checkbox'; input.checked = state[key]
      input.onchange = () => { state[key] = input.checked }
      label.append(input); this.element.append(label)
    }
    panel.append(this.element)
  }
  dispose() { this.element.remove() }
}
