/** Repair the decoded PCM boundary: Vorbis decoder padding differs between browsers/tools. */
export function prepareEngineLoop(context: BaseAudioContext, buffer: AudioBuffer) {
  const overlap = Math.min(Math.round(buffer.sampleRate * 0.025), Math.floor(buffer.length / 4))
  if (overlap < 2) throw Error('Engine loop is too short')
  const result = context.createBuffer(buffer.numberOfChannels, buffer.length - overlap, buffer.sampleRate)
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const input = buffer.getChannelData(channel), output = result.getChannelData(channel)
    output.set(input.subarray(overlap, buffer.length - overlap))
    for (let i = 0; i < overlap; i++) {
      const w = Math.sin(i / overlap * Math.PI / 2) ** 2
      output[buffer.length - 2 * overlap + i] = input[buffer.length - overlap + i]! * (1 - w) + input[i]! * w
    }
  }
  return result
}
