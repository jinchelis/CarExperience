import type { IgnitionState } from './CarState.ts'

export interface EngineLoopSample { id: string; url: string; anchorRpm: number; minRpm?: number }
export interface EngineAudioSamples { loops: EngineLoopSample[]; start?: string; stop?: string; syntheticIdle?: boolean }
// Keep the source recordings separate from the optional synthesized low-RPM layer.
export const slsAudioSamples: EngineAudioSamples = { syntheticIdle: true, loops: [
  { id: 'low', url: 'audio/sls/derived/low.ogg', anchorRpm: 2000, minRpm: 1400 },
  { id: 'mid', url: 'audio/sls/derived/mid.ogg', anchorRpm: 3800, minRpm: 1400 },
  { id: 'high', url: 'audio/sls/derived/high.ogg', anchorRpm: 5800, minRpm: 1400 },
] }
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export function engineAudioMix(ignition: IgnitionState, rpm: number, load: number, samples: EngineAudioSamples) {
  rpm = Number.isFinite(rpm) ? Math.max(0, rpm) : 0
  load = Number.isFinite(load) ? clamp(load, 0, 1) : 0
  const loops = samples.loops
  return loops.map((sample, i) => {
    const previous = loops[i - 1], next = loops[i + 1]
    let weight = rpm < sample.anchorRpm ? previous ? clamp((rpm - previous.anchorRpm) / (sample.anchorRpm - previous.anchorRpm), 0, 1) : 1
      : next ? clamp((next.anchorRpm - rpm) / (next.anchorRpm - sample.anchorRpm), 0, 1) : 1
    // The recording cannot represent idle; fade in only above the documented source gap.
    if (sample.minRpm !== undefined) weight *= clamp((rpm - sample.minRpm) / 600, 0, 1)
    if (ignition !== 'RUNNING' && ignition !== 'STARTING') weight = 0
    return { id: sample.id, gain: weight * (0.65 + 0.35 * load), rate: clamp((Math.max(1, rpm) / sample.anchorRpm) ** 0.2, 0.88, 1.12) }
  })
}
