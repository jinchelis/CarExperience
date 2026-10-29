import type { DashboardController } from '../car/DashboardController'

export class GaugeCalibration {
  private element = document.createElement('details')
  constructor(panel: HTMLElement, controller: DashboardController) {
    this.element.className = 'cockpit-calibration'
    const title = document.createElement('summary'); title.textContent = 'Tachometer calibration (degrees)'
    this.element.append(title)
    for (const [key, text, min, max] of [['zeroAngle', 'Zero angle', -720, 720], ['maxAngle', 'Maximum angle', -720, 720], ['maxRpm', 'Dial maximum RPM', 1000, 20000]] as const) {
      const label = document.createElement('label'); label.textContent = text
      const input = document.createElement('input'); input.type = 'number'; input.step = key === 'maxRpm' ? '100' : '0.5'
      input.min = String(min); input.max = String(max); input.value = controller.calibration[key].toFixed(2)
      input.oninput = () => { const value = input.valueAsNumber; if (Number.isFinite(value) && value >= min && value <= max) controller.calibration[key] = value }
      label.append(input); this.element.append(label)
    }
    const copy = document.createElement('button'); copy.type = 'button'; copy.textContent = 'Copy gauge config'
    const status = document.createElement('pre')
    copy.onclick = async () => { const text = JSON.stringify(controller.calibration, null, 2); try { await navigator.clipboard.writeText(text); status.textContent = 'Copied.' } catch { status.textContent = text } }
    const hint = document.createElement('p'); hint.textContent = 'Session-only adjustments; copy config to retain. Geometry and the imported source remain unchanged.'
    this.element.append(copy, hint, status); panel.append(this.element)
  }
  dispose() { this.element.remove() }
}
