const referenceRpm = 800
const banks = [0, 1, 0, 1, 1, 0, 1, 0]

/** A quiet synthetic cross-plane layer to bridge the recording's idle gap. */
export function createV8Idle(context: BaseAudioContext) {
  const cycleFrames = Math.round(context.sampleRate * 120 / referenceRpm)
  const cycles = 8
  const buffer = context.createBuffer(2, cycleFrames * cycles, context.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel)
    for (let frame = 0; frame < cycleFrames; frame++) {
      let signal = 0
      for (const [cylinder, bank] of banks.entries()) {
        const arrival = cylinder * cycleFrames / 8 + (channel === bank ? 0 : context.sampleRate * .004)
        const age = (frame - arrival + cycleFrames) % cycleFrames / context.sampleRate
        const pulse = Math.exp(-age * 135) * (1 - Math.exp(-age * 1350))
        const tail = pulse * (.68 * Math.sin(age * 2 * Math.PI * 72) +
          .26 * Math.sin(age * 2 * Math.PI * (144 + cylinder * 3)) + .12 * Math.sin(age * 2 * Math.PI * 315))
        signal += tail * (channel === bank ? 1 : .52)
      }
      samples[frame] = signal
    }
    for (let frame = samples.length - 1; frame >= 0; frame--) {
      const cycle = frame * 2 * Math.PI / samples.length
      samples[frame] = Math.tanh(samples[frame % cycleFrames]! * (1 + .065 * Math.sin(3 * cycle) + .04 * Math.sin(5 * cycle)))
    }
  }
  return buffer
}

export function v8IdleMix(rpm: number, load: number) {
  const fadeIn = Math.max(0, Math.min(1, (rpm - 125) / 575))
  const fadeOut = Math.max(0, Math.min(1, (2550 - rpm) / 1050))
  return {
    rate: Math.max(.23, Math.min(3, rpm / referenceRpm)),
    gain: fadeIn * fadeOut * (.64 + .33 * load),
  }
}
