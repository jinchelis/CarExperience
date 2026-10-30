import type { BodyPanelAssembly } from './BodyPanelAssembly.ts'
import type { CarState } from './CarState.ts'
import { advancePanel } from './PanelMotion.ts'
export class BodyPanelController {
  readonly options = { hoodAngle: 55, trunkAngle: 65, response: 5 }
  private velocity = { hood: 0, trunk: 0 }
  private assembly: BodyPanelAssembly
  constructor(assembly: BodyPanelAssembly) { this.assembly = assembly }
  update(delta: number, state: CarState) {
    if (!Number.isFinite(delta) || delta < 0) return
    for (const panel of this.assembly.panels) {
      const value = state[panel.id]
      this.velocity[panel.id] = advancePanel(value, this.velocity[panel.id], this.options.response, delta)
      panel.pivot.position.copy(panel.fit.pivot); panel.restFrame.position.copy(panel.fit.pivot).negate()
      const angle = panel.id === 'hood' ? -this.options.hoodAngle : this.options.trunkAngle
      panel.pivot.quaternion.setFromAxisAngle(panel.fit.axis.clone().normalize(), angle * Math.PI / 180 * value.openness)
    }
  }
  get debugText() { const v = (p: { toArray(): number[] }) => p.toArray().map(n => n.toFixed(5)).join(', '); return this.assembly.panels.map(p => `${p.id} hinge: ${v(p.fit.pivot)} · axis ${v(p.fit.axis)} · max ${p.id === 'hood' ? this.options.hoodAngle : this.options.trunkAngle}°`).join('\n') }
}
