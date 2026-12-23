import { isEditingTarget } from './InputGuards.ts'
import { getVehicleActions, type VehicleActions } from './VehicleActions.ts'
import type { CarState } from './CarState.ts'

/** Reusable state actions, independent of camera mode, studio and inspection UI. */
export class VehicleInput {
  private actions: VehicleActions
  private state: CarState
  constructor(state: CarState) {
    this.state = state
    this.actions = getVehicleActions(state)
    window.addEventListener('keydown', this.down)
  }
  private down = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || isEditingTarget(event.target)) return
    const a = this.actions
    const actions: Record<string, () => void> = this.state.trainingMode
      ? { KeyL: a.toggleHeadlights, KeyQ: a.leftIndicator, KeyR: a.rightIndicator, KeyH: a.toggleHazards }
      : { KeyL: a.toggleHeadlights, KeyQ: a.leftIndicator, KeyR: a.rightIndicator, KeyH: a.toggleHazards, KeyX: a.cycleWipers, KeyZ: a.leftDoor, KeyV: a.rightDoor, KeyB: a.toggleHood, KeyN: a.toggleTrunk }
    const action = actions[event.code]
    if (action) { event.preventDefault(); if (!event.repeat) action() }
  }
  dispose() { window.removeEventListener('keydown', this.down) }
}
