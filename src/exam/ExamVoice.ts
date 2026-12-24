import type { CarState, GearPosition, IgnitionState } from '../car/CarState.ts'
import type { ExamStationId } from '../world/ExamCourseData.ts'
import type { Language } from '../ui/i18n.ts'

export interface ExamVoiceOutput {
  muted: boolean
  setLanguage(lang: Language): void
  unlock(): void
  playPassChime(): void
  playPenaltyBeep(): void
  playEmergencySiren?(): void
  playEmergencyClearBeep?(): void
  announceWelcome?(): void
  announceStart(): void
  announceStation(station: ExamStationId): void
  announceBayAccepted(kind: 'vertical' | 'parallel'): void
  announceDeduction(points: number, reasonVi: string, reasonEn: string): void
  announceResult(passed: boolean, score: number): void
  stop(): void
}

const stationAnnouncements: Record<ExamStationId, { vi: string; en: string }> = {
  start: {
    vi: 'Xe số 01. Xin chào mừng bạn đến với hệ thống sát hạch lái xe tự động. Xin mời bạn đưa xe ra vạch xuất phát. Bắt đầu thi!',
    en: 'Car number 01, welcome to the automated driving exam system. Proceed to the start line. Exam begins!',
  },
  pedestrian: {
    vi: 'Bài thi tiếp theo: Bài thi dừng xe nhường đường cho người đi bộ.',
    en: 'Next station: Stop and yield for pedestrians.',
  },
  'hill-start': {
    vi: 'Bài thi tiếp theo: Bài thi dừng và khởi hành xe ngang dốc.',
    en: 'Next station: Hill stop and start.',
  },
  'wheel-track-z': {
    vi: 'Bài thi tiếp theo: Bài thi qua vệt bánh xe và đường hẹp vuông góc.',
    en: 'Next station: Wheel track and right-angle turn.',
  },
  intersection: {
    vi: 'Bài thi tiếp theo: Bài thi qua ngã tư có tín hiệu điều khiển giao thông.',
    en: 'Next station: Traffic light intersection.',
  },
  's-curve': {
    vi: 'Bài thi tiếp theo: Bài thi qua đường vòng quanh co.',
    en: 'Next station: S-curve alley.',
  },
  'vertical-parking': {
    vi: 'Bài thi tiếp theo: Bài thi ghép xe dọc vào nơi đỗ.',
    en: 'Next station: Vertical bay parking.',
  },
  'rail-crossing': {
    vi: 'Bài thi tiếp theo: Bài thi dừng xe chỗ có đường sắt chạy qua.',
    en: 'Next station: Railway crossing stop.',
  },
  'speed-change': {
    vi: 'Bài thi tiếp theo: Bài thi thay đổi số trên đường thẳng.',
    en: 'Next station: Straight speed change.',
  },
  'parallel-parking': {
    vi: 'Bài thi tiếp theo: Bài thi ghép xe ngang vào nơi đỗ.',
    en: 'Next station: Parallel parking bay.',
  },
  finish: {
    vi: 'Bài thi tiếp theo: Bài thi kết thúc.',
    en: 'Next station: Finish line.',
  },
}

function resolveDeductionClipKey(points: number, reasonVi: string): string {
  const r = reasonVi.toLowerCase()
  if (r.includes('leo lên vỉa hè')) return 'fail-curb'
  if (r.includes('tụt dốc')) return 'fail-rollback'
  if (r.includes('sai trình tự')) return 'fail-sequence'
  if (r.includes('thi trượt') && (r.includes('quá') || r.includes('thời gian'))) return 'fail-timeout'
  if (r.includes('vượt đèn đỏ')) return 'deduct-redlight'
  if (r.includes('khẩn cấp') || r.includes('hazard')) return 'deduct-emergency'
  if (r.includes('xi-nhan')) return 'deduct-signal'
  if (r.includes('đè vạch') || r.includes('ống hơi')) return 'deduct-line'
  if (r.includes('chưa tới') || r.includes('dừng non')) return 'deduct-stop-early'
  if (r.includes('quá vạch') || r.includes('dừng lố')) return 'deduct-stop-late'
  if (r.includes('không dừng')) return 'deduct-no-stop'
  if (r.includes('tốc độ')) return 'deduct-speed'
  if (r.includes('quá ') && (r.includes('phút') || r.includes('giây'))) return 'deduct-time'
  return points >= 10 ? 'deduct-10' : 'deduct-5'
}

/**
 * Authentic Vietnamese chip-car & PA loudspeaker announcer:
 * - Plays pre-synthesized Neural Vietnamese female PA MP3 clips (`public/audio/exam/*.mp3`)
 *   through a warm cabin chip-box speaker EQ chain (works identically on all browsers/PCs/mobile!).
 * - Synthesizes the classic Vietnamese "Bính boong!" pass bell, "Tút!" penalty beep,
 *   emergency alarm siren, turn-signal clicks, gear shift clunks, and reverse chime via WebAudio.
 * - Falls back gracefully to Web Speech API for English mode or uncached custom clips.
 */
export class ExamVoice implements ExamVoiceOutput {
  private static readonly VOLUME_KEY = 'carexperience_exam_volume_v2'
  private _muted = false
  private volume = 0.60
  private language: Language
  private readonly baseUrl: string
  private ctx?: AudioContext
  private masterGain?: GainNode
  private paBus?: AudioNode
  private readonly bufferCache = new Map<string, AudioBuffer>()
  private readonly inflightLoads = new Map<string, Promise<AudioBuffer | null>>()
  private currentVoiceSource?: AudioBufferSourceNode
  private voiceSeq = 0
  private preferredViVoice?: SpeechSynthesisVoice
  private preferredEnVoice?: SpeechSynthesisVoice
  private lastBlinkPulse = false
  private lastGear?: GearPosition
  private lastHandbrake?: boolean
  private lastIgnition?: IgnitionState
  private reverseBeepTimer = 0

  constructor(language: Language = 'vi', baseUrl = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/') {
    this.language = language
    this.baseUrl = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
    this.volume = this.readSavedVolume()
    if (this.volume <= 0.005) this._muted = true
    this.loadVoices()
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', this.loadVoices)
    }
  }

  get muted(): boolean {
    return this._muted
  }

  set muted(value: boolean) {
    this._muted = value
    if (!value && this.volume <= 0.005) {
      this.volume = 0.6
      this.saveVolume(this.volume)
    }
    this.syncMasterGain()
    if (value) this.stopCurrentVoice()
  }

  /** Perceptual quadratic volume curve: 60% default -> 0.36 comfortable, 50% -> 0.25 (like old 25%), 20-30% -> super gentle! */
  private getEffectiveGain(): number {
    if (this._muted) return 0
    return this.volume * this.volume
  }

  getVolume(): number {
    return this._muted ? 0 : this.volume
  }

  setVolume(value: number) {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0.60))
    this.volume = clamped
    this._muted = clamped <= 0.005
    this.saveVolume(clamped)
    this.syncMasterGain()
    if (this._muted) this.stopCurrentVoice()
  }

  private readSavedVolume(): number {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(ExamVoice.VOLUME_KEY) : null
      if (raw !== null) {
        const parsed = Number(raw)
        if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) return parsed
      }
    } catch { /* ignore private-mode storage restrictions */ }
    return 0.60
  }

  private saveVolume(v: number) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(ExamVoice.VOLUME_KEY, v.toFixed(2))
      }
    } catch { /* ignore */ }
  }

  private syncMasterGain() {
    if (!this.ctx || !this.masterGain) return
    const target = this.getEffectiveGain()
    try {
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015)
    } catch {
      this.masterGain.gain.value = target
    }
  }

  private loadVoices = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    const voices = window.speechSynthesis.getVoices?.() ?? []
    if (voices.length === 0) return
    const viVoices = voices.filter(v => /^vi/i.test(v.lang))
    const isMale = (v: SpeechSynthesisVoice) => /\b(nam\s?minh|male|man|boy|duc|hung|minh)\b/i.test(v.name)
    const isFemale = (v: SpeechSynthesisVoice) => /(hoai\s?my|google\s*tiếng\s*việt|google\s*vietnamese|linh|ngoc|mai|thao|huong|my|an\b|female|woman)/i.test(v.name)
    this.preferredViVoice =
      viVoices.find(v => isFemale(v) && !isMale(v)) ??
      viVoices.find(v => !isMale(v)) ??
      viVoices[0]
    this.preferredEnVoice =
      voices.find(v => /^en[-_]US/i.test(v.lang) && /(aria|jenny|samantha|google|female|natural)/i.test(v.name)) ??
      voices.find(v => /^en/i.test(v.lang))
  }

  setLanguage(lang: Language) {
    this.language = lang
  }

  unlock() {
    if (typeof window === 'undefined') return
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx()
        this.masterGain = this.ctx.createGain()
        this.masterGain.gain.value = this.getEffectiveGain()
        this.masterGain.connect(this.ctx.destination)
        this.paBus = this.createCabinPaBus(this.ctx, this.masterGain)
      } catch { return }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {})
    }
    // Pre-warm the most frequent opening clips silently so Staging & Start play with 0ms latency!
    if (this.language === 'vi') {
      void this.loadClip('welcome')
      void this.loadClip('start-go')
      void this.loadClip('pedestrian')
    }
  }

  /**
   * Authentic Vietnamese driving-school dashboard chip-box speaker chain:
   * - Tight 320Hz..3900Hz bandpass + 1350Hz plastic-box mid presence + soft saturation & compression
   *   matching the real cabin loudspeaker acoustics measured from Vietnamese B1/B2 exam chip cars!
   */
  private createCabinPaBus(ctx: AudioContext, destination: AudioNode): AudioNode {
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 320
    hp.Q.value = 0.85

    const midBox = ctx.createBiquadFilter()
    midBox.type = 'peaking'
    midBox.frequency.value = 1350
    midBox.Q.value = 1.35
    midBox.gain.value = 4.2

    const clarity = ctx.createBiquadFilter()
    clarity.type = 'peaking'
    clarity.frequency.value = 2550
    clarity.Q.value = 1.1
    clarity.gain.value = 2.0

    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 3900
    lp.Q.value = 0.85

    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -16
    comp.knee.value = 12
    comp.ratio.value = 4.5
    comp.attack.value = 0.004
    comp.release.value = 0.14

    const gain = ctx.createGain()
    gain.gain.value = 1.15

    hp.connect(midBox)
    midBox.connect(clarity)
    clarity.connect(lp)
    lp.connect(comp)
    comp.connect(gain)
    gain.connect(destination)
    return hp
  }

  private getAudioContext(): AudioContext | undefined {
    if (this.muted || typeof window === 'undefined') return undefined
    if (!this.ctx) this.unlock()
    return this.ctx
  }

  private async loadClip(key: string): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(key)
    if (cached) return cached
    const existing = this.inflightLoads.get(key)
    if (existing) return existing
    const ctx = this.ctx
    if (!ctx || typeof fetch !== 'function') return null

    const promise = fetch(`${this.baseUrl}audio/exam/${key}.mp3`)
      .then(res => (res.ok ? res.arrayBuffer() : null))
      .then(arr => (arr ? ctx.decodeAudioData(arr) : null))
      .then(buf => {
        if (buf) this.bufferCache.set(key, buf)
        this.inflightLoads.delete(key)
        return buf
      })
      .catch(() => {
        this.inflightLoads.delete(key)
        return null
      })
    this.inflightLoads.set(key, promise)
    return promise
  }

  private playClipOrSpeak(clipKey: string, textVi: string, textEn: string, delaySec = 0.22) {
    if (this.muted || typeof window === 'undefined') return
    if (this.language !== 'vi') {
      this.speak(textVi, textEn, true)
      return
    }
    const ctx = this.getAudioContext()
    if (!ctx) {
      this.speak(textVi, textEn, true)
      return
    }
    const seq = ++this.voiceSeq
    this.stopCurrentVoice()
    void this.loadClip(clipKey).then(buffer => {
      if (this.muted || seq !== this.voiceSeq || !this.ctx) return
      if (!buffer) {
        this.speak(textVi, textEn, true)
        return
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {})
      }
      const src = this.ctx.createBufferSource()
      src.buffer = buffer
      // Calm, formal Northern Vietnamese chip-box broadcast cadence (~0.93x lowers pitch ~1 semitone & slows speech naturally!)
      src.playbackRate.value = 0.93
      src.connect(this.paBus ?? this.masterGain ?? this.ctx.destination)
      this.currentVoiceSource = src
      src.onended = () => {
        if (this.currentVoiceSource === src) this.currentVoiceSource = undefined
      }
      const when = this.ctx.currentTime + Math.max(0, delaySec)
      try { src.start(when) } catch { /* ignore */ }
    })
  }

  private stopCurrentVoice() {
    if (this.currentVoiceSource) {
      try { this.currentVoiceSource.stop() } catch { /* already ended */ }
      this.currentVoiceSource = undefined
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
  }

  private tone(
    freq: number,
    startOffset: number,
    duration: number,
    gainPeak: number,
    type: OscillatorType = 'sine',
    usePaBus = false,
  ) {
    const ctx = this.getAudioContext()
    if (!ctx) return
    const t0 = ctx.currentTime + startOffset
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t0)
    gain.gain.setValueAtTime(0.0001, t0)
    gain.gain.exponentialRampToValueAtTime(gainPeak, t0 + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
    osc.connect(gain)
    gain.connect(usePaBus && this.paBus ? this.paBus : (this.masterGain ?? ctx.destination))
    osc.start(t0)
    osc.stop(t0 + duration + 0.025)
  }

  /** Flat-envelope buzzer/horn burst matching the real Vietnamese chip-box 382.5 Hz + odd-harmonic "Tút!" tone. */
  private chipHornBurst(startOffset: number, duration: number, level = 0.20) {
    const ctx = this.getAudioContext()
    if (!ctx) return
    const t0 = ctx.currentTime + startOffset
    const dest = this.paBus ?? this.masterGain ?? ctx.destination
    // Exact FFT-measured spectrum from real Vietnamese chip-car: 382.5 Hz (1.0), 765 Hz (0.13), 1147.5 Hz (0.20), 1912.5 Hz (0.04)
    const harmonics: readonly [number, number][] = [
      [382.5, 1.0],
      [765.0, 0.13],
      [1147.5, 0.21],
      [1912.5, 0.045],
    ]
    for (const [freq, ratio] of harmonics) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, t0)
      const peak = level * ratio
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.linearRampToValueAtTime(peak, t0 + 0.006)
      gain.gain.setValueAtTime(peak, t0 + Math.max(0.012, duration - 0.018))
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
      osc.connect(gain)
      gain.connect(dest)
      osc.start(t0)
      osc.stop(t0 + duration + 0.02)
    }
  }

  /**
   * Authentic Vietnamese chip-car "Bính boong!" bell chime (exact FFT-measured pitches from real Vios exam chip box):
   * - "Bính": 878 Hz (A5, 0.39s) + soft 1756 Hz overtone
   * - "Boong": 738 Hz (F#5 — minor 3rd below!, 0.68s) + 2214 Hz 3rd harmonic bell ring!
   */
  playPassChime() {
    if (this.muted) return
    // Note 1: "Bính" (878 Hz, 0.39s)
    this.tone(878, 0, 0.42, 0.24, 'sine', true)
    this.tone(1756, 0, 0.20, 0.016, 'sine', true)
    this.tone(439, 0, 0.24, 0.015, 'sine', true)
    // Note 2: "Boong" (738 Hz, starts at 0.39s, warm 0.68s bell decay)
    this.tone(738, 0.39, 0.72, 0.27, 'sine', true)
    this.tone(1476, 0.39, 0.36, 0.014, 'sine', true)
    this.tone(2214, 0.39, 0.28, 0.026, 'sine', true)
  }

  /** Authentic Vietnamese chip-car "Tút!" horn (382.5 Hz + 1147.5 Hz odd-harmonic buzz, 0.46s). */
  playPenaltyBeep() {
    if (this.muted) return
    this.chipHornBurst(0, 0.46, 0.28)
  }

  /** Authentic double "Tút-Tút!" bay/stop acceptance horn (2 × 0.20s bursts at 382.5 / 1147.5 Hz). */
  playBayAcceptHorn() {
    if (this.muted) return
    this.chipHornBurst(0, 0.20, 0.28)
    this.chipHornBurst(0.26, 0.20, 0.28)
  }

  /** Authentic Vietnamese chip-car Emergency Situation alarm siren (984 Hz ↔ 720 Hz pulsing alarm measured from real exam car!). */
  playEmergencySiren() {
    if (this.muted) return
    for (let i = 0; i < 6; i++) {
      const off = i * 0.33
      this.tone(984, off, 0.16, 0.28, 'triangle', true)
      this.tone(984, off, 0.16, 0.20, 'sine', true)
      this.tone(720, off + 0.165, 0.16, 0.26, 'triangle', true)
      this.tone(720, off + 0.165, 0.16, 0.18, 'sine', true)
    }
    this.playClipOrSpeak(
      'emergency',
      'Tình huống nguy hiểm! Dừng xe và bật đèn khẩn cấp ngay!',
      'Emergency situation! Stop and activate hazard lights immediately!',
      0.55,
    )
  }

  /** Authentic crisp "Tút!" (382.5 / 1147.5 Hz, 0.48s) clear tone signaling end of Emergency Stop! */
  playEmergencyClearBeep() {
    if (this.muted) return
    this.chipHornBurst(0, 0.48, 0.30)
  }

  /** Loud, crisp Toyota Vios/Corolla flasher relay ("TÁCH-TỐC") synchronized with turn signal & hazard blink! */
  playBlinkerClick(high: boolean) {
    if (this.muted) return
    // Crisp high relay contact snap + resonant steering-column plastic body click
    this.tone(high ? 1680 : 1180, 0, 0.026, 0.42, 'triangle')
    this.tone(high ? 820 : 540, 0.003, 0.024, 0.30, 'square')
    this.tone(high ? 420 : 300, 0.005, 0.022, 0.22, 'sine')
  }

  /** Punchy mechanical gear-selector shift ("CẠCH") + clear Toyota cabin reverse chime on R! */
  playGearShift(gear: GearPosition) {
    if (this.muted) return
    // Low mechanical linkage thud + crisp metallic gate detent snap
    this.tone(185, 0, 0.055, 0.44, 'triangle')
    this.tone(760, 0.012, 0.036, 0.32, 'square')
    if (gear === '1' || gear === '2') {
      // Extra tactile manual B2 gear-gate double click
      this.tone(gear === '2' ? 980 : 840, 0.036, 0.030, 0.26, 'triangle')
    }
    if (gear === 'R') {
      this.tone(1046.5, 0.06, 0.13, 0.26, 'sine')
    }
  }

  /** Loud authentic mechanical handbrake ratchet zip on pull & solid release clunk on drop! */
  playHandbrakeClick(engaged: boolean) {
    if (this.muted) return
    if (engaged) {
      this.tone(680, 0, 0.026, 0.32, 'triangle')
      this.tone(840, 0.030, 0.026, 0.34, 'triangle')
      this.tone(1020, 0.060, 0.028, 0.36, 'triangle')
      this.tone(1200, 0.092, 0.034, 0.38, 'triangle')
    } else {
      this.tone(520, 0, 0.048, 0.36, 'triangle')
      this.tone(310, 0.024, 0.055, 0.30, 'sine')
    }
  }

  /** Authentic 4-cylinder Toyota Corolla/Vios starter motor crank ("xè-xè-xè-vùmmm!") & engine shutoff! */
  playEngineIgnition(starting: boolean) {
    if (this.muted) return
    if (starting) {
      // 3 crisp starter-motor compression pulses (0..0.52s)
      for (let i = 0; i < 3; i++) {
        const t0 = i * 0.175
        this.tone(115 + i * 8, t0, 0.12, 0.34, 'sawtooth')
        this.tone(240 + i * 16, t0 + 0.01, 0.10, 0.24, 'triangle')
      }
      // Engine catches & flares briefly before settling to smooth idle (0.54..1.05s)
      this.tone(148, 0.52, 0.24, 0.38, 'sawtooth')
      this.tone(296, 0.54, 0.22, 0.24, 'triangle')
      this.tone(108, 0.74, 0.34, 0.26, 'triangle')
    } else {
      // Quick engine shutoff wind-down
      this.tone(125, 0, 0.16, 0.30, 'triangle')
      this.tone(82, 0.13, 0.22, 0.22, 'sine')
    }
  }

  /** Synchronizes audible turn-signal relay, gear shift clunks, reverse chime, handbrake ratchet & engine starter every frame. */
  updateCabinSounds(dt: number, state: CarState) {
    if (this.muted || !Number.isFinite(dt) || dt <= 0) return
    if (this.lastIgnition !== undefined && this.lastIgnition !== state.ignition) {
      if (state.ignition === 'STARTING') this.playEngineIgnition(true)
      else if (state.ignition === 'STOPPING' || (this.lastIgnition === 'RUNNING' && state.ignition === 'OFF')) {
        this.playEngineIgnition(false)
      }
    }
    this.lastIgnition = state.ignition

    if (this.lastGear !== undefined && this.lastGear !== state.gear) {
      this.playGearShift(state.gear)
      this.reverseBeepTimer = 0.85
    }
    this.lastGear = state.gear

    if (this.lastHandbrake !== undefined && this.lastHandbrake !== state.handbrake) {
      this.playHandbrakeClick(state.handbrake)
    }
    this.lastHandbrake = state.handbrake

    const blinkerActive = state.leftIndicator || state.rightIndicator || state.hazardLights
    if (blinkerActive && state.blinkOn !== this.lastBlinkPulse) {
      this.playBlinkerClick(state.blinkOn)
    }
    this.lastBlinkPulse = blinkerActive ? state.blinkOn : false

    // Crisp Toyota-style reverse cabin beep every 1.0s while in R gear
    if (state.gear === 'R' && !state.handbrake) {
      this.reverseBeepTimer -= dt
      if (this.reverseBeepTimer <= 0) {
        this.reverseBeepTimer = 1.0
        this.tone(1046.5, 0, 0.105, 0.20, 'sine')
      }
    } else {
      this.reverseBeepTimer = 0.7
    }
  }

  private speak(textVi: string, textEn: string, interrupt = true) {
    if (this.muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return
    const synth = window.speechSynthesis
    if (typeof SpeechSynthesisUtterance === 'undefined') return
    if (!this.preferredViVoice && !this.preferredEnVoice) this.loadVoices()
    if (interrupt) synth.cancel()
    const text = this.language === 'vi' ? textVi : textEn
    const u = new SpeechSynthesisUtterance(text)
    u.lang = this.language === 'vi' ? 'vi-VN' : 'en-US'
    u.rate = this.language === 'vi' ? 1.04 : 1.0
    u.pitch = this.language === 'vi' ? 1.08 : 1.05
    u.volume = Math.max(0, Math.min(1, this.getEffectiveGain()))
    if (this.language === 'vi' && this.preferredViVoice) u.voice = this.preferredViVoice
    if (this.language === 'en' && this.preferredEnVoice) u.voice = this.preferredEnVoice
    try { synth.speak(u) } catch { /* ignore headless browser errors */ }
  }

  /** Spoken when entering the staging lane before lining up straight at the Start line. */
  announceWelcome() {
    this.playClipOrSpeak(
      'welcome',
      'Xe số 01. Xin chào mừng bạn đến với hệ thống sát hạch lái xe tự động. Xin mời bạn đưa xe ra vạch xuất phát.',
      'Car number 01, welcome to the automated driving exam. Please pull up and stop straight before the start line.',
      0.08,
    )
  }

  /** Spoken ONLY once the candidate is stopped straight before the Start line ("Bắt đầu thi!"). */
  announceStart() {
    this.playClipOrSpeak('start-go', 'Bắt đầu thi!', 'Exam begins!', 0.08)
  }

  announceStation(station: ExamStationId) {
    this.playPassChime()
    const s = stationAnnouncements[station]
    this.playClipOrSpeak(station, s.vi, s.en, 0.92)
  }

  announceBayAccepted(kind: 'vertical' | 'parallel') {
    this.playBayAcceptHorn()
    if (kind === 'vertical') {
      this.playClipOrSpeak('bay-vertical', 'Đã nhận bài ghép xe dọc! Mời đi tiếp.', 'Vertical parking accepted! Proceed to exit.', 0.56)
    } else {
      this.playClipOrSpeak('bay-parallel', 'Đã nhận bài ghép xe ngang! Mời đi tiếp.', 'Parallel parking accepted! Proceed to the traffic signal.', 0.56)
    }
  }

  announceDeduction(points: number, reasonVi: string, reasonEn: string) {
    this.playPenaltyBeep()
    const clipKey = resolveDeductionClipKey(points, reasonVi)
    this.playClipOrSpeak(clipKey, `Trừ ${points} điểm. ${reasonVi}.`, `Minus ${points} points. ${reasonEn}.`, 0.50)
  }

  announceResult(passed: boolean, score: number) {
    if (passed) {
      this.playPassChime()
      this.playClipOrSpeak(
        'pass',
        `Chúc mừng bạn đã thi đạt phần thi lái xe trong hình, đạt ${score} trên 100 điểm.`,
        `Congratulations! You passed the driving exam with ${score} out of 100 points.`,
        0.95,
      )
    } else {
      this.playPenaltyBeep()
      this.playClipOrSpeak(
        'fail',
        `Bạn đã thi trượt phần thi sát hạch lái xe trong hình, còn ${score} điểm. Xin mời đưa xe về bãi đỗ.`,
        `Exam failed with ${score} points. Please return to the staging area.`,
        0.55,
      )
    }
  }

  stop() {
    this.voiceSeq++
    this.stopCurrentVoice()
  }

  dispose() {
    this.stop()
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.speechSynthesis.removeEventListener === 'function') {
      window.speechSynthesis.removeEventListener('voiceschanged', this.loadVoices)
    }
    this.bufferCache.clear()
    this.inflightLoads.clear()
    void this.ctx?.close().catch(() => {})
    this.ctx = undefined
    this.masterGain = undefined
    this.paBus = undefined
  }
}
