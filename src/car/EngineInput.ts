import { isEditingTarget } from './InputGuards.ts'
import { getVehicleActions, type VehicleActions } from './VehicleActions.ts'
import type { CarState } from './CarState.ts'

export class EngineInput {
  private actions: VehicleActions
  private driving: boolean
  constructor(state: CarState) {
    this.driving = state.driving
    this.actions = getVehicleActions(state)
    window.addEventListener('keydown', this.down)
    window.addEventListener('keyup', this.up)
    window.addEventListener('blur', this.clear)
    document.addEventListener('visibilitychange', this.clear)
  }
  private down = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || isEditingTarget(event.target)) return
    if (event.code === 'KeyE') { event.preventDefault(); if (!event.repeat) this.actions.toggleEngine() }
    if (!this.driving && event.code === 'KeyW') { event.preventDefault(); this.actions.setThrottle(1) }
  }
  private up = (event: KeyboardEvent) => { if (!this.driving && event.code === 'KeyW') this.clear() }
  private clear = () => { this.actions.setThrottle(0) }
  dispose() {
    window.removeEventListener('keydown', this.down)
    window.removeEventListener('keyup', this.up)
    window.removeEventListener('blur', this.clear)
    document.removeEventListener('visibilitychange', this.clear)
    this.clear()
  }
}
