import { Color, Fog, CubeCamera, DirectionalLight, HalfFloatType, Group, HemisphereLight, MathUtils, Mesh, MeshStandardMaterial, PlaneGeometry, PMREMGenerator, Scene, Texture, Vector3, WebGLCubeRenderTarget, type WebGLRenderer } from 'three'
import { WorldSky } from '../world/WorldSky'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
const dayFog = new Color(0x88bee0), nightFog = new Color(0x293e55)
const rainFog = new Color(0x778996)
const daySun = new Color(0xfff5e9), nightSun = new Color(0xb2c8ff)
const daySkyLight = new Color(0xc5e3ff), nightSkyLight = new Color(0xa1b9e8)
const dayGroundLight = new Color(0x65774b), nightGroundLight = new Color(0x454a55)
const transitionSeconds = 2.4

export class SceneManager {
  readonly scene = new Scene()
  private sunOffset = new Vector3(30,45,-25)
  private fog = new Fog(0x88bee0, 300, 700)
  readonly vehicle = new Group()
  private environment
  readonly sky = new WorldSky()
  private environmentStrength = .8
  isNight = false
  nightBlend = 0
  headlightsRequested = false
  private duskPreview = false
  private rain = 0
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
  fit(size: Vector3) {
    const span = Math.max(size.x, size.y, size.z)
    this.ground.scale.setScalar(span * 200)
    this.ground.visible = false
    this.applyLighting()
    this.key.position.copy(this.sunOffset)
    const camera = this.key.shadow.camera
    camera.left = camera.bottom = -35
    camera.right = camera.top = 35
    camera.near = .1
    camera.far = 130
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
  update(position: Vector3, overviewDistance = 0, delta = 0, rain = 0) {
    const target = Number(this.isNight)
    const lightingChanged = this.nightBlend !== target || this.rain !== rain
    this.rain = rain
    if (this.nightBlend !== target) {
      const step = MathUtils.clamp(delta, 0, .1) / transitionSeconds
      this.nightBlend = this.isNight ? Math.min(1, this.nightBlend + step) : Math.max(0, this.nightBlend - step)
      if (this.nightBlend >= .55) this.headlightsRequested = true
      else if (this.nightBlend <= .40) this.headlightsRequested = false
    }
    if (lightingChanged) this.applyLighting()
    // Keep the diorama visible when the overview backs beyond the normal horizon haze.
    this.fog.near = Math.max(MathUtils.lerp(300, 145, this.nightBlend) * (1 - rain * .32), overviewDistance + 100)
    this.fog.far = this.fog.near + MathUtils.lerp(400, 300, this.nightBlend)
    // Keep the useful shadow budget near the car, aligned to shadow texels.
    const texel = 70 / 2048
    this.key.target.position.set(Math.round(position.x/texel)*texel,position.y,Math.round(position.z/texel)*texel)
    this.key.position.copy(this.key.target.position).add(this.sunOffset)
  }
  /** Keep the development beam comparison independent of automatic headlights. */
  previewDusk(enabled: boolean) {
    this.duskPreview = enabled
    this.applyLighting()
  }
  private applyLighting() {
    const t = this.duskPreview ? 0 : MathUtils.smoothstep(this.nightBlend, 0, 1)
    this.key.color.copy(daySun).lerp(nightSun, t)
    this.hemisphere.color.copy(daySkyLight).lerp(nightSkyLight, t)
    this.hemisphere.groundColor.copy(dayGroundLight).lerp(nightGroundLight, t)
    this.key.intensity = this.duskPreview ? .25 : MathUtils.lerp(2.5, .48, t)
    this.fill.intensity = this.duskPreview ? .10 : MathUtils.lerp(.45, .20, t)
    this.hemisphere.intensity = this.duskPreview ? .18 : MathUtils.lerp(1.35, .58, t)
    this.scene.environmentIntensity = this.duskPreview ? .12 : this.environmentStrength * MathUtils.lerp(1, .26, t)
    this.fog.color.copy(dayFog).lerp(nightFog, t)
    if (this.duskPreview) this.fog.color.set(0x111824)
    if (!this.duskPreview) {
      this.key.intensity *= 1 - this.rain * .42
      this.hemisphere.intensity *= 1 - this.rain * .1
      this.fog.color.lerp(rainFog, this.rain * (1 - t) * .66)
    }
    this.sky.update(t, this.rain, this.duskPreview)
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


