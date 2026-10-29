import { Color, Fog, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial, PlaneGeometry, PMREMGenerator, Scene, Texture, type Vector3, type WebGLRenderer } from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
export class SceneManager {
  readonly scene = new Scene()
  readonly vehicle = new Group()
  private environment
  private ground = new Mesh(new PlaneGeometry(1, 1), new MeshStandardMaterial({ color: 0x202227, roughness: 0.9 }))
  private fill = new DirectionalLight(0xe5efff, 1.5)
  private hemisphere = new HemisphereLight(0xf4f6ff, 0x424044, 1)
  private key = new DirectionalLight(0xfff5e9, 3)
  constructor(renderer: WebGLRenderer) {
    this.scene.background = new Color(0x25282d)
    const generator = new PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    this.environment = generator.fromScene(room, 0.04)
    this.scene.environment = this.environment.texture
    this.scene.environmentIntensity = 0.65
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
    this.scene.fog = new Fog(0x25282d, span * 3, span * 15)
    this.ground.position.y = -span * 0.0002
    this.key.position.set(span, span * 1.8, span * 0.8)
    this.key.target.position.set(0, size.y * 0.4, 0)
    const camera = this.key.shadow.camera
    camera.left = camera.bottom = -span
    camera.right = camera.top = span
    camera.near = span * 0.01
    camera.far = span * 6
    camera.updateProjectionMatrix()
    this.key.shadow.normalBias = span * 0.001
  }
  /** Used only by the development headlight preview; production always starts in studio mode. */
  previewDusk(enabled: boolean) {
    this.key.intensity = enabled ? 0.25 : 3
    this.fill.intensity = enabled ? 0.1 : 1.5
    this.hemisphere.intensity = enabled ? 0.18 : 1
    this.scene.environmentIntensity = enabled ? 0.12 : 0.65
    ;(this.scene.background as Color).set(enabled ? 0x111824 : 0x25282d)
    if (this.scene.fog) this.scene.fog.color.set(enabled ? 0x111824 : 0x25282d)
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


