import type { CarState } from './CarState.ts'

export class EngineInput {
  private state: CarState
  constructor(state: CarState) {
    this.state = state
    window.addEventListener('keydown', this.down)
    window.addEventListener('keyup', this.up)
    window.addEventListener('blur', this.clear)
    document.addEventListener('visibilitychange', this.clear)
  }
  private down = (event: KeyboardEvent) => {
    const target = event.target
    if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName))) return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.code === 'KeyE') { event.preventDefault(); if (!event.repeat) this.state.toggleEngine() }
    if (event.code === 'KeyW') { event.preventDefault(); this.state.setThrottle(1) }
  }
  private up = (event: KeyboardEvent) => { if (event.code === 'KeyW') this.clear() }
  private clear = () => { this.state.setThrottle(0) }
  dispose() {
    window.removeEventListener('keydown', this.down)
    window.removeEventListener('keyup', this.up)
    window.removeEventListener('blur', this.clear)
    document.removeEventListener('visibilitychange', this.clear)
    this.clear()
  }
}
