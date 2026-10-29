import type { CarState } from './CarState.ts'

/** Reusable state actions, independent of camera mode, studio and inspection UI. */
export class VehicleInput {
  private state: CarState
  constructor(state: CarState) { this.state = state; window.addEventListener('keydown', this.down) }
  private down = (event: KeyboardEvent) => {
    const target = event.target
    const editing = target instanceof HTMLElement && (target.isContentEditable || ['TEXTAREA', 'SELECT'].includes(target.tagName) || target.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'button', 'submit', 'reset'].includes((target as HTMLInputElement).type))
    if (event.ctrlKey || event.metaKey || event.altKey || editing) return
    const actions: Record<string, () => void> = { KeyL: this.state.toggleHeadlights, KeyQ: () => this.state.toggleIndicator('left'), KeyR: () => this.state.toggleIndicator('right'), KeyH: this.state.toggleHazards, KeyX: this.state.cycleWipers, KeyZ: () => this.state.toggleDoor('left'), KeyV: () => this.state.toggleDoor('right') }
    const action = actions[event.code]
    if (action) { event.preventDefault(); if (!event.repeat) action() }
  }
  dispose() { window.removeEventListener('keydown', this.down) }
}
