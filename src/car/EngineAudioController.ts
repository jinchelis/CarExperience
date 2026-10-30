import type { CarState, IgnitionState } from './CarState.ts'

/** Future asset-backed audio adapter; implementations own autoplay unlocking and error handling. */
export interface EngineAudioVoice {
  readonly available?: boolean
  readonly debugText?: string
  transition(ignition: IgnitionState): void
  update(rpm: number, throttle: number, mode?: 'cockpit' | 'exterior'): void
  dispose(): void
}
export class EngineAudioController {
  private previous: IgnitionState = 'OFF'
  private voice?: EngineAudioVoice
  constructor(voice?: EngineAudioVoice) { this.voice = voice }
  get available() { return this.voice?.available ?? !!this.voice }
  get debugText() { return this.voice?.debugText ?? 'Audio: silent (no voice)' }
  update(state: CarState, mode: 'cockpit' | 'exterior' = 'exterior') {
    if (state.ignition !== this.previous) { this.voice?.transition(state.ignition); this.previous = state.ignition }
    this.voice?.update(state.rpm, state.throttle, mode)
  }
  dispose() { this.voice?.dispose() }
}
