import type { CockpitInteraction } from '../car/CockpitInteraction'
export class CockpitHotspotInspector {
  private element = document.createElement('details')
  private info = document.createElement('pre')
  private interaction: CockpitInteraction
  constructor(panel: HTMLElement, interaction: CockpitInteraction) {
    this.interaction = interaction; this.element.className = 'cockpit-calibration'
    const title = document.createElement('summary'); title.textContent = 'Cockpit hotspots / calibration'; this.element.append(title)
    const show = document.createElement('label'); show.textContent = 'Show hotspot wireframes '
    const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.onchange = () => { interaction.debug = checkbox.checked }; show.append(checkbox); this.element.append(show)
    for (const control of interaction.hotspots) {
      const label = document.createElement('label'); label.textContent = control.label
      const enabled = document.createElement('input'); enabled.type = 'checkbox'; enabled.checked = control.enabled; enabled.onchange = () => { control.enabled = enabled.checked }; label.append(enabled); this.element.append(label)
      for (const key of ['x', 'y', 'z', 'radius'] as const) {
        const field = document.createElement('label'); field.textContent = `${control.id} ${key}`
        const input = document.createElement('input'); input.type = 'number'; input.step = '0.001'; input.value = (key === 'radius' ? control.radius : control.position[key]).toFixed(5)
        input.oninput = () => { const v = input.valueAsNumber; if (!Number.isFinite(v)) return; if (key === 'radius') { if (v >= 0.003 && v <= 0.06) control.radius = v } else if (Math.abs(v) < 3) control.position[key] = v }
        field.append(input); this.element.append(field)
      }
    }
    this.element.append(this.info); panel.append(this.element)
  }
  update() { if (this.element.open && !this.element.parentElement?.hidden) this.info.textContent = this.interaction.hotspots.map(h => `${h.id}: ${h.state()} · ${h.enabled && h.canActivate() ? 'enabled' : 'disabled'}\n${h.position.toArray().map(v => v.toFixed(5)).join(', ')} · r=${h.radius.toFixed(4)} · ${h.kind}\n${h.evidence}`).join('\n\n') }
  dispose() { this.interaction.debug = false; this.element.remove() }
}
