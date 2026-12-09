export const radioTracks = [
  { id: 'sincerely', title: 'Sincerely' },
  { id: 'chill-wave', title: 'Chill Wave' },
  { id: 'clear-air', title: 'Clear Air' },
] as const

export type RadioTrack = typeof radioTracks[number]['id']

/** Opt-in radio. Only the current track is loaded, with a quiet engine-aware mix. */
export class CabinRadio {
  private readonly audio = new Audio()
  private readonly baseUrl: string
  private requested = false
  private failed = false
  private playback = 0
  private loadedTrack?: RadioTrack
  track: RadioTrack = radioTracks[0].id

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl
    this.audio.preload = 'none'
    this.audio.volume = .23
    this.audio.addEventListener('error', this.error)
    this.audio.addEventListener('ended', this.advance)
    document.addEventListener('visibilitychange', this.visibility)
  }

  get playing() { return this.requested && !this.audio.paused }
  get unavailable() { return this.failed }

  toggle = () => {
    if (this.requested) this.pause()
    else this.play()
  }

  select = (track: RadioTrack) => {
    if (track === this.track) return
    this.track = track
    this.failed = false
    if (this.requested) this.play()
  }

  private play() {
    this.requested = true
    const id = ++this.playback
    if (this.loadedTrack !== this.track || this.failed) {
      this.audio.src = this.baseUrl + 'audio/radio/' + this.track + '.mp3'
      this.loadedTrack = this.track
    }
    this.failed = false
    void this.audio.play().catch(reason => {
      if (this.playback === id && this.requested && reason?.name !== 'AbortError') this.error()
    })
  }

  private advance = () => {
    if (!this.requested) return
    const index = radioTracks.findIndex(track => track.id === this.track)
    this.select(radioTracks[(index + 1) % radioTracks.length]!.id)
  }

  update(delta: number, engineLoad: number) {
    if (!this.requested) return
    const target = .23 - .12 * engineLoad
    const next = this.audio.volume + (target - this.audio.volume) * (1 - Math.exp(-3 * Math.min(delta, .1)))
    if (Math.abs(next - this.audio.volume) > .002) this.audio.volume = next
  }

  private pause() {
    this.requested = false
    this.playback++
    this.audio.pause()
  }
  private error = () => {
    if (!this.requested) return
    this.failed = true
    this.loadedTrack = undefined
    this.pause()
  }
  private visibility = () => { if (document.hidden) this.pause() }

  dispose() {
    this.pause()
    this.audio.removeEventListener('error', this.error)
    this.audio.removeEventListener('ended', this.advance)
    this.audio.removeAttribute('src')
    this.audio.load()
    document.removeEventListener('visibilitychange', this.visibility)
  }
}
