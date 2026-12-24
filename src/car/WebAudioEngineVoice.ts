import type { IgnitionState } from './CarState.ts'
import type { EngineAudioVoice } from './EngineAudioController.ts'
import { engineAudioMix, slsAudioSamples, type EngineAudioSamples } from './EngineAudioMix.ts'
import { prepareEngineLoop } from './EngineAudioLoop.ts'
import { createV8Idle, v8IdleMix } from './V8Idle.ts'

interface LoopVoice { source: AudioBufferSourceNode; gain: GainNode; target: number; rate: number }
/** Optional state consumer. One gesture-created context, persistent loops, no vehicle transitions. */
export class WebAudioEngineVoice implements EngineAudioVoice {
  private context?: AudioContext
  private idle?: { source: AudioBufferSourceNode; gain: GainNode }
  private idleGain = 0
  private filter?: BiquadFilterNode
  private master?: GainNode
  private buffers = new Map<string, AudioBuffer>()
  private loops = new Map<string, LoopVoice>()
  private retiring = new Set<LoopVoice>()
  private transients = new Set<AudioBufferSourceNode>()
  private abort = new AbortController()
  private loading?: Promise<void>
  private loaded = false
  private disposed = false
  private paused = false
  private suspendTimer?: ReturnType<typeof setTimeout>
  private ignition: IgnitionState = 'OFF'
  private rpm = 0
  private load = 0
  private mode: 'cockpit' | 'exterior' = 'exterior'
  private errors: string[] = []
  private targets = new WeakMap<AudioParam, number>()
  private baseUrl: string
  readonly options = { masterGain: 0.42, muted: false }
  constructor(privateSamples: EngineAudioSamples = slsAudioSamples, baseUrl = '/') {
    this.samples = privateSamples; this.baseUrl = baseUrl
    window.addEventListener('pointerdown', this.gesture)
    window.addEventListener('keydown', this.gesture)
    window.addEventListener('blur', this.pause)
    document.addEventListener('visibilitychange', this.visibility)
  }
  private samples: EngineAudioSamples
  get available() { return this.buffers.size > 0 }
  private gesture = (event: Event) => {
    if (!event.isTrusted || event instanceof KeyboardEvent && (event.repeat || event.ctrlKey || event.altKey || event.metaKey)) return
    void this.unlock()
  }
  /** Called from the trusted input adapter; public for isolated lifecycle verification. */
  async unlock() {
    if (this.disposed || document.hidden) return
    this.paused = false; clearTimeout(this.suspendTimer)
    try {
      if (!this.context) {
        this.context = new AudioContext()
        this.filter = this.context.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.Q.value = 0.5
        this.master = this.context.createGain(); this.master.gain.value = 0
        this.filter.connect(this.master); this.master.connect(this.context.destination)
      }
      if (this.context.state !== 'running') await this.context.resume()
      if (this.disposed) return
      if (!this.loading) this.loading = this.loadAssets()
      await this.loading
      if (!this.disposed) this.update(this.rpm, this.load, this.mode)
    } catch { if (!this.disposed && !this.errors.includes('AudioContext unavailable/suspended')) this.errors.push('AudioContext unavailable/suspended') }
  }
  private async loadAssets() {
    const entries = [...this.samples.loops.map(s => [s.id, s.url]), ...(['start', 'stop'] as const).flatMap(id => this.samples[id] ? [[id, this.samples[id]!]] : [])]
    await Promise.all(entries.map(async ([id, url]) => {
      try {
        const response = await fetch(this.baseUrl + url, { signal: this.abort.signal })
        if (!response.ok) throw Error(String(response.status))
        const buffer = await this.context!.decodeAudioData(await response.arrayBuffer())
        if (!this.disposed) this.buffers.set(id!, this.samples.loops.some(s => s.id === id) ? prepareEngineLoop(this.context!, buffer) : buffer)
      } catch { if (!this.disposed) this.errors.push(`${id}: unavailable (fetch/decode)`) }
    }))
    this.loaded = true
  }
  transition(ignition: IgnitionState) {
    this.ignition = ignition
    if (ignition === 'STARTING' || ignition === 'STOPPING') this.playTransient(ignition === 'STARTING' ? 'start' : 'stop')
    if (ignition === 'STOPPING' || ignition === 'OFF') this.stopLoops()
    if (ignition === 'OFF') this.stopTransients()
  }
  private smooth(param: AudioParam, target: number, time = 0.07) {
    // Held idle/mute/filter values need no new automation event every render frame.
    if (this.targets.get(param) === target) return
    this.targets.set(param, target); param.setTargetAtTime(target, this.context!.currentTime, time)
  }
  private playTransient(id: string) {
    this.stopTransients()
    const buffer = this.buffers.get(id), context = this.context
    // Never replay a late-loaded start/stop, or queue sound during background suspension.
    if (!buffer || !context || context.state !== 'running' || this.paused || this.disposed) return
    const source = context.createBufferSource(), gain = context.createGain()
    source.buffer = buffer; gain.gain.value = 0; source.connect(gain); gain.connect(this.filter!)
    gain.gain.setTargetAtTime(0.35, context.currentTime, 0.01)
    gain.gain.setTargetAtTime(0, context.currentTime + Math.max(0.02, buffer.duration - 0.07), 0.015)
    source.onended = () => { source.disconnect(); gain.disconnect(); this.transients.delete(source) }
    this.transients.add(source); source.start(); source.stop(context.currentTime + buffer.duration)
  }
  private stopTransients() { for (const source of this.transients) { source.stop(); source.onended?.(new Event('ended')); source.onended = null } }
  private stopLoops(immediate = false) {
    const context = this.context
    if (!context) return
    for (const voice of this.loops.values()) {
      this.smooth(voice.gain.gain, 0, 0.015)
      voice.source.stop(context.currentTime + (immediate ? 0 : 0.12))
      if (immediate) { voice.source.disconnect(); voice.gain.disconnect(); voice.source.onended = null }
      else this.retiring.add(voice)
    }
    this.loops.clear()
  }
  update(rpm: number, load: number, mode: 'cockpit' | 'exterior' = 'exterior') {
    this.rpm = Number.isFinite(rpm) ? rpm : 0; this.load = Number.isFinite(load) ? Math.max(0, Math.min(1, load)) : 0; this.mode = mode
    const context = this.context
    if (!context || this.disposed) return
    const cockpit = mode === 'cockpit'
    this.smooth(this.filter!.frequency, cockpit ? 2200 + 1100 * this.load : 6500 + 3500 * this.load, 0.15)
    this.smooth(this.master!.gain, this.paused || this.options.muted ? 0 : Math.max(0, Math.min(0.60, Number.isFinite(this.options.masterGain) ? this.options.masterGain : 0)) * (cockpit ? 0.86 : 1), 0.06)
    this.updateIdle(context)
    if (this.paused || context.state !== 'running' || this.ignition === 'OFF' || this.ignition === 'STOPPING') return
    for (const mix of engineAudioMix(this.ignition, this.rpm, this.load, this.samples)) {
      let voice = this.loops.get(mix.id)
      const buffer = this.buffers.get(mix.id)
      if (!buffer) continue // Missing layer leaves a quiet gap; no extreme fallback pitch stretch.
      if (!voice) {
        const source = context.createBufferSource(), gain = context.createGain()
        source.buffer = buffer; source.loop = true; gain.gain.value = 0
        source.connect(gain); gain.connect(this.filter!)
        voice = { source, gain, target: 0, rate: mix.rate }; this.loops.set(mix.id, voice)
        source.onended = () => { source.disconnect(); gain.disconnect(); this.retiring.delete(voice!); if (this.loops.get(mix.id)?.source === source) this.loops.delete(mix.id) }
        source.playbackRate.value = mix.rate; source.start()
      }
      voice.target = mix.gain; voice.rate = mix.rate
      this.smooth(voice.gain.gain, mix.gain); this.smooth(voice.source.playbackRate, mix.rate, 0.12)
    }
  }
  private updateIdle(context: AudioContext) {
    if (!this.samples.syntheticIdle) return
    const audible = !this.paused && context.state === 'running' && this.ignition !== 'OFF'
    const mix = v8IdleMix(this.rpm, this.load)
    if (audible && mix.gain > 0 && !this.idle) {
      const source = context.createBufferSource(), gain = context.createGain()
      source.buffer = createV8Idle(context)
      source.loop = true
      source.playbackRate.value = mix.rate
      gain.gain.value = 0
      source.connect(gain).connect(this.filter!)
      source.start()
      this.idle = { source, gain }
    }
    this.idleGain = audible && this.idle ? mix.gain : 0
    if (this.idle) {
      this.smooth(this.idle.gain.gain, this.idleGain, .045)
      this.smooth(this.idle.source.playbackRate, mix.rate, .055)
    }
  }
  private pause = () => {
    this.paused = true
    if (!this.context) return
    this.stopTransients(); this.stopLoops(); this.smooth(this.master!.gain, 0, 0.01)
    clearTimeout(this.suspendTimer)
    this.suspendTimer = setTimeout(() => { if (!this.disposed && this.paused) void this.context?.suspend().catch(() => {}) }, 150)
  }
  private visibility = () => { if (document.hidden) this.pause() }
  get diagnostics() { return { context: this.context?.state ?? 'locked (interact to enable)', available: [...this.buffers.keys()], loading: !!this.loading && !this.loaded, ignition: this.ignition, rpm: this.rpm, normalizedRpm: Math.max(0, Math.min(1, (this.rpm - 800) / 5700)), load: this.load, mode: this.mode, masterGain: this.options.masterGain, muted: this.options.muted, paused: this.paused, syntheticIdleGain: this.idleGain, layers: [...this.loops].map(([id, v]) => ({ id, gain: v.target, rate: v.rate })), retiringCount: this.retiring.size, transientCount: this.transients.size, errors: [...this.errors] } }
  get debugText() { const d = this.diagnostics; return `Audio: ${d.context} · assets ${d.available.join('/') || 'none'}\n${d.ignition} · ${Math.round(d.rpm)} RPM (${d.normalizedRpm.toFixed(2)}) · load ${d.load.toFixed(2)}\n${d.mode} · master ${d.masterGain.toFixed(2)}${d.muted ? ' MUTED' : ''}${d.paused ? ' PAUSED' : ''}\n${d.layers.map(l => `${l.id}: gain ${l.gain.toFixed(2)} ×${l.rate.toFixed(2)}`).join(' · ') || 'no active loops'}\nSynthesized V8 idle ${d.syntheticIdleGain.toFixed(2)} · ${d.errors.join('; ')}` }
  dispose() {
    if (this.disposed) return
    this.disposed = true; this.abort.abort(); clearTimeout(this.suspendTimer)
    window.removeEventListener('pointerdown', this.gesture); window.removeEventListener('keydown', this.gesture); window.removeEventListener('blur', this.pause); document.removeEventListener('visibilitychange', this.visibility)
    this.stopTransients(); this.stopLoops(true)
    for (const voice of this.retiring) { voice.source.stop(); voice.source.disconnect(); voice.gain.disconnect(); voice.source.onended = null }
    if (this.idle) {
      this.idle.source.stop()
      this.idle.source.disconnect()
      this.idle.gain.disconnect()
      this.idle = undefined
    }
    this.retiring.clear(); this.buffers.clear(); this.filter?.disconnect(); this.master?.disconnect()
    void this.context?.close().catch(() => {})
  }
}
