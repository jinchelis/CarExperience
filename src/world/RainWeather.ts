import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, LineBasicMaterial, LineSegments, MathUtils, type Camera, type MeshStandardMaterial } from 'three'

/** Render-only rain and wet asphalt. The driving surface still uses its authored collider. */
export class RainWeather {
  enabled = false
  amount = 0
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

  private readonly road: MeshStandardMaterial

  constructor(road: MeshStandardMaterial) {
    this.road = road
    this.dryColor = road.color.clone()
    this.dryRoughness = road.roughness
    this.mesh.name = 'Camera-relative rain'
    this.mesh.visible = false
    this.mesh.frustumCulled = false
  }

  get wipersRequested() { return this.enabled && this.amount >= .35 }

  update(delta: number, camera: Camera, cockpit: boolean) {
    const previous = this.amount
    const dt = MathUtils.clamp(delta, 0, .1)
    this.amount = MathUtils.clamp(this.amount + dt * (this.enabled ? .85 : -.48), 0, 1)
    const t = MathUtils.smoothstep(this.amount, 0, 1)
    if (this.amount !== previous) {
      this.road.color.copy(this.dryColor).lerp(this.wetColor, t)
      this.road.roughness = MathUtils.lerp(this.dryRoughness, .37, t)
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
