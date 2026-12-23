import type { ExamStationId } from '../world/ExamCourseData.ts'
import type { Language } from '../ui/i18n.ts'

export interface ExamVoiceOutput {
  muted: boolean
  setLanguage(lang: Language): void
  unlock(): void
  playPassChime(): void
  playPenaltyBeep(): void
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
