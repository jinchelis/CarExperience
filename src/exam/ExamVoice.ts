import type { CarState, GearPosition } from '../car/CarState.ts'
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
  announceStart(): void
  announceStation(station: ExamStationId): void
  announceBayAccepted(kind: 'vertical' | 'parallel'): void
  announceDeduction(points: number, reasonVi: string, reasonEn: string): void
  announceResult(passed: boolean, score: number): void
  stop(): void
}

const stationAnnouncements: Record<ExamStationId, { vi: string; en: string }> = {
  start: {
    vi: 'Xin mời xe số 01 vào vị trí xuất phát. Bắt đầu thi!',
    en: 'Car number 01, proceed to the start line. Exam begins!',
  },
  pedestrian: {
    vi: 'Bài thi tiếp theo: Bài thi dừng xe nhường đường cho người đi bộ.',
    en: 'Next station: Stop and yield for pedestrians.',
  },
  'hill-start': {
    vi: 'Bài thi tiếp theo: Bài thi dừng xe và khởi hành ngang dốc.',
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
    vi: 'Bài thi tiếp theo: Bài thi tạm dừng ở chỗ có đường sắt chạy qua.',
    en: 'Next station: Railway crossing stop.',
  },
  'speed-change': {
    vi: 'Bài thi tiếp theo: Bài thi thay đổi số trên đường bằng.',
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

/**
 * Authentic Vietnamese chip-car & PA loudspeaker announcer:
 * - Synthesizes the classic Vietnamese "Bính boong" pass bell and "Tút" penalty beep via WebAudio.
 * - Speaks official Vietnamese B1/B2 exam announcements via Web Speech API (picking vi-VN voice).
 * - Safe no-op in Node/headless test environments without WebAudio or SpeechSynthesis.
 */
export class ExamVoice implements ExamVoiceOutput {
  muted = false
  private language: Language
  private ctx?: AudioContext
  private preferredViVoice?: SpeechSynthesisVoice
  private preferredEnVoice?: SpeechSynthesisVoice
  private lastBlinkPulse = false
  private lastGear?: GearPosition
  private lastHandbrake?: boolean
  private reverseBeepTimer = 0

  constructor(language: Language = 'vi') {
    this.language = language
    this.loadVoices()
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', this.loadVoices)
    }
  }

  private loadVoices = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    const voices = window.speechSynthesis.getVoices?.() ?? []
    if (voices.length === 0) return
    // Strongly prefer natural FEMALE Vietnamese voices (HoaiMy, Google Tiếng Việt, Linh, Ngoc, Mai, Thao...)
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
      try { this.ctx = new AudioCtx() } catch { return }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {})
    }
  }

  private getAudioContext(): AudioContext | undefined {
    if (this.muted || typeof window === 'undefined') return undefined
    if (!this.ctx) this.unlock()
    return this.ctx
  }

  private tone(freq: number, startOffset: number, duration: number, gainPeak: number, type: OscillatorType = 'sine') {
    const ctx = this.getAudioContext()
    if (!ctx) return
    const t0 = ctx.currentTime + startOffset
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t0)
    gain.gain.setValueAtTime(0.0001, t0)
    gain.gain.exponentialRampToValueAtTime(gainPeak, t0 + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(t0)
    osc.stop(t0 + duration + 0.02)
  }

  /** Classic Vietnamese chip-car "Bính boong!" two-tone bell chime. */
  playPassChime() {
    if (this.muted) return
    // "Bính" (A5 = 880 Hz + soft octave harmonic) -> "Boong" (E5 = 659.25 Hz)
    this.tone(880, 0, 0.24, 0.16, 'sine')
    this.tone(1760, 0, 0.12, 0.04, 'triangle')
    this.tone(659.25, 0.16, 0.42, 0.18, 'sine')
    this.tone(1318.5, 0.16, 0.18, 0.035, 'triangle')
  }

  /** Crisp Vietnamese chip-car "Tút!" point-deduction alert beep. */
  playPenaltyBeep() {
    if (this.muted) return
    this.tone(440, 0, 0.20, 0.14, 'triangle')
    this.tone(880, 0, 0.18, 0.05, 'sine')
  }

  /** Authentic Vietnamese chip-car Emergency Situation alarm siren ("Ò e ò e..." pulsing alert!). */
  playEmergencySiren() {
    if (this.muted) return
    for (let i = 0; i < 4; i++) {
      const off = i * 0.34
      this.tone(920, off, 0.16, 0.14, 'sawtooth')
      this.tone(660, off + 0.17, 0.16, 0.13, 'sawtooth')
    }
    this.speak('Tình huống nguy hiểm! Dừng xe và bật đèn khẩn cấp ngay!', 'Emergency situation! Stop and activate hazard lights immediately!', true)
  }

  /** Crisp "Tút!" clear tone signaling end of Emergency Stop — candidate may turn off Hazards (H) and drive on! */
  playEmergencyClearBeep() {
    if (this.muted) return
    this.tone(1180, 0, 0.36, 0.16, 'sine')
    this.tone(1770, 0, 0.18, 0.04, 'triangle')
  }

  /** Authentic automotive turn-signal relay click ("tách-tốc") synchronized with blinker flash! */
  playBlinkerClick(high: boolean) {
    if (this.muted) return
    this.tone(high ? 1320 : 940, 0, 0.022, 0.09, 'triangle')
    this.tone(high ? 620 : 460, 0.004, 0.018, 0.05, 'sine')
  }

  /** Mechanical P/R/N/D gear-selector click ("cạch") + classic cabin reverse chime on R! */
  playGearShift(gear: GearPosition) {
    if (this.muted) return
    this.tone(240, 0, 0.045, 0.13, 'triangle')
    this.tone(680, 0.012, 0.032, 0.08, 'sine')
    if (gear === 'R') {
      this.tone(1046.5, 0.06, 0.11, 0.085, 'sine')
    }
  }

  /** Subtle mechanical handbrake ratchet pull / release click. */
  playHandbrakeClick(engaged: boolean) {
    if (this.muted) return
    if (engaged) {
      this.tone(720, 0, 0.025, 0.07, 'triangle')
      this.tone(880, 0.032, 0.025, 0.07, 'triangle')
      this.tone(1040, 0.064, 0.03, 0.08, 'triangle')
    } else {
      this.tone(540, 0, 0.04, 0.08, 'triangle')
      this.tone(360, 0.025, 0.04, 0.06, 'sine')
    }
  }

  /** Synchronizes audible turn-signal relay, P/R/N/D gear shift clunks, reverse cabin beep & handbrake clicks every frame. */
  updateCabinSounds(dt: number, state: CarState) {
    if (this.muted || !Number.isFinite(dt) || dt <= 0) return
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

    // Subtle Toyota-style reverse cabin beep every 1.05s while in R gear
    if (state.gear === 'R' && !state.handbrake) {
      this.reverseBeepTimer -= dt
      if (this.reverseBeepTimer <= 0) {
        this.reverseBeepTimer = 1.05
        this.tone(1046.5, 0, 0.095, 0.06, 'sine')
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
    u.volume = 0.95
    if (this.language === 'vi' && this.preferredViVoice) u.voice = this.preferredViVoice
    if (this.language === 'en' && this.preferredEnVoice) u.voice = this.preferredEnVoice
    try { synth.speak(u) } catch { /* ignore headless browser errors */ }
  }

  announceStart() {
    this.playPassChime()
    const s = stationAnnouncements.start
    this.speak(s.vi, s.en, true)
  }

  announceStation(station: ExamStationId) {
    this.playPassChime()
    const s = stationAnnouncements[station]
    this.speak(s.vi, s.en, true)
  }

  announceBayAccepted(kind: 'vertical' | 'parallel') {
    this.playPassChime()
    if (kind === 'vertical') {
      this.speak('Đã nhận bài ghép xe dọc! Mời đi tiếp.', 'Vertical parking accepted! Proceed to exit.', true)
    } else {
      this.speak('Đã nhận bài ghép xe ngang! Mời đi tiếp đến đèn tín hiệu.', 'Parallel parking accepted! Proceed to the traffic signal.', true)
    }
  }

  announceDeduction(points: number, reasonVi: string, reasonEn: string) {
    this.playPenaltyBeep()
    this.speak(`Trừ ${points} điểm. ${reasonVi}.`, `Minus ${points} points. ${reasonEn}.`, true)
  }

  announceResult(passed: boolean, score: number) {
    if (passed) {
      this.tone(523.25, 0, 0.16, 0.15, 'sine')
      this.tone(659.25, 0.14, 0.16, 0.16, 'sine')
      this.tone(783.99, 0.28, 0.45, 0.18, 'sine')
      this.speak(
        `Chúc mừng bạn đã thi đạt phần thi lái xe trong hình, đạt ${score} trên 100 điểm. Xin mời cua trái vòng về đậu sát lề phải trước nhà trường.`,
        `Congratulations! You passed the driving exam with ${score} out of 100 points.`,
        true,
      )
    } else {
      this.tone(392, 0, 0.22, 0.15, 'triangle')
      this.tone(311.13, 0.22, 0.42, 0.16, 'triangle')
      this.speak(
        `Bạn đã thi trượt phần thi sát hạch lái xe trong hình, còn ${score} điểm. Xin mời đưa xe về bãi đỗ.`,
        `Exam failed with ${score} points. Please return to the staging area.`,
        true,
      )
    }
  }

  stop() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
  }

  dispose() {
    this.stop()
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.speechSynthesis.removeEventListener === 'function') {
      window.speechSynthesis.removeEventListener('voiceschanged', this.loadVoices)
    }
    void this.ctx?.close().catch(() => {})
    this.ctx = undefined
  }
}
