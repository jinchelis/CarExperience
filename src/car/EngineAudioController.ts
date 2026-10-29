import type { CarState, IgnitionState } from './CarState.ts'

/** Future asset-backed audio adapter; implementations own autoplay unlocking and error handling. */
export interface EngineAudioVoice {
  transition(ignition: IgnitionState): void
  update(rpm: number, throttle: number): void
  dispose(): void
}
export class EngineAudioController {
  private previous: IgnitionState = 'OFF'
  private voice?: EngineAudioVoice
  constructor(voice?: EngineAudioVoice) { this.voice = voice }
  get available() { return !!this.voice }
  update(state: CarState) {
    if (state.ignition !== this.previous) { this.voice?.transition(state.ignition); this.previous = state.ignition }
    this.voice?.update(state.rpm, state.throttle)
  }
  dispose() { this.voice?.dispose() }
}
