export type HeadlightMode = 'AUTO' | 'ON' | 'OFF'
export type WiperMode = 'OFF' | 'LOW' | 'HIGH'
export type WiperControl = WiperMode | 'AUTO'
export type IndicatorSide = 'left' | 'right'
export type IgnitionState = 'OFF' | 'STARTING' | 'RUNNING' | 'STOPPING'
export type TransmissionMode = 'B1' | 'B2'
export type GearPosition = 'P' | 'R' | 'N' | 'D' | '1' | '2'
export interface EngineOptions { idleRpm: number; maxRpm: number; startDuration: number; stopDuration: number }

/** Sole authority for ignition, engine and stationary simulation. No DOM dependencies. */
export class CarState {
  ignition: IgnitionState = 'OFF'
  rpm = 0
  throttle = 0
  speed = 0
  driving = false
  drivingRpm = 800
  engineLoad = 0
  brake = 0
  driveDemand = 0
  steeringInput = 0
  steering = 0
  direction: 'FORWARD' | 'REVERSE' = 'FORWARD'
  /** Driving-school training controls (inactive in SLS scenic mode). */
  trainingMode = false
  transmission: TransmissionMode = 'B1'
  gear: GearPosition = 'D'
  handbrake = false
  /** Virtual clutch pedal in manual (Hạng B) mode: 0 = fully released (engaged), 1 = fully pressed (disengaged). */
  clutch = 0
  /** Incremented whenever the manual engine stalls (stopping without clutch or dumping clutch to 0% on hill). */
  stallCount = 0
  /** Hold steering angle when keys are released (essential for bay parking without a physical wheel). */
  steeringHoldMode = false
  /** Soft exam-ground speed limit in km/h (0 = unlimited; auto-lifts to 32 km/h in Bài 9). */
  speedLimitKmh = 15
  /** Immediately stalls the engine (manual transmission realistic stall -> -5 pts in ExamScoring). */
  stallEngine() {
    if (this.ignition !== 'RUNNING') return
    this.ignition = 'OFF'
    this.rpm = 0
    this.drivingRpm = 0
    this.throttle = 0
    this.engineLoad = 0
    this.stallCount++
  }
  /** Set gear safely; updates direction automatically. */
  setGear(next: GearPosition) {
    this.gear = next
    if (next === 'R') this.direction = 'REVERSE'
    else if (next === 'D' || next === '1' || next === '2') this.direction = 'FORWARD'
  }
  /** Switch between B1 (Auto P/R/N/D) and B2 (Manual R/N/1/2) while keeping current gear valid. */
  setTransmission(mode: TransmissionMode) {
    this.transmission = mode
    if (mode === 'B2') {
      if (this.gear === 'D') this.setGear('1')
      else if (this.gear === 'P') this.setGear('N')
    } else {
      if (this.gear === '1' || this.gear === '2') this.setGear('D')
      this.clutch = 0
    }
  }
  toggleHandbrake = () => { this.handbrake = !this.handbrake }
  headlightMode: HeadlightMode = 'AUTO'
  private environmentHeadlights = false
  private manualIndicator?: IndicatorSide
  private cruiseIndicator?: IndicatorSide
  hazardLights = false
  readonly hood = { targetOpen: false, openness: 0 }
  readonly trunk = { targetOpen: false, openness: 0 }
  toggleHood = () => { this.hood.targetOpen = !this.hood.targetOpen }
  toggleTrunk = () => { this.trunk.targetOpen = !this.trunk.targetOpen }
  cycleIndicators = () => this.toggleIndicator(this.manualIndicator ? 'right' : 'left')
  readonly leftDoor = { targetOpen: false, openness: 0 }
  readonly rightDoor = { targetOpen: false, openness: 0 }
  toggleDoor = (side: 'left' | 'right') => { const door = side === 'left' ? this.leftDoor : this.rightDoor; door.targetOpen = !door.targetOpen }
  brakeLights = false
  reverseLights = false
  wiperControl: WiperControl = 'AUTO'
  private environmentWipers: WiperMode = 'OFF'
  get wiperMode() { return this.wiperControl === 'AUTO' ? this.environmentWipers : this.wiperControl }
  setEnvironmentWipers(requested: WiperMode) { this.environmentWipers = requested }
  /** Half cycle in seconds: 80 flashes/minute at the default value. */
  blinkInterval = 0.375
  private blinkElapsed = 0
  private get indicator() { return this.hazardLights ? undefined : this.manualIndicator ?? this.cruiseIndicator }
  get leftIndicator() { return this.indicator === 'left' }
  get rightIndicator() { return this.indicator === 'right' }
  get blinkOn() { return (this.leftIndicator || this.rightIndicator || this.hazardLights) && this.blinkElapsed < this.blinkInterval }
  get headlights() { return this.headlightMode === 'AUTO' ? this.environmentHeadlights : this.headlightMode === 'ON' }
  setEnvironmentHeadlights(requested: boolean) { this.environmentHeadlights = requested }
  toggleHeadlights = () => {
    if (this.trainingMode) return
    this.headlightMode = this.headlights ? 'OFF' : 'ON'
  }
  toggleIndicator = (side: IndicatorSide) => {
    const active = !this.hazardLights && this.manualIndicator === side
    this.hazardLights = false
    this.manualIndicator = active ? undefined : side
    this.blinkElapsed = 0
  }
  get manualIndicatorSide(): IndicatorSide | undefined {
    return this.hazardLights ? undefined : this.manualIndicator
  }
  clearManualIndicator = () => {
    if (this.manualIndicator !== undefined) {
      this.manualIndicator = undefined
      this.blinkElapsed = 0
    }
  }
  toggleHazards = () => { this.hazardLights = !this.hazardLights; this.manualIndicator = undefined; this.blinkElapsed = 0 }
  setCruiseIndicator(side?: IndicatorSide) {
    const previous = this.indicator
    this.cruiseIndicator = side
    if (previous !== this.indicator) this.blinkElapsed = 0
  }
  cycleWipers = () => {
    if (this.trainingMode) return
    this.wiperControl = this.wiperMode === 'OFF' ? 'LOW' : this.wiperMode === 'LOW' ? 'HIGH' : 'OFF'
  }
  readonly options: EngineOptions
  private elapsed = 0
  private stopRpm = 0
  constructor(options: Partial<EngineOptions> = {}) {
    this.options = { idleRpm: 800, maxRpm: 6500, startDuration: 1.5, stopDuration: 1.1, ...options }
    const o = this.options
    if (![o.idleRpm, o.maxRpm, o.startDuration, o.stopDuration].every(Number.isFinite) || o.idleRpm <= 0 || o.maxRpm < o.idleRpm + 500 || o.startDuration <= 0 || o.stopDuration <= 0) throw Error('Invalid engine options')
  }
  get engineRunning() { return this.ignition === 'RUNNING' }
  get dashboardPower() {
    if (this.ignition === 'OFF') return 0
    if (this.ignition === 'STOPPING') return Math.max(0, 1 - this.elapsed / this.options.stopDuration)
    return Math.min(1, this.elapsed / 0.25)
  }
  /** Shared action for keyboard and a future verified physical button hotspot. */
  toggleEngine = () => {
    if (this.ignition === 'STARTING' || this.ignition === 'STOPPING') return
    this.elapsed = 0
    this.throttle = 0
    if (this.ignition === 'OFF') this.ignition = 'STARTING'
    else { this.stopRpm = this.rpm; this.ignition = 'STOPPING' }
  }
  setThrottle(value: number) { this.throttle = this.engineRunning && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0 }
  update(delta: number) {
    if (!Number.isFinite(delta) || delta <= 0) return
    if (!Number.isFinite(this.blinkInterval) || this.blinkInterval <= 0) this.blinkInterval = 0.375
    this.blinkElapsed = this.leftIndicator || this.rightIndicator || this.hazardLights ? (this.blinkElapsed + delta) % (2 * this.blinkInterval) : 0
    if (Math.abs(this.blinkElapsed - this.blinkInterval) < 1e-9) this.blinkElapsed = this.blinkInterval
    if (2 * this.blinkInterval - this.blinkElapsed < 1e-9) this.blinkElapsed = 0
    // Consume time in bounded steps, retaining transition remainder after a frame stall.
    let remaining = delta
    while (remaining > 1e-9) {
      const dt = Math.min(remaining, 1 / 60)
      remaining -= dt
      this.elapsed += dt
      const o = this.options
      switch (this.ignition) {
        case 'OFF': this.rpm = 0; this.throttle = 0; break
        case 'STARTING': {
          this.throttle = 0
          const t = Math.min(1, this.elapsed / o.startDuration)
          // Crank briefly, flare, then settle continuously to idle.
          this.rpm = t < 0.2 ? 220 * t / 0.2 : t < 0.5 ? 220 + (o.idleRpm + 500 - 220) * (t - 0.2) / 0.3 : o.idleRpm + 500 * (1 - (t - 0.5) / 0.5) ** 2
          if (t === 1) { this.ignition = 'RUNNING'; this.rpm = o.idleRpm }
          break
        }
        case 'RUNNING': {
          const target = this.driving ? this.drivingRpm : o.idleRpm + this.throttle * (o.maxRpm - o.idleRpm)
          this.rpm += (target - this.rpm) * (1 - Math.exp(-(this.throttle ? 2.5 : 1.8) * dt))
          break
        }
        case 'STOPPING': {
          this.throttle = 0
          const t = Math.min(1, this.elapsed / o.stopDuration)
          this.rpm = this.stopRpm * (1 - t) ** 2
          if (t === 1) { this.ignition = 'OFF'; this.rpm = 0 }
        }
      }
    }
  }
}
