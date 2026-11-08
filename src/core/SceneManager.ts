import { Color, Fog, CubeCamera, DirectionalLight, HalfFloatType, Group, HemisphereLight, Mesh, MeshStandardMaterial, PlaneGeometry, PMREMGenerator, Scene, Texture, Vector3, WebGLCubeRenderTarget, type WebGLRenderer } from 'three'
import { createBrightDaySky } from '../world/BrightDay'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
export class SceneManager {
  readonly scene = new Scene()
  private sunOffset = new Vector3(30,45,-25)
  private fog = new Fog(0x88bee0, 300, 700)
  readonly vehicle = new Group()
  private environment
  private sky = createBrightDaySky()
  private ground = new Mesh(new PlaneGeometry(1, 1), new MeshStandardMaterial({ color: 0x202227, roughness: 0.9 }))
  private fill = new DirectionalLight(0xe5efff, 1.5)
  private hemisphere = new HemisphereLight(0xf4f6ff, 0x424044, 1)
  private key = new DirectionalLight(0xfff5e9, 3)
  constructor(renderer: WebGLRenderer) {
    this.scene.background = this.sky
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
    this.hemisphere.color.set(0xc5e3ff); this.hemisphere.groundColor.set(0x65774b)
    this.hemisphere.intensity = 1.35
    this.fill.intensity = .45
    this.key.intensity = 2.5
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
      this.scene.environment = next.texture; this.scene.environmentIntensity = 1
    } finally { this.vehicle.visible = visible; cube.dispose(); generator.dispose() }
  }
  update(position: Vector3, overviewDistance = 0) {
    // Keep the diorama visible when the overview backs beyond the normal horizon haze.
    this.fog.near = Math.max(300, overviewDistance + 100)
    this.fog.far = this.fog.near + 400
    // Keep the useful shadow budget near the car, aligned to shadow texels.
    const texel = 70 / 2048
    this.key.target.position.set(Math.round(position.x/texel)*texel,position.y,Math.round(position.z/texel)*texel)
    this.key.position.copy(this.key.target.position).add(this.sunOffset)
  }
  /** Used only by the development headlight preview; production always starts in Bright Day. */
  previewDusk(enabled: boolean) {
    this.key.intensity = enabled ? 0.25 : 2.5
    this.fill.intensity = enabled ? 0.1 : .45
    this.hemisphere.intensity = enabled ? 0.18 : 1.35
    this.scene.environmentIntensity = enabled ? 0.12 : 1
    this.scene.background = enabled ? new Color(0x111824) : this.sky
    if (this.scene.fog) this.scene.fog.color.set(enabled ? 0x111824 : 0x88bee0)
  }
  dispose() {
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
    this.sky.dispose()
  }
}


