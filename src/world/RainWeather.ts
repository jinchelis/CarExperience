import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, LineBasicMaterial, LineSegments, MathUtils, type Camera, type MeshStandardMaterial } from 'three'

export type WeatherCondition = 'sunny' | 'cloudy' | 'rain'

const autoSequence: readonly { condition: WeatherCondition; duration: number }[] = [
  { condition: 'sunny', duration: 30 },
  { condition: 'cloudy', duration: 22 },
  { condition: 'rain', duration: 26 },
  { condition: 'cloudy', duration: 18 },
]

/** Render-only weather (sunny / cloudy / rain + auto cycle) and wet asphalt. The driving surface still uses its authored collider. */
export class RainWeather {
  condition: WeatherCondition = 'sunny'
  autoWeather = false
  /** Rain intensity 0..1 */
  amount = 0
  /** Cloud cover 0..1 */
  cloudAmount = 0
  private _wipersRequested = false
  private autoIndex = 0
  private autoTimer = 0
  private readonly drops = Array.from({ length: 900 }, (_, i) => ({
    x: (i * .61803398875 % 1 - .5) * 82,
    y: i * .754877666 % 1 * 48,
    z: (i * .569840291 % 1 - .5) * 82,
    speed: 18 + i % 11,
  }))
  private readonly position = new BufferAttribute(new Float32Array(this.drops.length * 6), 3).setUsage(DynamicDrawUsage)
  private readonly geometry = new BufferGeometry().setAttribute('position', this.position)
  private readonly material = new LineBasicMaterial({ color: 0xcbdbea, transparent: true, depthWrite: false, opacity: 0 })
  readonly mesh = new LineSegments(this.geometry, this.material)
  private readonly dryColor: Color
  private readonly wetColor = new Color(0x27343d)
  private readonly dryRoughness: number
  private readonly dryMetalness: number

  private readonly road: MeshStandardMaterial

  constructor(road: MeshStandardMaterial) {
    this.road = road
    this.dryColor = road.color.clone()
    this.dryRoughness = road.roughness
    this.dryMetalness = road.metalness
    this.mesh.name = 'Camera-relative rain'
    this.mesh.visible = false
    this.mesh.frustumCulled = false
  }

  /** Backwards-compatible rain toggle getter/setter. */
  get enabled() { return this.condition === 'rain' }
  set enabled(value: boolean) {
    this.setCondition(value ? 'rain' : 'sunny')
  }

  setCondition(condition: WeatherCondition, manual = true) {
    this.condition = condition
    if (manual) this.autoWeather = false
  }

  setAutoWeather(active: boolean) {
    this.autoWeather = active
    if (active) {
      const idx = autoSequence.findIndex(step => step.condition === this.condition)
      this.autoIndex = idx >= 0 ? idx : 0
      this.autoTimer = 0
    }
  }

  /** Hysteresis prevents rapid wiper toggling near rain thresholds. */
  get wipersRequested() { return this._wipersRequested }

  update(delta: number, camera: Camera, cockpit: boolean) {
    const dt = MathUtils.clamp(delta, 0, .1)
    if (this.autoWeather) {
      this.autoTimer += dt
      const current = autoSequence[this.autoIndex]!
      if (this.autoTimer >= current.duration) {
        this.autoTimer -= current.duration
        this.autoIndex = (this.autoIndex + 1) % autoSequence.length
        this.condition = autoSequence[this.autoIndex]!.condition
      }
    }

    const previousRain = this.amount
    const rainTarget = this.condition === 'rain' ? 1 : 0
    const rainRate = rainTarget > this.amount ? .85 : -.48
    this.amount = rainTarget === this.amount ? this.amount : MathUtils.clamp(this.amount + dt * rainRate, 0, 1)

    const cloudTarget = this.condition === 'rain' ? 1 : this.condition === 'cloudy' ? .82 : 0
    const cloudStep = dt * .48
    if (this.cloudAmount < cloudTarget) this.cloudAmount = Math.min(cloudTarget, this.cloudAmount + cloudStep)
    else if (this.cloudAmount > cloudTarget) this.cloudAmount = Math.max(cloudTarget, this.cloudAmount - cloudStep)

    // Hysteresis for auto wipers: activate at >= 0.35, deactivate at <= 0.15
    if (this.amount >= .35) this._wipersRequested = true
    else if (this.amount <= .15) this._wipersRequested = false

    const t = MathUtils.smoothstep(this.amount, 0, 1)
    if (this.amount !== previousRain) {
      this.road.color.copy(this.dryColor).lerp(this.wetColor, t)
      this.road.roughness = MathUtils.lerp(this.dryRoughness, .37, t)
      this.road.metalness = MathUtils.lerp(this.dryMetalness, .11, t)
    }
    this.mesh.visible = t > .002
    if (!this.mesh.visible) return
    this.mesh.position.set(camera.position.x, camera.position.y - 31, camera.position.z)
    this.material.opacity = t * (cockpit ? .42 : .58)
    const spread = cockpit ? .68 : 1
    for (const [i, drop] of this.drops.entries()) {
      drop.y = (drop.y - drop.speed * dt + 48) % 48
      drop.x = (drop.x - dt * 2 + 123) % 82 - 41
      this.position.setXYZ(i * 2, drop.x * spread, drop.y, drop.z * spread)
      this.position.setXYZ(i * 2 + 1, drop.x * spread + .13, drop.y + .74, drop.z * spread + .045)
    }
    this.position.needsUpdate = true
  }

  dispose() {
    this.mesh.removeFromParent()
    this.geometry.dispose()
    this.material.dispose()
  }
}
