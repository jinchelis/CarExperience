import { LinearFilter, Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace, Vector3, WebGLRenderTarget, type WebGLRenderer } from 'three'

interface MirrorUnit {
  id: 'left' | 'right' | 'center'
  camera: PerspectiveCamera
  target: WebGLRenderTarget
  mesh: Mesh
  baseLookOffset: Vector3
  dipLookOffset: Vector3
}

/**
 * Lightweight live-rendered vehicle mirrors (Left Wing, Right Wing, Center Rearview)
 * for authentic Vietnamese driving-school sightlines ("nhìn gương căn bánh sau / mép chuồng").
 *
 * Performance strategy:
 * - Only renders while in Cockpit mode (0 cost in Miniature view).
 * - Low resolution (192x120 side, 224x72 center) + staggered round-robin (1 mirror per frame = 20 Hz each at 60 FPS).
 * - Horizontally mirrored UVs so images behave like real glass mirrors.
 * - Supports "Parking Dip" ("Cụp gương lùi chuồng") tilting side mirrors down to reveal rear tires & bay lines.
 */
export class LiveMirrors {
  readonly root = new Object3D()
  private readonly units: MirrorUnit[] = []
  private frameIndex = 0
  private readonly worldLook = new Vector3()
  private readonly camPos = new Vector3()
  parkingDip = false

  constructor() {
    this.root.name = 'Live cockpit mirrors'
    // Left wing mirror (+X in car space, facing rear-left toward driver)
    this.addMirror('left', {
      pos: new Vector3(.905, .995, .622),
      size: [.185, .108],
      rotY: Math.PI + .22,
      rotX: .04,
      camPos: new Vector3(.94, .98, .58),
      baseLook: new Vector3(.88, .72, -3.6),
      dipLook: new Vector3(.76, .08, -2.5),
      fov: 46,
      res: [192, 120],
    })
    // Right wing mirror (-X in car space, facing rear-right toward driver)
    this.addMirror('right', {
      pos: new Vector3(-.905, .995, .622),
      size: [.185, .108],
      rotY: Math.PI - .26,
      rotX: .04,
      camPos: new Vector3(-.94, .98, .58),
      baseLook: new Vector3(-.88, .72, -3.6),
      dipLook: new Vector3(-.76, .08, -2.5),
      fov: 48,
      res: [192, 120],
    })
    // Center interior rearview mirror
    this.addMirror('center', {
      pos: new Vector3(.002, 1.172, .405),
      size: [.212, .054],
      rotY: Math.PI - .12,
      rotX: -.03,
      camPos: new Vector3(0, 1.14, -1.6),
      baseLook: new Vector3(0, .92, -14),
      dipLook: new Vector3(0, .62, -10),
      fov: 38,
      res: [224, 72],
    })
  }

  private addMirror(
    id: 'left' | 'right' | 'center',
    cfg: {
      pos: Vector3
      size: [number, number]
      rotY: number
      rotX: number
      camPos: Vector3
      baseLook: Vector3
      dipLook: Vector3
      fov: number
      res: [number, number]
    },
  ) {
    const [w, h] = cfg.res
    const target = new WebGLRenderTarget(w, h, {
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: true,
    })
    target.texture.colorSpace = SRGBColorSpace

    const geometry = new PlaneGeometry(cfg.size[0], cfg.size[1])
    // Flip horizontal UV so mirror reflection matches real glass left/right orientation
    const uv = geometry.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i))

    const material = new MeshBasicMaterial({ map: target.texture, toneMapped: false })
    const mesh = new Mesh(geometry, material)
    mesh.name = `LiveMirror_${id}`
    mesh.position.copy(cfg.pos)
    mesh.rotation.set(cfg.rotX, cfg.rotY, 0, 'YXZ')
    mesh.visible = false
    this.root.add(mesh)

    const camera = new PerspectiveCamera(cfg.fov, cfg.size[0] / cfg.size[1], 0.25, 180)
    camera.position.copy(cfg.camPos)
    this.root.add(camera)

    this.units.push({
      id,
      camera,
      target,
      mesh,
      baseLookOffset: cfg.baseLook,
      dipLookOffset: cfg.dipLook,
    })
  }

  /** Renders 1 mirror per frame when in Cockpit mode (or all 3 on first activation). */
  render(renderer: WebGLRenderer, scene: Scene, cockpit: boolean, vehicleRoot: Object3D) {
    for (const unit of this.units) unit.mesh.visible = cockpit
    if (!cockpit) {
      this.frameIndex = 0
      return
    }

    vehicleRoot.updateMatrixWorld(true)
    const count = this.frameIndex === 0 ? this.units.length : 1
    const prevTarget = renderer.getRenderTarget()
    const prevShadows = renderer.shadowMap.enabled
    // Skip dynamic shadow rendering inside tiny mirror passes for extra performance
    renderer.shadowMap.enabled = false

    for (let k = 0; k < count; k++) {
      const unit = this.units[(this.frameIndex + k) % this.units.length]!
      const lookLocal = this.parkingDip ? unit.dipLookOffset : unit.baseLookOffset
      this.worldLook.copy(lookLocal).applyMatrix4(this.root.matrixWorld)
      unit.camera.getWorldPosition(this.camPos)
      unit.camera.lookAt(this.worldLook)
      unit.mesh.visible = false
      renderer.setRenderTarget(unit.target)
      renderer.render(scene, unit.camera)
      unit.mesh.visible = true
    }

    renderer.setRenderTarget(prevTarget)
    renderer.shadowMap.enabled = prevShadows
    this.frameIndex++
  }

  dispose() {
    for (const unit of this.units) {
      unit.target.dispose()
      unit.mesh.geometry.dispose()
      ;(unit.mesh.material as MeshBasicMaterial).dispose()
    }
    this.root.removeFromParent()
  }
}
