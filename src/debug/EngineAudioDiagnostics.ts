import type { WebAudioEngineVoice } from '../car/WebAudioEngineVoice'
export class EngineAudioDiagnostics {
  private element = document.createElement('details')
  private info = document.createElement('pre')
  private voice: WebAudioEngineVoice
  constructor(panel: HTMLElement, voice: WebAudioEngineVoice) {
    this.voice = voice; this.element.className = 'cockpit-calibration'
    const title = document.createElement('summary'); title.textContent = 'Engine audio / mix'; this.element.append(title)
    const gainLabel = document.createElement('label'); gainLabel.textContent = 'Master gain (0–0.35)'
    const gain = document.createElement('input'); gain.type = 'range'; gain.min = '0'; gain.max = '0.35'; gain.step = '0.01'; gain.value = String(voice.options.masterGain)
    gain.oninput = () => { voice.options.masterGain = gain.valueAsNumber }; gainLabel.append(gain)
    const muteLabel = document.createElement('label'); muteLabel.textContent = 'Mute'
    const mute = document.createElement('input'); mute.type = 'checkbox'; mute.onchange = () => { voice.options.muted = mute.checked }; muteLabel.append(mute)
    this.element.append(gainLabel, muteLabel, this.info); panel.append(this.element)
  }
  update() { if (this.element.open && !this.element.parentElement?.hidden) this.info.textContent = this.voice.debugText }
  dispose() { this.element.remove() }
}
