import type { ExteriorLights } from '../car/ExteriorLights'
import type { CarState } from '../car/CarState'
import type { SceneManager } from '../core/SceneManager'

/** Development-only comparison tools; vehicle behavior remains outside this UI. */
export class HeadlightCalibration {
  private element = document.createElement('details')
  private button = document.createElement('button')
  private state: CarState
  private studio: SceneManager
  constructor(panel: HTMLElement, lights: ExteriorLights, state: CarState, studio: SceneManager) {
    this.state = state; this.studio = studio
    this.element.className = 'cockpit-calibration'
    const summary = document.createElement('summary'); summary.textContent = 'Headlight comparison / dusk preview'
    this.button.type = 'button'; this.button.onclick = state.toggleHeadlights
    const label = document.createElement('label'); label.textContent = 'Dusk preview '
    const dusk = document.createElement('input'); dusk.type = 'checkbox'; dusk.setAttribute('aria-label', 'Dusk preview')
    dusk.onchange = () => studio.previewDusk(dusk.checked)
    label.append(dusk); this.element.append(summary, label, this.button)
    for (const [key, text, min, max, step] of [['headlightIntensity', 'Lamp multiplier', 0, 3, 0.1], ['emissiveIntensity', 'Projector emission', 0, 300, 1], ['beamIntensity', 'Beam candela / lamp', 0, 60000, 500], ['beamDistance', 'Beam distance (m)', 5, 100, 1]] as const) {
      const label = document.createElement('label'); label.textContent = text
      const input = document.createElement('input'); input.type = 'number'; input.min = String(min); input.max = String(max); input.step = String(step); input.value = String(lights.options[key])
      input.oninput = () => { const value = input.valueAsNumber; if (Number.isFinite(value) && value >= min && value <= max) lights.options[key] = value }
      label.append(input); this.element.append(label)
    }
    const hint = document.createElement('p'); hint.textContent = 'Use L repeatedly in Orbit and cockpit. Dusk is preview-only. Settings last for this session.'
    this.element.append(hint); panel.append(this.element); this.update()
  }
  update() { this.button.textContent = `Headlights ${this.state.headlights ? 'ON' : 'OFF'} · L` }
  dispose() { this.studio.previewDusk(false); this.element.remove() }
}
