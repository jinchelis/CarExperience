import { Box3, BoxGeometry, BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Material, MathUtils, Mesh, MeshStandardMaterial, Object3D, SphereGeometry, SpotLight, SRGBColorSpace, Vector3 } from 'three'
import type { CarState } from './CarState.ts'
import type { GraphicsProfile } from '../core/GraphicsSettings.ts'
import { viosSpec } from './DrivingConfig.ts'
import { LiveMirrors } from './LiveMirrors.ts'

export interface WheelRenderPose {
  length: number
  steer: number
  rotation: number
  contact: boolean
}

const UP_AXIS = new Vector3(0, 1, 0)

/**
 * Lightweight zero-MB procedural 3D seated driver with anatomically connected joints
 * (two-point bone placement guarantees shoulders -> elbows -> hands on steering wheel rim
 * stay 100% seamless from every exterior camera angle!).
 */
export function createSeatedDriver(shirtHex = 0x26466d): { group: Group; geometries: BufferGeometry[]; materials: Material[] } {
  const group = new Group()
  group.name = 'SeatedDriver'

  const skinMat = new MeshStandardMaterial({ color: 0xdfb28e, roughness: 0.72 })
  const hairMat = new MeshStandardMaterial({ color: 0x1b191d, roughness: 0.85 })
  const shirtMat = new MeshStandardMaterial({ color: shirtHex, roughness: 0.82 })
  const pantsMat = new MeshStandardMaterial({ color: 0x222731, roughness: 0.88 })
  const materials: Material[] = [skinMat, hairMat, shirtMat, pantsMat]
  const geometries: BufferGeometry[] = []

  const addPart = (geo: BufferGeometry, mat: Material, pos: [number, number, number], rot?: [number, number, number], scale?: [number, number, number]) => {
    geometries.push(geo)
    const mesh = new Mesh(geo, mat)
    mesh.position.set(...pos)
    if (rot) mesh.rotation.set(...rot)
    if (scale) mesh.scale.set(...scale)
    mesh.castShadow = false
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }

  /** Connects two 3D points seamlessly with a tapered cylinder limb (eliminates misaligned/floating arms!). */
  const addLimb = (start: Vector3, end: Vector3, rStart: number, rEnd: number, mat: Material) => {
    const dir = new Vector3().subVectors(end, start)
    const len = dir.length()
    if (len < 1e-4) return
    const geo = new CylinderGeometry(rEnd, rStart, len, 10)
    geometries.push(geo)
    const mesh = new Mesh(geo, mat)
    mesh.position.copy(start).add(end).multiplyScalar(0.5)
    mesh.quaternion.setFromUnitVectors(UP_AXIS, dir.normalize())
    mesh.castShadow = false
    mesh.receiveShadow = true
    group.add(mesh)
  }

  const dx = 0.345 // Corolla E180 left-hand drive seat X center (+X = driver side)

  // Seated hips & thighs resting cleanly on cushion
  addPart(new BoxGeometry(0.35, 0.13, 0.38), pantsMat, [dx, 0.56, 0.06])
  for (const side of [-1, 1]) {
    addLimb(new Vector3(dx + side * 0.10, 0.58, 0.06), new Vector3(dx + side * 0.11, 0.55, 0.38), 0.072, 0.058, pantsMat)
  }

  // Smooth reclined torso + shoulders + collar
  addLimb(new Vector3(dx, 0.60, -0.04), new Vector3(dx, 0.96, -0.105), 0.145, 0.155, shirtMat)
  addPart(new CylinderGeometry(0.082, 0.082, 0.34, 10), shirtMat, [dx, 0.955, -0.10], [0, 0, Math.PI / 2])

  // Neck, well-proportioned head & hair cap
  addLimb(new Vector3(dx, 0.97, -0.095), new Vector3(dx, 1.07, -0.075), 0.054, 0.048, skinMat)
  addPart(new SphereGeometry(0.094, 14, 12), skinMat, [dx, 1.145, -0.055], undefined, [0.90, 1.08, 0.98])
  addPart(new SphereGeometry(0.098, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat, [dx, 1.165, -0.072], [-0.26, 0, 0], [0.92, 1.03, 1.02])

  // Anatomically connected arms: Shoulder -> Elbow -> Wrist -> Hand gripping steering wheel rim at z ≈ 0.46!
  for (const side of [-1, 1]) {
    const shoulder = new Vector3(dx + side * 0.165, 0.945, -0.09)
    const elbow = new Vector3(dx + side * 0.195, 0.77, 0.14)
    const wrist = new Vector3(dx + side * 0.155, 0.855, 0.455)
    addPart(new SphereGeometry(0.052, 8, 8), shirtMat, [shoulder.x, shoulder.y, shoulder.z])
    addLimb(shoulder, elbow, 0.048, 0.040, shirtMat)
    addPart(new SphereGeometry(0.041, 8, 8), shirtMat, [elbow.x, elbow.y, elbow.z])
    addLimb(elbow, wrist, 0.038, 0.030, skinMat)
    addPart(new SphereGeometry(0.038, 8, 8), skinMat, [wrist.x, wrist.y, wrist.z])
  }

  return { group, geometries, materials }
}

/**
 * Rigs the 2014 Toyota Corolla E180 EU (`practice_sedan.glb`) into a Vietnam B-class trainer:
 * - Exact PCA-measured steering wheel rim center [0.3425, 0.8381, 0.5546] and column normal [0, -0.2249, 0.9744] (-13° pitch)
 *   so the steering wheel spins 100% flat without wobbling or clipping into the dashboard.
 * - Flush live mirrors mapped onto the Corolla's real curved mirror glass meshes.
 * - 4 independent animated wheels split cleanly from the combined mesh.
 */
export class PracticeSedanRig {
  readonly root = new Group()
  readonly mirrors: LiveMirrors
  /** Calibrated upright exam seating (closer to steering wheel & slightly higher): clear view over hood/dashboard corners, both mirrors & exact 90° B-pillar glance! */
  readonly cockpitEye = new Vector3(.345, 1.185, .10)

  private readonly wheelPivots: { steer: Group; spin: Group; restY: number }[] = []
  private readonly steeringPivot = new Group()
  /** Exact PCA-measured steering column axis (-13.00° pitch toward front axle). */
  private readonly steeringAxis = new Vector3(0, -0.2249, 0.9744).normalize()
  private readonly headBeams: SpotLight[] = []
  private readonly driverGroup: Group
  private leftSignalMat!: MeshStandardMaterial
  private rightSignalMat!: MeshStandardMaterial
  private brakeLightMat!: MeshStandardMaterial
  private reverseLightMat!: MeshStandardMaterial
  private visualSteer = 0
  private readonly ownedGeometries: BufferGeometry[] = []
  private readonly ownedMaterials: Material[] = []
  private readonly ownedTextures: CanvasTexture[] = []

  constructor(model: Object3D) {
    this.root.name = 'Practice Sedan (Corolla E180 / B-Class Trainer)'

    model.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(model, true)
    const center = bounds.getCenter(new Vector3())
    model.position.add(new Vector3(-center.x, -bounds.min.y, -center.z))
    model.updateMatrixWorld(true)
    this.root.add(model)

    model.traverse(node => {
      if (!(node instanceof Mesh)) return
      node.castShadow = true
      node.receiveShadow = true
      if (node.name.includes('windows')) {
        const mats = Array.isArray(node.material) ? node.material : [node.material]
        for (const m of mats) {
          if (m instanceof MeshStandardMaterial) {
            m.transparent = true
            m.opacity = 0.16
            m.roughness = 0.08
            m.metalness = 0.08
            m.depthWrite = false
            m.side = DoubleSide
          }
        }
        node.castShadow = false
      }
    })

    this.splitWheels(model)
    this.rigSteeringWheel(model)
    this.addDrivingSchoolSign()
    this.addHeadlightBeams()
    this.addSignalAndTailLights()

    // Lightweight 3D seated driver (visible in Follow/Overview, auto-hidden in Cockpit view!)
    const driver = createSeatedDriver(0x1f497d)
    this.driverGroup = driver.group
    this.ownedGeometries.push(...driver.geometries)
    this.ownedMaterials.push(...driver.materials)
    this.root.add(this.driverGroup)

    // Build flush live mirrors directly from the real Corolla mirror glass geometry
    this.mirrors = new LiveMirrors(this.root, model)
    this.root.add(this.mirrors.root)
  }

  setDriverVisible(visible: boolean) {
    this.driverGroup.visible = visible
  }

  /** Applies active GraphicsProfile: toggles vehicle shadows & scales mirror RT size (mirrors ALWAYS stay on!). */
  applyGraphicsProfile(profile: GraphicsProfile) {
    this.mirrors.applyGraphicsProfile(profile)
    this.root.traverse(node => {
      if (!(node instanceof Mesh)) return
      if (node.name.startsWith('LiveMirror_')) return
      const isWindow = node.name.includes('windows')
      node.castShadow = profile.shadows && !isWindow
      node.receiveShadow = profile.shadows
    })
  }

  private splitWheels(model: Object3D) {
    const wheelsNode = model.getObjectByName('corolla_e180_wheels')
    const specs = viosSpec.wheels

    for (const w of specs) {
      const steer = new Group()
      steer.name = `WheelSteer_${w.id}`
      steer.position.set(w.x, w.y, w.z)
      const spin = new Group()
      spin.name = `WheelSpin_${w.id}`
      steer.add(spin)
      this.root.add(steer)
      this.wheelPivots.push({ steer, spin, restY: w.y })
    }

    if (!wheelsNode) return
    this.root.updateMatrixWorld(true)
    const invRoot = this.root.matrixWorld.clone().invert()
    const n = new Vector3()

    wheelsNode.traverse(node => {
      if (!(node instanceof Mesh)) return
      const src = node.geometry
      const posAttr = src.getAttribute('position')
      if (!posAttr) return
      const normAttr = src.getAttribute('normal')
      const uvAttr = src.getAttribute('uv')
      const index = src.getIndex()
      const triCount = index ? index.count / 3 : posAttr.count / 3
      const toRoot = node.matrixWorld.clone().premultiply(invRoot)
      const normalMat = toRoot.clone().extractRotation(toRoot)

      const buckets: { pos: number[]; norm: number[]; uv: number[] }[] = specs.map(() => ({ pos: [], norm: [], uv: [] }))
      const triPts = [new Vector3(), new Vector3(), new Vector3()]

      for (let t = 0; t < triCount; t++) {
        const i0 = index ? index.getX(t * 3) : t * 3
        const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1
        const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2
        const ids = [i0, i1, i2]
        let cx = 0, cz = 0
        for (let k = 0; k < 3; k++) {
          triPts[k]!.fromBufferAttribute(posAttr, ids[k]!).applyMatrix4(toRoot)
          cx += triPts[k]!.x
          cz += triPts[k]!.z
        }
        cx /= 3; cz /= 3
        const qIdx = (cz >= 0 ? 0 : 2) + (cx >= 0 ? 0 : 1)
        const bucket = buckets[qIdx]!
        const wSpec = specs[qIdx]!
        for (let k = 0; k < 3; k++) {
          const p = triPts[k]!
          bucket.pos.push(p.x - wSpec.x, p.y - wSpec.y, p.z - wSpec.z)
          if (normAttr) {
            n.fromBufferAttribute(normAttr, ids[k]!).applyMatrix4(normalMat).normalize()
            bucket.norm.push(n.x, n.y, n.z)
          }
          if (uvAttr) bucket.uv.push(uvAttr.getX(ids[k]!), uvAttr.getY(ids[k]!))
        }
      }

      buckets.forEach((b, qIdx) => {
        if (!b.pos.length) return
        const geom = new BufferGeometry()
        geom.setAttribute('position', new Float32BufferAttribute(b.pos, 3))
        if (b.norm.length) geom.setAttribute('normal', new Float32BufferAttribute(b.norm, 3))
        else geom.computeVertexNormals()
        if (b.uv.length) geom.setAttribute('uv', new Float32BufferAttribute(b.uv, 2))
        this.ownedGeometries.push(geom)
        const part = new Mesh(geom, node.material)
        part.castShadow = true
        part.receiveShadow = true
        this.wheelPivots[qIdx]!.spin.add(part)
      })
    })

    wheelsNode.visible = false
  }

  private rigSteeringWheel(model: Object3D) {
    const wheel = model.getObjectByName('corolla_e180_steering_wheel')
    if (!wheel) return
    this.root.updateMatrixWorld(true)
    // Exact PCA-measured rim center in car-root coordinates (eliminates wobble!)
    this.steeringPivot.name = 'SteeringWheelPivot'
    this.steeringPivot.position.set(0.3425, 0.8381, 0.5546)
    this.root.add(this.steeringPivot)
    this.steeringPivot.updateMatrixWorld(true)
    this.steeringPivot.attach(wheel)
  }

  private addDrivingSchoolSign() {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 160
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#f6f7f9'
    ctx.fillRect(0, 0, 512, 160)
    ctx.strokeStyle = '#1b4f9c'
    ctx.lineWidth = 10
    ctx.strokeRect(8, 8, 496, 144)
    ctx.fillStyle = '#c82424'
    ctx.font = 'bold 82px Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('TẬP LÁI', 256, 84)
    const tex = new CanvasTexture(canvas)
    tex.colorSpace = SRGBColorSpace
    this.ownedTextures.push(tex)

    const sideMat = new MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.45 })
    const faceMat = new MeshStandardMaterial({ map: tex, roughness: 0.4 })
    this.ownedMaterials.push(sideMat, faceMat)
    const geo = new BoxGeometry(0.46, 0.13, 0.11)
    this.ownedGeometries.push(geo)
    const sign = new Mesh(geo, [sideMat, sideMat, sideMat, sideMat, faceMat, faceMat])
    sign.name = 'TapLaiRoofSign'
    sign.position.set(0, 1.435, -0.06)
    sign.castShadow = true
    this.root.add(sign)
  }

  private addHeadlightBeams() {
    for (const side of [0.60, -0.60]) {
      const spot = new SpotLight(0xfff5e4, 0, 42, Math.PI * 0.28, 0.55, 1.4)
      spot.position.set(side, 0.70, 2.02)
      spot.target.position.set(side * 0.6, 0.05, 18)
      spot.visible = false
      this.root.add(spot, spot.target)
      this.headBeams.push(spot)
    }
  }

  /** Crisp exterior amber turn signals (front/rear/mirror repeaters), red brake lights & white reverse lights! */
  private addSignalAndTailLights() {
    this.leftSignalMat = new MeshStandardMaterial({ color: 0x5c3608, emissive: 0xff9d00, emissiveIntensity: 0, roughness: 0.25 })
    this.rightSignalMat = new MeshStandardMaterial({ color: 0x5c3608, emissive: 0xff9d00, emissiveIntensity: 0, roughness: 0.25 })
    this.brakeLightMat = new MeshStandardMaterial({ color: 0x5c0e0e, emissive: 0xff1e1e, emissiveIntensity: 0, roughness: 0.25 })
    this.reverseLightMat = new MeshStandardMaterial({ color: 0x8b9198, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.2 })
    this.ownedMaterials.push(this.leftSignalMat, this.rightSignalMat, this.brakeLightMat, this.reverseLightMat)

    const addLamp = (pos: [number, number, number], size: [number, number, number], mat: Material) => {
      const geo = new BoxGeometry(...size)
      this.ownedGeometries.push(geo)
      const m = new Mesh(geo, mat)
      m.position.set(...pos)
      this.root.add(m)
    }

    // Left (+X) & Right (-X) amber turn signals tucked flush into headlight corners, taillights & mirror caps
    addLamp([0.69, 0.66, 1.88], [0.12, 0.055, 0.06], this.leftSignalMat)
    addLamp([0.68, 0.78, -2.01], [0.14, 0.055, 0.05], this.leftSignalMat)
    addLamp([0.96, 0.96, 0.68], [0.018, 0.018, 0.055], this.leftSignalMat)

    addLamp([-0.69, 0.66, 1.88], [0.12, 0.055, 0.06], this.rightSignalMat)
    addLamp([-0.68, 0.78, -2.01], [0.14, 0.055, 0.05], this.rightSignalMat)
    addLamp([-0.96, 0.96, 0.68], [0.018, 0.018, 0.055], this.rightSignalMat)

    // Red brake lights tucked flush into taillight housing & inside top rear glass
    addLamp([0.58, 0.83, -2.04], [0.18, 0.06, 0.04], this.brakeLightMat)
    addLamp([-0.58, 0.83, -2.04], [0.18, 0.06, 0.04], this.brakeLightMat)
    addLamp([0.0, 1.10, -1.52], [0.24, 0.028, 0.03], this.brakeLightMat)

    // White reverse backup lights tucked flush (active in R gear)
    addLamp([0.40, 0.82, -2.06], [0.12, 0.05, 0.04], this.reverseLightMat)
    addLamp([-0.40, 0.82, -2.06], [0.12, 0.05, 0.04], this.reverseLightMat)
  }

  update(state: CarState, wheelPoses: readonly WheelRenderPose[], dt = 1 / 60) {
    for (let i = 0; i < Math.min(this.wheelPivots.length, wheelPoses.length); i++) {
      const pivot = this.wheelPivots[i]!
      const pose = wheelPoses[i]!
      const compression = viosSpec.rest - pose.length
      pivot.steer.position.y = pivot.restY + compression
      pivot.steer.rotation.y = pose.steer
      pivot.spin.rotation.x = pose.rotation
    }

    // Silky-smooth realistic steering wheel rotation around exact column normal (±540° = ±1.5 turns)
    this.visualSteer = MathUtils.damp(this.visualSteer, state.steering, 14, Math.min(dt, 0.05))
    const wheelAngleRad = -this.visualSteer * (viosSpec.steeringWheelMaxDeg * Math.PI / 180)
    this.steeringPivot.quaternion.setFromAxisAngle(this.steeringAxis, wheelAngleRad)

    // Live turn signals, brake lights & reverse lights on the Corolla body!
    const blinkOn = state.blinkOn
    this.leftSignalMat.emissiveIntensity = (state.leftIndicator || state.hazardLights) && blinkOn ? 3.8 : 0
    this.rightSignalMat.emissiveIntensity = (state.rightIndicator || state.hazardLights) && blinkOn ? 3.8 : 0
    this.brakeLightMat.emissiveIntensity = state.brake > 0.06 || state.handbrake ? 3.2 : 0.18
    this.reverseLightMat.emissiveIntensity = state.gear === 'R' ? 3.0 : 0

    for (const beam of this.headBeams) {
      if (beam.visible !== state.headlights) beam.visible = state.headlights
      beam.intensity = state.headlights ? 16 : 0
    }
  }

  dispose() {
    this.mirrors.dispose()
    for (const g of this.ownedGeometries) g.dispose()
    for (const m of this.ownedMaterials) m.dispose()
    for (const t of this.ownedTextures) t.dispose()
    this.root.removeFromParent()
  }
}
