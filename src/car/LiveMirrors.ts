import { Box3, BufferGeometry, Float32BufferAttribute, LinearFilter, Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderTarget, type WebGLRenderer } from 'three'
import type { GraphicsProfile } from '../core/GraphicsSettings'

interface MirrorUnit {
  id: 'left' | 'right' | 'center'
  camera: PerspectiveCamera
  target: WebGLRenderTarget
  mesh: Mesh
  baseLookOffset: Vector3
  dipLookOffset: Vector3
}

/**
 * Flush, bezel-exact live mirrors mapped directly onto the Corolla's real 3D mirror glass geometry.
 * - Left & Right wing mirror cameras sit just outside the mirror housing looking cleanly along
 *   the flank so "Cụp gương lùi" (parkingDip) clearly reveals the rear tire touching the asphalt
 *   and yellow/black parking bay sensor lines.
 * - Renders ONLY in Cockpit mode (0 GPU cost in Follow/Overview views), 1 mirror per frame.
 */
export class LiveMirrors {
  readonly root = new Object3D()
  private readonly units: MirrorUnit[] = []
  private frameIndex = 0
  private frameSkip = 2
  private readonly worldLook = new Vector3()
  private readonly camPos = new Vector3()
  parkingDip = false

  constructor(carRoot: Object3D, model: Object3D) {
    this.root.name = 'Live cockpit mirrors'
    carRoot.updateMatrixWorld(true)
    const invRoot = carRoot.matrixWorld.clone().invert()

    // Extract exact mirror glass geometry from Corolla's real meshes so reflections fit the curved bezels flush!
    const bodyMirror = model.getObjectByName('corolla_e180_body_miror_0')
    const interiorMirror = model.getObjectByName('corolla_e180_interior1_miror_0')

    if (bodyMirror instanceof Mesh) {
      const leftGeo = this.extractMirrorGlass(bodyMirror, invRoot, cx => cx > 0)
      const rightGeo = this.extractMirrorGlass(bodyMirror, invRoot, cx => cx < 0)
      if (leftGeo) {
        this.addUnit('left', leftGeo, {
          camPos: new Vector3(1.06, 0.96, 0.56),
          // Permanent Vietnam sa hình wing-mirror calibration: frames rear door/fender on inner 25% & rear tire,
          // yellow/black bay sensor lines, curbs & corner poles on outer 75% (no "Cụp gương" toggle needed!).
          baseLook: new Vector3(0.94, 0.14, -2.55),
          dipLook: new Vector3(0.94, 0.14, -2.55),
          fov: 54,
          aspect: 0.211 / 0.126,
          res: [512, 320],
        })
      }
      if (rightGeo) {
        this.addUnit('right', rightGeo, {
          camPos: new Vector3(-1.06, 0.96, 0.56),
          // Permanent Vietnam sa hình right wing-mirror calibration for Đôi đũa, Ghép dọc & Ghép ngang sightlines!
          baseLook: new Vector3(-0.94, 0.14, -2.55),
          dipLook: new Vector3(-0.94, 0.14, -2.55),
          fov: 54,
          aspect: 0.211 / 0.126,
          res: [512, 320],
        })
      }
      bodyMirror.visible = false
    }

    if (interiorMirror instanceof Mesh) {
      const centerGeo = this.extractMirrorGlass(interiorMirror, invRoot, () => true)
      if (centerGeo) {
        this.addUnit('center', centerGeo, {
          camPos: new Vector3(0, 1.13, -1.55),
          baseLook: new Vector3(0, 0.95, -15),
          dipLook: new Vector3(0, 0.55, -9),
          fov: 40,
          aspect: 0.223 / 0.056,
          res: [192, 54],
        })
      }
      interiorMirror.visible = false
    }
  }

  /**
   * Builds a standalone geometry in car-root space from the real mirror mesh's triangles
   * with planar horizontally-mirrored UVs mapped tightly to the mirror face.
   */
  private extractMirrorGlass(source: Mesh, invRoot: import('three').Matrix4, predicate: (cx: number) => boolean): BufferGeometry | undefined {
    const geom = source.geometry
    const posAttr = geom.getAttribute('position')
    if (!posAttr) return undefined
    const index = geom.getIndex()
    const triCount = index ? index.count / 3 : posAttr.count / 3
    const toRoot = source.matrixWorld.clone().premultiply(invRoot)

    const pts: Vector3[] = []
    const tri = [new Vector3(), new Vector3(), new Vector3()]
    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2
      tri[0]!.fromBufferAttribute(posAttr, i0).applyMatrix4(toRoot)
      tri[1]!.fromBufferAttribute(posAttr, i1).applyMatrix4(toRoot)
      tri[2]!.fromBufferAttribute(posAttr, i2).applyMatrix4(toRoot)
      const cx = (tri[0]!.x + tri[1]!.x + tri[2]!.x) / 3
      if (!predicate(cx)) continue
      pts.push(tri[0]!.clone(), tri[1]!.clone(), tri[2]!.clone())
    }
    if (!pts.length) return undefined

    const box = new Box3().setFromPoints(pts)
    const spanX = Math.max(1e-4, box.max.x - box.min.x)
    const spanY = Math.max(1e-4, box.max.y - box.min.y)
    const positions: number[] = []
    const uvs: number[] = []
    for (const p of pts) {
      // Tiny -0.002m Z nudge toward driver ensures zero z-fighting with bezel backing
      positions.push(p.x, p.y, p.z - 0.002)
      // When looking forward (+Z), car +X is screen-left and car -X is screen-right:
      // Real mirror maps camera's right (+X in rear-facing cam) to glass's right (-X in car),
      // which equals u = (p.x - minX) / spanX (already mirrored when viewed from rear!).
      const u = (p.x - box.min.x) / spanX
      const v = (p.y - box.min.y) / spanY
      uvs.push(u, v)
    }

    const out = new BufferGeometry()
    out.setAttribute('position', new Float32BufferAttribute(positions, 3))
    out.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    out.computeVertexNormals()
    return out
  }

  private addUnit(
    id: 'left' | 'right' | 'center',
    geometry: BufferGeometry,
    cfg: {
      camPos: Vector3
      baseLook: Vector3
      dipLook: Vector3
      fov: number
      aspect: number
      res: [number, number]
    },
  ) {
    const [w, h] = cfg.res
    const target = new WebGLRenderTarget(w, h, {
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    })
    target.texture.colorSpace = SRGBColorSpace

    const material = new MeshBasicMaterial({ map: target.texture, toneMapped: false })
    const mesh = new Mesh(geometry, material)
    mesh.name = `LiveMirror_${id}`
    mesh.visible = true
    this.root.add(mesh)

    const farClip = id === 'center' ? 42 : 72
    const camera = new PerspectiveCamera(cfg.fov, cfg.aspect, 0.18, farClip)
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

  /**
   * Scales mirror render-target resolution & update cadence to match GraphicsProfile.
   * Mirrors ALWAYS remain active so learners can see rear tires & yellow/black parking lines even on Ultra-Low!
   */
  applyGraphicsProfile(profile: GraphicsProfile) {
    this.frameSkip = Math.max(1, profile.mirrorFrameSkip)
    for (const unit of this.units) {
      const [w, h] = unit.id === 'center' ? profile.centerMirrorRes : profile.mirrorRes
      if (unit.target.width !== w || unit.target.height !== h) {
        unit.target.setSize(w, h)
      }
    }
    this.frameIndex = 0
  }

  render(renderer: WebGLRenderer, scene: Scene, cockpit: boolean, vehicleRoot: Object3D) {
    if (!cockpit) {
      this.frameIndex = 0
      return
    }
    // Performance optimization: update 1 live mirror every Nth frame after initial warm-up!
    if (this.frameIndex > 0 && this.frameIndex % this.frameSkip !== 0) {
      this.frameIndex++
      return
    }

    vehicleRoot.updateMatrixWorld(true)
    const mirrorSlot = Math.floor(this.frameIndex / this.frameSkip)
    const prevTarget = renderer.getRenderTarget()
    const prevShadows = renderer.shadowMap.enabled
    renderer.shadowMap.enabled = false

    const renderUnit = (unit: MirrorUnit) => {
      const lookLocal = this.parkingDip ? unit.dipLookOffset : unit.baseLookOffset
      this.worldLook.copy(lookLocal).applyMatrix4(this.root.matrixWorld)
      unit.camera.getWorldPosition(this.camPos)
      unit.camera.lookAt(this.worldLook)
      unit.mesh.visible = false
      renderer.setRenderTarget(unit.target)
      renderer.render(scene, unit.camera)
      unit.mesh.visible = true
    }

    if (this.frameIndex === 0) {
      for (const unit of this.units) renderUnit(unit)
    } else if (this.units.length > 0) {
      // Prioritize Left & Right exterior wing mirrors (80–86% of mirror passes) since learners rely on wing mirrors
      // for bay sightlines & rear tires, while the interior center mirror refreshes at a lighter background cadence!
      const wingSchedule: readonly ('left' | 'right' | 'center')[] =
        this.frameSkip >= 3
          ? ['left', 'right', 'left', 'right', 'left', 'right', 'center']
          : ['left', 'right', 'left', 'right', 'center']
      const targetId = wingSchedule[mirrorSlot % wingSchedule.length]!
      const unit = this.units.find(u => u.id === targetId) ?? this.units[mirrorSlot % this.units.length]!
      renderUnit(unit)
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
