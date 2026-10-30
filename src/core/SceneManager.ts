import { Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial, PlaneGeometry, PMREMGenerator, Scene, Texture, Vector3, type WebGLRenderer } from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
export class SceneManager {
  readonly scene = new Scene()
  private sunOffset = new Vector3(30,45,-25)
  readonly vehicle = new Group()
  private environment
  private ground = new Mesh(new PlaneGeometry(1, 1), new MeshStandardMaterial({ color: 0x202227, roughness: 0.9 }))
  private fill = new DirectionalLight(0xe5efff, 1.5)
  private hemisphere = new HemisphereLight(0xf4f6ff, 0x424044, 1)
  private key = new DirectionalLight(0xfff5e9, 3)
  constructor(renderer: WebGLRenderer) {
    this.scene.background = new Color(0x79bdeb)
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
    this.hemisphere.intensity = 1.8
    this.fill.intensity = .8
    this.key.position.copy(this.sunOffset)
    const camera = this.key.shadow.camera
    camera.left = camera.bottom = -35
    camera.right = camera.top = 35
    camera.near = .1
    camera.far = 130
    camera.updateProjectionMatrix()
    this.key.shadow.normalBias = span * 0.001
  }
  update(position: Vector3) {
    // Keep the useful shadow budget near the car, aligned to shadow texels.
    const texel = 70 / 2048
    this.key.target.position.set(Math.round(position.x/texel)*texel,position.y,Math.round(position.z/texel)*texel)
    this.key.position.copy(this.key.target.position).add(this.sunOffset)
  }
  /** Used only by the development headlight preview; production always starts in Bright Day. */
  previewDusk(enabled: boolean) {
    this.key.intensity = enabled ? 0.25 : 3
    this.fill.intensity = enabled ? 0.1 : .8
    this.hemisphere.intensity = enabled ? 0.18 : 1.8
    this.scene.environmentIntensity = enabled ? 0.12 : .8
    ;(this.scene.background as Color).set(enabled ? 0x111824 : 0x79bdeb)
    if (this.scene.fog) this.scene.fog.color.set(enabled ? 0x111824 : 0x79bdeb)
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
  }
}


