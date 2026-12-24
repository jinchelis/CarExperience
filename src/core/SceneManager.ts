import { Color, Fog, CubeCamera, DirectionalLight, HalfFloatType, Group, HemisphereLight, MathUtils, Mesh, MeshStandardMaterial, PlaneGeometry, PMREMGenerator, Scene, Texture, Vector3, WebGLCubeRenderTarget, type WebGLRenderer } from 'three'
import { WorldSky } from '../world/WorldSky'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { GraphicsProfile } from './GraphicsSettings'

export type TimeOfDay = 'day' | 'dusk' | 'night'

const dayFog = new Color(0x88bee0), duskFog = new Color(0x7c6678), nightFog = new Color(0x293e55)
const cloudyFog = new Color(0x9cb0bd), rainFog = new Color(0x778996)
const daySun = new Color(0xfff5e9), duskSun = new Color(0xffb574), nightSun = new Color(0xb2c8ff)
const daySkyLight = new Color(0xc5e3ff), duskSkyLight = new Color(0x9a9cc4), nightSkyLight = new Color(0xa1b9e8)
const dayGroundLight = new Color(0x65774b), duskGroundLight = new Color(0x4b3f47), nightGroundLight = new Color(0x454a55)
const daySunOffset = new Vector3(30, 45, -25)
const duskSunOffset = new Vector3(46, 17, -32)
const nightMoonOffset = new Vector3(-14, 38, 22)
const transitionSeconds = 2.4

export class SceneManager {
  readonly scene = new Scene()
  private sunOffset = daySunOffset.clone()
  private fog = new Fog(0x88bee0, 300, 700)
  readonly vehicle = new Group()
  private environment
  readonly sky = new WorldSky()
  private environmentStrength = .8
  private shadowSpan = 70
  private shadowMapRes = 2048
  timeOfDay: TimeOfDay = 'day'
  duskBlend = 0
  nightBlend = 0
  headlightsRequested = false
  private duskPreview = false
  private rain = 0
  private cloud = 0
  private ground = new Mesh(new PlaneGeometry(1, 1), new MeshStandardMaterial({ color: 0x202227, roughness: 0.9 }))
  private fill = new DirectionalLight(0xe5efff, 1.5)
  private hemisphere = new HemisphereLight(0xf4f6ff, 0x424044, 1)
  private key = new DirectionalLight(0xfff5e9, 3)
  constructor(renderer: WebGLRenderer) {
    this.scene.add(this.sky.mesh)
    this.scene.fog = this.fog
    const generator = new PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    this.environment = generator.fromScene(room, 0.04)
    this.scene.environment = this.environment.texture
    this.scene.environmentIntensity = 0.8
    room.dispose()
    generator.dispose()
    this.vehicle.name = 'Vehicle placement'
    this.ground.rotation.x = -Math.PI / 2
    this.ground.receiveShadow = true
    this.key.castShadow = true
    this.key.shadow.mapSize.set(2048, 2048)
    this.fill.position.set(-3, 2, -4)
    this.scene.add(this.vehicle, this.ground, this.key, this.key.target, this.fill, this.hemisphere)
  }

  /** Backwards-compatible night toggle getter/setter. */
  get isNight() { return this.timeOfDay === 'night' }
  set isNight(value: boolean) { this.timeOfDay = value ? 'night' : 'day' }

  /** Tune shadow map resolution & frustum by mode: Exam Mode uses a crisp 1024px ±25m shadow box (4× less GPU fillrate!). */
  setPerformanceProfile(profile: 'exam' | 'scenic') {
    const res = profile === 'exam' ? 1024 : 2048
    const half = profile === 'exam' ? 25 : 35
    this.shadowMapRes = res
    this.shadowSpan = half * 2
    if (this.key.shadow.mapSize.x !== res) {
      this.key.shadow.mapSize.set(res, res)
      this.key.shadow.map?.dispose()
      this.key.shadow.map = null
    }
    const cam = this.key.shadow.camera
    cam.left = cam.bottom = -half
    cam.right = cam.top = half
    cam.far = profile === 'exam' ? 105 : 130
    cam.updateProjectionMatrix()
  }

  /** Applies the active 3-tier GraphicsProfile (shadows, environment reflections, fill light). */
  applyGraphicsProfile(profile: GraphicsProfile) {
    this.key.castShadow = profile.shadows
    if (!profile.shadows && this.key.shadow.map) {
      this.key.shadow.map.dispose()
      this.key.shadow.map = null
    }
    this.fill.visible = !profile.simplifyMaterials
    this.scene.environment = profile.simplifyMaterials ? null : this.environment.texture
    // Compensate slightly with hemisphere brightness when environment map is disabled on Ultra-Low so paint & lines stay bright and readable!
    this.applyLighting()
    if (profile.simplifyMaterials) {
      this.hemisphere.intensity *= 1.25
    }
  }

  fit(size: Vector3) {
    const span = Math.max(size.x, size.y, size.z)
    this.ground.scale.setScalar(span * 200)
    this.ground.visible = false
    this.applyLighting()
    this.key.position.copy(this.sunOffset)
    const half = this.shadowSpan / 2
    const camera = this.key.shadow.camera
    camera.left = camera.bottom = -half
    camera.right = camera.top = half
    camera.near = .1
    camera.far = this.shadowMapRes <= 1024 ? 105 : 130
    camera.updateProjectionMatrix()
    this.key.shadow.normalBias = span * 0.001
  }
  /** One 128px local probe at load: sky, facades and greenery reflected in the hero car. */
  captureEnvironment(renderer: WebGLRenderer, position: Vector3) {
    const cube = new WebGLCubeRenderTarget(128, { type: HalfFloatType })
    const camera = new CubeCamera(.2, 350, cube)
    camera.position.copy(position); camera.position.y += 1.6
    const visible = this.vehicle.visible
    const generator = new PMREMGenerator(renderer)
    try {
      this.vehicle.visible = false; camera.update(renderer, this.scene)
      const next = generator.fromCubemap(cube.texture)
      this.environment.dispose(); this.environment = next
      this.scene.environment = next.texture
      this.environmentStrength = 1
      this.applyLighting()
    } finally { this.vehicle.visible = visible; cube.dispose(); generator.dispose() }
  }
  update(position: Vector3, overviewDistance = 0, delta = 0, rain = 0, cloud = 0) {
    const targetDusk = this.timeOfDay === 'dusk' ? 1 : 0
    const targetNight = this.timeOfDay === 'night' ? 1 : 0
    const lightingChanged = this.duskBlend !== targetDusk || this.nightBlend !== targetNight || this.rain !== rain || this.cloud !== cloud
    this.rain = rain
    this.cloud = cloud
    const step = MathUtils.clamp(delta, 0, .1) / transitionSeconds
    if (this.duskBlend !== targetDusk) {
      this.duskBlend = targetDusk > this.duskBlend ? Math.min(1, this.duskBlend + step) : Math.max(0, this.duskBlend - step)
    }
    if (this.nightBlend !== targetNight) {
      this.nightBlend = targetNight > this.nightBlend ? Math.min(1, this.nightBlend + step) : Math.max(0, this.nightBlend - step)
    }
    // Hysteresis for automatic headlights: ON at >= 0.50 darkness, OFF at <= 0.35
    const darkness = Math.min(1, this.nightBlend + this.duskBlend * .65 + this.cloud * .08 + this.rain * .14)
    if (darkness >= .50) this.headlightsRequested = true
    else if (darkness <= .35) this.headlightsRequested = false

    if (lightingChanged) this.applyLighting()
    // Keep the diorama visible when the overview backs beyond the normal horizon haze.
    const hazeFactor = 1 - Math.max(this.cloud * .14, this.rain * .32)
    const baseNear = MathUtils.lerp(MathUtils.lerp(300, 210, this.duskBlend), 145, this.nightBlend)
    this.fog.near = Math.max(baseNear * hazeFactor, overviewDistance + 100)
    this.fog.far = this.fog.near + MathUtils.lerp(MathUtils.lerp(400, 340, this.duskBlend), 300, this.nightBlend)
    // Keep the useful shadow budget near the car, aligned to shadow texels.
    const texel = this.shadowSpan / this.shadowMapRes
    this.key.target.position.set(Math.round(position.x / texel) * texel, position.y, Math.round(position.z / texel) * texel)
    this.key.position.copy(this.key.target.position).add(this.sunOffset)
  }
  /** Keep the development beam comparison independent of automatic headlights. */
  previewDusk(enabled: boolean) {
    this.duskPreview = enabled
    this.applyLighting()
  }
  private blendColor(target: Color, day: Color, dusk: Color, night: Color, wDay: number, wDusk: number, wNight: number) {
    target.setRGB(
      day.r * wDay + dusk.r * wDusk + night.r * wNight,
      day.g * wDay + dusk.g * wDusk + night.g * wNight,
      day.b * wDay + dusk.b * wDusk + night.b * wNight,
    )
  }
  private applyLighting() {
    const duskT = this.duskPreview ? 0 : MathUtils.smoothstep(this.duskBlend, 0, 1)
    const nightT = this.duskPreview ? 0 : MathUtils.smoothstep(this.nightBlend, 0, 1)
    const dayRaw = Math.max(0, 1 - duskT - nightT)
    const total = Math.max(.0001, dayRaw + duskT + nightT)
    const wDay = dayRaw / total, wDusk = duskT / total, wNight = nightT / total

    this.blendColor(this.key.color, daySun, duskSun, nightSun, wDay, wDusk, wNight)
    this.blendColor(this.hemisphere.color, daySkyLight, duskSkyLight, nightSkyLight, wDay, wDusk, wNight)
    this.blendColor(this.hemisphere.groundColor, dayGroundLight, duskGroundLight, nightGroundLight, wDay, wDusk, wNight)
    this.blendColor(this.fog.color, dayFog, duskFog, nightFog, wDay, wDusk, wNight)
    this.sunOffset.set(
      daySunOffset.x * wDay + duskSunOffset.x * wDusk + nightMoonOffset.x * wNight,
      daySunOffset.y * wDay + duskSunOffset.y * wDusk + nightMoonOffset.y * wNight,
      daySunOffset.z * wDay + duskSunOffset.z * wDusk + nightMoonOffset.z * wNight,
    )

    this.key.intensity = this.duskPreview ? .25 : (2.5 * wDay + 1.28 * wDusk + .48 * wNight)
    this.fill.intensity = this.duskPreview ? .10 : (.45 * wDay + .30 * wDusk + .20 * wNight)
    this.hemisphere.intensity = this.duskPreview ? .18 : (1.35 * wDay + .84 * wDusk + .58 * wNight)
    this.scene.environmentIntensity = this.duskPreview ? .12 : this.environmentStrength * (1 * wDay + .56 * wDusk + .26 * wNight)

    if (this.duskPreview) this.fog.color.set(0x111824)
    if (!this.duskPreview) {
      const cloudAtten = 1 - this.cloud * .24
      const rainAtten = 1 - this.rain * .24
      this.key.intensity *= cloudAtten * rainAtten
      this.hemisphere.intensity *= 1 - this.cloud * .06 - this.rain * .08
      this.fog.color.lerp(cloudyFog, this.cloud * wDay * .45)
      this.fog.color.lerp(rainFog, this.rain * (1 - wNight) * .62)
    }
    this.sky.update(nightT, this.rain, this.duskPreview, duskT, this.cloud)
  }
  dispose() {
    this.sky.dispose()
    this.scene.traverse(node => {
      if (node instanceof Mesh) {
        node.geometry.dispose()
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
          for (const value of Object.values(material)) {
            if (value instanceof Texture) value.dispose()
          }
          material.dispose()
        }
      }
    })
    this.key.shadow.map?.dispose()
    this.environment.dispose()
  }
}
